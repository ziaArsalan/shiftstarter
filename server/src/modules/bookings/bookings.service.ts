import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { runTx } from "../../lib/tx.js";
import { writeShiftEvents, type ShiftEventInput } from "../shiftEvents/shiftEvents.service.js";
import {
  createNotifications,
  NotificationType,
  orgRecipientIds,
  toEach,
} from "../notifications/notifications.service.js";
import { lockShift, serializeBooking } from "../assign/assign.service.js";
import { changeRequestInclude, pickLiveOpen, serializeChangeRequest } from "../changeRequests/changeRequests.service.js";
import { getWorkerBaseRewardCents, serializeShift, shiftListingInclude } from "../shifts/shifts.serialize.js";
import { totalRewardCents } from "../shifts/shifts.rules.js";
import { paymentsConfig, paymentsEnabled } from "../../lib/payments/config.js";
import { confirmHours, queryHours } from "../payments/hours.service.js";
import { allowedHoursActions, chargeBreakdown, PENDING_REWARD_STAGES, workerPayStage } from "../payments/payments.rules.js";
import { grantShiftRewards } from "../rewards/rewards.service.js";
import {
  ACTION_FROM,
  ACTION_PARTIES,
  ACTION_TARGET,
  allowedActions,
  canRequestChange,
  transitionProblem,
  type BookingAction,
  type BookingParty,
} from "./bookings.rules.js";
import type { ListBookingsQuery, UpdateBookingInput } from "./bookings.schemas.js";

/**
 * Bookings (plan item 14, ARCHITECTURE §6/§7a). TENANT SCOPING: a worker sees
 * only their own bookings; an org OWNER/MANAGER only bookings on their org's
 * shifts. Anyone else gets 404. Booking responses carry the agreed-terms
 * snapshot (ADR-017) — never the Shift's current terms.
 *
 * Every transition takes the shift row lock (same lock as assign and the
 * OWNER_TO_WORKER change-request flow), writes a ShiftEvent and notifies the
 * other party, all in one transaction.
 */

const bookingInclude = {
  shift: { include: shiftListingInclude },
  worker: {
    select: {
      id: true,
      profileId: true,
      workerRole: true,
      profile: { select: { fullName: true, email: true, phone: true } },
    },
  },
  payments: { where: { type: { in: ["CHARGE", "PAYOUT"] } }, orderBy: { createdAt: "desc" } },
  rewardTransactions: {
    where: { account: { holderType: "WORKER" }, type: { in: ["EARN", "BOOST"] } },
    select: { amountCents: true, reversedBy: { select: { id: true } } },
  },
  changeRequests: { include: changeRequestInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
  reviews: { select: { rating: true, comment: true, targetUserId: true } },
  conversation: { select: { messages: { where: { readAt: null }, select: { senderId: true } } } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

function partiesOf(caller: Caller, b: { workerId: string; shift: { organizationId: string } }) {
  const parties = new Set<BookingParty>();
  if (caller.workerId && caller.workerId === b.workerId) parties.add("WORKER");
  if (isOrgMemberOf(caller, b.shift.organizationId)) parties.add("ORGANIZATION");
  return parties;
}

/** Money state for the viewer (ADR-019). A worker never sees the pharmacy's fee, total or card problems. */
function paymentView(b: BookingRow, isOrg: boolean) {
  if (b.hoursConfirmBy === null) return null; // Completed while payments were off, or not completed yet.
  const charge = b.payments.find((p) => p.type === "CHARGE");
  const payout = b.payments.find((p) => p.type === "PAYOUT");
  const amounts = chargeBreakdown(b);
  return {
    confirmBy: b.hoursConfirmBy,
    confirmedAt: b.hoursConfirmedAt,
    autoConfirmed: b.hoursConfirmedAt !== null && b.hoursConfirmedById === null,
    queriedAt: b.hoursQueriedAt,
    waivedAt: b.hoursWaivedAt,
    workerCents: amounts.workerCents,
    payoutStatus: payout?.status ?? null,
    ...(isOrg
      ? { queryNote: b.hoursQueryNote, chargeStatus: charge?.status ?? null, breakdown: amounts }
      : {
          receivedAt: charge?.status === "SUCCEEDED" ? charge.webhookConfirmedAt : null,
          sentAt: payout?.status === "SUCCEEDED" ? payout.updatedAt : null,
        }),
  };
}

/** The worker's rewards for a completed shift: still waiting for the payment, in their wallet, or taken back. */
function workerRewardView(b: BookingRow, totalCents: number) {
  if (b.status !== "COMPLETED") return null;
  if (b.rewardTransactions.length > 0) {
    const kept = b.rewardTransactions.filter((t) => t.reversedBy === null);
    return kept.length > 0
      ? { status: "AVAILABLE" as const, cents: kept.reduce((sum, t) => sum + t.amountCents, 0) }
      : { status: "REVERSED" as const, cents: 0 };
  }
  return PENDING_REWARD_STAGES.includes(workerPayStage(b, b.payments))
    ? { status: "PENDING" as const, cents: totalCents }
    : { status: "NONE" as const, cents: 0 };
}

/** Ratings seen from the viewer's side: the one they gave and the one about them (ADR-022). */
function reviewView(b: BookingRow, isOrg: boolean) {
  const pick = (aboutWorker: boolean) => {
    const r = b.reviews.find((x) => (x.targetUserId !== null) === aboutWorker);
    return r ? { rating: r.rating, comment: r.comment } : null;
  };
  const given = pick(isOrg);
  return { canReview: b.status === "COMPLETED" && given === null, given, received: pick(!isOrg) };
}

function serializeBookingRow(b: BookingRow, parties: ReadonlySet<BookingParty>, baseRewardCents: number, now: Date) {
  const open = pickLiveOpen(b.changeRequests, now);
  const latest = b.changeRequests[0] ?? null;
  const isOrg = parties.has("ORGANIZATION");
  return {
    ...serializeBooking(b),
    checkedInAt: b.checkedInAt,
    /** Where the worker checked in, for both sides of the booking. Null when they didn't share it. */
    checkInLocation:
      b.checkInLatitude !== null && b.checkInLongitude !== null
        ? { latitude: b.checkInLatitude, longitude: b.checkInLongitude, accuracyM: b.checkInAccuracyM }
        : null,
    completedAt: b.completedAt,
    cancelledAt: b.cancelledAt,
    baseRewardCents,
    /** Base + the boost snapshotted at assignment (ADR-015). */
    totalRewardCents: totalRewardCents(baseRewardCents, b.rewardBoostCents),
    /** Listing info (title, location, chain). Its terms are the posting's — use the agreed* fields for the contract. */
    shift: serializeShift(b.shift, { baseRewardCents, now }),
    worker: {
      id: b.worker.id,
      fullName: b.worker.profile.fullName,
      workerRole: b.worker.workerRole,
      // Contact details only for the org side of a booking.
      ...(isOrg ? { email: b.worker.profile.email, phone: b.worker.profile.phone } : {}),
    },
    openChangeRequest: open ? serializeChangeRequest(open, now) : null,
    latestChangeRequest: latest ? serializeChangeRequest(latest, now) : null,
    /** What the caller may do now (UI hint; the API re-checks every action). */
    allowedActions: allowedActions(parties, b, now),
    canRequestChange: isOrg && canRequestChange(b, now) && open === null,
    payment: paymentView(b, isOrg),
    ...(isOrg
      ? {}
      : {
          payStage: b.status === "COMPLETED" ? workerPayStage(b, b.payments) : null,
          reward: workerRewardView(b, totalRewardCents(baseRewardCents, b.rewardBoostCents)),
        }),
    review: reviewView(b, isOrg),
    /** Messages from the other side that nobody on the viewer's side has opened. */
    unreadMessages: (b.conversation?.messages ?? []).filter((m) => (m.senderId === b.worker.profileId) === isOrg).length,
    allowedHoursActions: paymentsEnabled() ? allowedHoursActions(isOrg, b) : [],
    viewerParties: [...parties],
  };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Which side GET /bookings lists for this caller. */
function resolveScope(caller: Caller, requested: ListBookingsQuery["scope"]): "worker" | "org" {
  const isOrg = caller.organizationId !== null && (caller.orgRole === "OWNER" || caller.orgRole === "MANAGER");
  const isWorker = caller.workerId !== null;
  if (requested === "org") {
    if (!isOrg) throw AppError.forbidden("You are not a member of any organization");
    return "org";
  }
  if (requested === "worker") {
    if (!isWorker) throw AppError.forbidden("A worker profile is required for this action");
    return "worker";
  }
  if (isOrg) return "org";
  if (isWorker) return "worker";
  throw AppError.forbidden("Bookings are only available to workers and pharmacy members");
}

/** GET /bookings — scoped to the caller's org bookings or their own (worker) bookings. */
export async function listBookings(caller: Caller, query: ListBookingsQuery) {
  const scope = resolveScope(caller, query.scope);
  const where: Prisma.BookingWhereInput = {
    ...(scope === "org" ? { shift: { organizationId: caller.organizationId! } } : { workerId: caller.workerId! }),
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total, baseRewardCents] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: bookingInclude,
      orderBy: [{ agreedStartAt: query.order ?? "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.booking.count({ where }),
    getWorkerBaseRewardCents(),
  ]);
  const now = new Date();
  // Within one scope, only that side's actions are offered.
  const scopeParties = new Set<BookingParty>([scope === "org" ? "ORGANIZATION" : "WORKER"]);
  return {
    scope,
    bookings: rows.map((b) => serializeBookingRow(b, scopeParties, baseRewardCents, now)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** GET /bookings/:id — the booked worker or an OWNER/MANAGER of the shift's org; else 404. */
export async function getBooking(caller: Caller, id: string) {
  const [row, baseRewardCents] = await Promise.all([
    prisma.booking.findUnique({ where: { id }, include: bookingInclude }),
    getWorkerBaseRewardCents(),
  ]);
  if (!row) throw AppError.notFound("Booking not found");
  const parties = partiesOf(caller, row);
  if (parties.size === 0) throw AppError.notFound("Booking not found");
  return { booking: serializeBookingRow(row, parties, baseRewardCents, new Date()) };
}

// ---------------------------------------------------------------------------
// PATCH /bookings/:id — CHECK_IN | COMPLETE | CANCEL
// ---------------------------------------------------------------------------

const ACTION_WORDS: Record<BookingAction, string> = {
  CHECK_IN: "check in to",
  COMPLETE: "complete",
  CANCEL: "cancel",
};

const EVENT_TYPE = {
  CHECK_IN: "BOOKING_CHECKED_IN",
  COMPLETE: "BOOKING_COMPLETED",
  CANCEL: "BOOKING_CANCELLED",
} as const satisfies Record<BookingAction, ShiftEventInput["type"]>;

export async function updateBooking(caller: Caller, id: string, input: UpdateBookingInput) {
  if (input.action === "CONFIRM_HOURS" || input.action === "QUERY_HOURS") {
    if (input.action === "CONFIRM_HOURS") await confirmHours(caller, id);
    else await queryHours(caller, id, input.note!);
    return getBooking(caller, id);
  }
  const action: BookingAction = input.action;
  const found = await prisma.booking.findUnique({
    where: { id },
    select: { id: true, shiftId: true, workerId: true, shift: { select: { organizationId: true } } },
  });
  if (!found) throw AppError.notFound("Booking not found");
  const parties = partiesOf(caller, found);
  if (parties.size === 0) throw AppError.notFound("Booking not found");

  // Role check (403) before state checks (409).
  const actingParty = ACTION_PARTIES[action].find((p) => parties.has(p));
  if (!actingParty) {
    throw AppError.forbidden(
      action === "CHECK_IN"
        ? "Only the booked worker can check in to this shift"
        : `You can't ${ACTION_WORDS[action]} this booking`,
    );
  }

  const conflict = "This booking was just updated by someone else. Refresh and try again.";
  await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, found.shiftId);
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id },
      include: { worker: { select: { profileId: true } } },
    });
    const problem = transitionProblem(action, booking, dbNow);
    if (problem) throw AppError.conflict(problem);

    const target = ACTION_TARGET[action];
    const { count } = await tx.booking.updateMany({
      where: { id, status: ACTION_FROM[action] },
      data: {
        status: target,
        ...(action === "CHECK_IN"
          ? {
              checkedInAt: dbNow,
              checkInLatitude: input.location?.latitude ?? null,
              checkInLongitude: input.location?.longitude ?? null,
              checkInAccuracyM: input.location?.accuracyM ?? null,
            }
          : {}),
        ...(action === "COMPLETE" ? { completedAt: dbNow } : {}),
        ...(action === "COMPLETE" && paymentsEnabled()
          ? { hoursConfirmBy: new Date(dbNow.getTime() + paymentsConfig().autoConfirmHours * 3_600_000) }
          : {}),
        ...(action === "CANCEL" ? { cancelledAt: dbNow } : {}),
      },
    });
    if (count !== 1) throw AppError.conflict(conflict);

    // The shift follows its (single, Q-Z1) booking. A cancelled booking closes
    // the shift: Booking.shiftId is unique, so the shift can't be re-assigned —
    // the org re-posts instead.
    if (action === "COMPLETE") {
      await tx.shift.update({ where: { id: shift.id }, data: { status: "COMPLETED" } });
    } else if (action === "CANCEL") {
      await tx.shift.update({ where: { id: shift.id }, data: { status: "CANCELLED" } });
    }

    const actorKind = actingParty === "WORKER" ? ("WORKER" as const) : ("ORG_MEMBER" as const);
    const events: ShiftEventInput[] = [
      {
        shiftId: shift.id,
        type: EVENT_TYPE[action],
        actorId: caller.userId,
        actorKind,
        applicationId: booking.applicationId,
        bookingId: id,
        data: { by: actingParty, ...(input.note ? { note: input.note } : {}) },
      },
    ];

    // A cancelled booking can't keep an OPEN owner->worker change request.
    let voidedRequestIds: string[] = [];
    if (action === "CANCEL") {
      const open = await tx.shiftChangeRequest.findMany({
        where: { bookingId: id, status: "OPEN" },
        select: { id: true },
      });
      voidedRequestIds = open.map((r) => r.id);
      if (voidedRequestIds.length > 0) {
        await tx.shiftChangeRequest.updateMany({
          where: { id: { in: voidedRequestIds }, status: "OPEN" },
          data: { status: "VOIDED", respondedAt: dbNow, responseNote: "BOOKING_CANCELLED" },
        });
        for (const rid of voidedRequestIds) {
          events.push({
            shiftId: shift.id,
            type: "CHANGE_VOIDED",
            actorId: null,
            actorKind: "SYSTEM",
            bookingId: id,
            changeRequestId: rid,
            data: { reason: "BOOKING_CANCELLED" },
          });
        }
      }
    }
    await writeShiftEvents(tx, events);

    // Notify the other side of the booking.
    const recipients =
      actingParty === "WORKER" ? await orgRecipientIds(tx, shift.organizationId) : [booking.worker.profileId];
    const copy = notificationCopy(action, actingParty, shift.title, input.note, input.location !== undefined);
    await createNotifications(
      tx,
      toEach(recipients, {
        ...copy,
        data: { shiftId: shift.id, bookingId: id, ...(voidedRequestIds.length ? { voidedRequestIds } : {}) },
        ...(action === "CANCEL"
          ? { email: { path: `/${actingParty === "WORKER" ? "org" : "worker"}/bookings/${id}`, button: "View booking" } }
          : {}),
      }),
    );

    if (action === "COMPLETE" && paymentsEnabled()) {
      await createNotifications(
        tx,
        toEach(await orgRecipientIds(tx, shift.organizationId), {
          type: NotificationType.HOURS_TO_CONFIRM,
          title: `Confirm the hours: ${shift.title}`,
          body: `Your card is charged once you confirm. If you do nothing, the hours are confirmed automatically after ${paymentsConfig().autoConfirmHours} hours.`,
          data: { shiftId: shift.id, bookingId: id },
          email: { path: `/org/bookings/${id}`, button: "Review hours" },
        }),
      );
    }
  }, conflict);

  if (action === "COMPLETE") {
    // ADR-015 reward guard. Runs after commit in its own transaction, so a
    // reward failure never undoes a completion. Completion ALONE never earns:
    // the guard also requires a webhook-confirmed SUCCEEDED charge, so this
    // only grants when settlement already arrived first (event order). It is
    // idempotent; handlePaymentSettled re-runs it when payment settles.
    try {
      await grantShiftRewards(id);
    } catch (err) {
      console.error("[rewards] grantShiftRewards failed after completion", { bookingId: id, err });
    }
  }

  return getBooking(caller, id);
}

function notificationCopy(action: BookingAction, by: BookingParty, title: string, note: string | undefined, hasLocation: boolean) {
  const suffix = note ? ` Reason: ${note}` : "";
  switch (action) {
    case "CHECK_IN":
      return {
        type: NotificationType.BOOKING_CHECKED_IN,
        title: `Checked in: ${title}`,
        body: hasLocation
          ? "Your booked worker has checked in and shared their location."
          : "Your booked worker has checked in. They didn't share their location.",
      };
    case "COMPLETE":
      return {
        type: NotificationType.BOOKING_COMPLETED,
        title: `Shift completed: ${title}`,
        body:
          by === "WORKER"
            ? "The worker marked this shift as completed."
            : "The pharmacy marked your shift as completed.",
      };
    case "CANCEL":
      return {
        type: NotificationType.BOOKING_CANCELLED,
        title: `Booking cancelled: ${title}`,
        body:
          (by === "WORKER"
            ? "The worker cancelled this booking. The shift is closed; post a new shift to find someone else."
            : "The pharmacy cancelled your booking for this shift.") + suffix,
      };
  }
}
