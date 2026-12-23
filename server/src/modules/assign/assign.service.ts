import type { ActorKind, Booking, Prisma, Shift, ShiftChangeRequest } from "@prisma/client";
import { Prisma as P } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isTransactionConflict, isUniqueViolation } from "../../lib/prismaErrors.js";
import { TX_OPTIONS, type Tx } from "../../lib/tx.js";
import { writeShiftEvents, type ShiftEventInput } from "../shiftEvents/shiftEvents.service.js";
import {
  createNotifications,
  NotificationType,
  orgRecipientIds,
  toEach,
  type NotificationInput,
} from "../notifications/notifications.service.js";
import { assertCanBook } from "../payments/charges.service.js";
import { deltasFromRow, mergeTerms, providedKeys, shiftTerms } from "../changeRequests/changeRequests.rules.js";

/**
 * THE assign transaction (ADR-017 concurrency rule). `assignApplicant` is the
 * ONLY code path that creates a Booking. Plain Assign, Accept (worker request)
 * and Accept (org counter) all call it.
 *
 * One interactive transaction:
 *   1. SELECT ... FOR UPDATE on the shift row (serialises every assign/accept,
 *      apply, counter, cancel and edit on that shift);
 *   2. re-check assignable (OPEN, startAt > DB clock), no booking, application PENDING;
 *   3. accepted request: conditional updateMany WHERE status = OPEN AND unexpired
 *      must hit exactly 1 row, else abort. Plain assign: refused while a live
 *      OPEN request exists on the application (stale ones are expired);
 *   4. application ACCEPTED;
 *   5. Booking with the full agreed-terms snapshot (+ rewardBoostCents);
 *   6. shift FILLED;
 *   7. every other OPEN request on the shift -> VOIDED, every other PENDING
 *      application -> VOIDED;
 *   8. ShiftEvent rows; 9. in-app Notifications (assigned worker + each voided
 *      worker; org members too when the worker accepted a counter).
 * `Booking.shiftId @unique` is the last-line backstop.
 */


export interface AssignActor {
  userId: string; // Profile id
  kind: Extract<ActorKind, "ORG_MEMBER" | "WORKER">;
}

export interface AssignResult {
  bookingId: string;
  shiftId: string;
  applicationId: string;
  acceptedRequestId: string | null;
  voidedRequestIds: string[];
  voidedApplicationIds: string[];
}

export interface LockedShift {
  shift: Shift;
  /** DB clock (clock_timestamp()) read right after the lock was granted. */
  dbNow: Date;
}

/** Lock the shift row for the rest of the transaction. 404 when missing / not in `organizationId`. */
export async function lockShift(tx: Tx, shiftId: string, organizationId?: string): Promise<LockedShift> {
  const rows = await tx.$queryRaw<Array<{ id: string; dbNow: Date }>>`
    SELECT id, clock_timestamp() AS "dbNow" FROM "Shift" WHERE id = ${shiftId} FOR UPDATE`;
  const row = rows[0];
  if (!row) throw AppError.notFound("Shift not found");
  const shift = await tx.shift.findUniqueOrThrow({ where: { id: shiftId } });
  if (organizationId && shift.organizationId !== organizationId) throw AppError.notFound("Shift not found");
  return { shift, dbNow: new Date(row.dbNow) };
}

/**
 * ADR-017 "assignable" guard, at the API layer: OPEN and not yet started (DB
 * clock). `what` words the refusal ("assign", "apply to", "negotiate on").
 */
export function assertShiftAssignable(shift: Pick<Shift, "status" | "startAt">, dbNow: Date, what = "assign") {
  switch (shift.status) {
    case "CANCELLED":
      throw AppError.conflict(`This shift was cancelled. You can't ${what} it.`);
    case "FILLED":
    case "COMPLETED":
      throw AppError.conflict(`This shift has already been filled. You can't ${what} it.`);
    case "DRAFT":
      throw AppError.conflict(`This shift is not published yet. You can't ${what} it.`);
    default:
      break;
  }
  if (shift.startAt.getTime() <= dbNow.getTime()) {
    throw AppError.conflict(`This shift has already started or expired. You can't ${what} it.`);
  }
}

/**
 * Flip OPEN-but-expired requests to EXPIRED (lazy expiry made durable) and
 * record CHANGE_EXPIRED. Returns the ids flipped. Caller holds the shift lock.
 */
export async function expireStaleRequests(tx: Tx, where: Prisma.ShiftChangeRequestWhereInput, dbNow: Date) {
  const stale = await tx.shiftChangeRequest.findMany({
    where: { ...where, status: "OPEN", expiresAt: { lte: dbNow } },
    select: { id: true, shiftId: true, applicationId: true, bookingId: true },
  });
  if (stale.length === 0) return [];
  await tx.shiftChangeRequest.updateMany({
    where: { id: { in: stale.map((r) => r.id) }, status: "OPEN" },
    data: { status: "EXPIRED", respondedAt: dbNow },
  });
  await writeShiftEvents(
    tx,
    stale.map((r) => ({
      shiftId: r.shiftId,
      type: "CHANGE_EXPIRED" as const,
      actorId: null,
      actorKind: "SYSTEM" as const,
      changeRequestId: r.id,
      applicationId: r.applicationId,
      bookingId: r.bookingId,
    })),
  );
  return stale.map((r) => r.id);
}

/** Unexpired-request predicate for conditional updates. */
export function unexpiredAt(dbNow: Date): Prisma.ShiftChangeRequestWhereInput {
  return { OR: [{ expiresAt: null }, { expiresAt: { gt: dbNow } }] };
}

export async function assignApplicant(
  shiftId: string,
  applicationId: string,
  acceptedRequestId: string | null | undefined,
  actor: AssignActor,
  opts: { note?: string } = {},
): Promise<AssignResult> {
  try {
    return await prisma.$transaction(
      (tx) => assignInTx(tx, shiftId, applicationId, acceptedRequestId ?? null, actor, opts.note),
      TX_OPTIONS,
    );
  } catch (err) {
    // Backstops: Booking.shiftId / applicationId @unique, Postgres write conflicts.
    if (isUniqueViolation(err) || isTransactionConflict(err)) {
      throw AppError.conflict("This shift has already been filled. You can't assign it.");
    }
    throw err;
  }
}

async function assignInTx(
  tx: Tx,
  shiftId: string,
  applicationId: string,
  acceptedRequestId: string | null,
  actor: AssignActor,
  note: string | undefined,
): Promise<AssignResult> {
  // 1-2. Lock + re-check.
  const { shift, dbNow } = await lockShift(tx, shiftId);
  assertShiftAssignable(shift, dbNow);
  await assertCanBook(tx, shift.organizationId, actor.kind);

  const existingBooking = await tx.booking.findUnique({ where: { shiftId }, select: { id: true } });
  if (existingBooking) throw AppError.conflict("This shift has already been filled. You can't assign it.");

  const application = await tx.application.findUnique({
    where: { id: applicationId },
    select: { id: true, shiftId: true, workerId: true, status: true, worker: { select: { profileId: true } } },
  });
  if (!application || application.shiftId !== shiftId) throw AppError.notFound("Application not found");
  if (application.status !== "PENDING") {
    throw AppError.conflict(
      `This application is ${application.status.toLowerCase()} and can no longer be assigned.`,
    );
  }

  // 3. The accepted request (conditional update must hit exactly one row) or
  //    the plain-assign guard.
  let accepted: ShiftChangeRequest | null = null;
  const events: ShiftEventInput[] = [];
  if (acceptedRequestId) {
    const { count } = await tx.shiftChangeRequest.updateMany({
      where: {
        id: acceptedRequestId,
        shiftId,
        applicationId,
        direction: "WORKER_TO_OWNER",
        status: "OPEN",
        ...unexpiredAt(dbNow),
      },
      data: { status: "ACCEPTED", respondedById: actor.userId, respondedAt: dbNow, responseNote: note ?? null },
    });
    if (count !== 1) {
      throw AppError.conflict(
        "This change request is no longer open. It may have expired, been withdrawn, or the shift was filled.",
      );
    }
    accepted = await tx.shiftChangeRequest.findUniqueOrThrow({ where: { id: acceptedRequestId } });
    events.push({
      shiftId,
      type: "CHANGE_ACCEPTED",
      actorId: actor.userId,
      actorKind: actor.kind,
      applicationId,
      changeRequestId: accepted.id,
      data: { changes: providedKeys(deltasFromRow(accepted)) },
    });
  } else {
    await expireStaleRequests(tx, { applicationId }, dbNow);
    const live = await tx.shiftChangeRequest.count({ where: { applicationId, status: "OPEN" } });
    if (live > 0) {
      throw AppError.conflict(
        "This applicant has an open change request. Review it (accept, counter or decline) instead of assigning.",
      );
    }
  }

  // 4. Application ACCEPTED (conditional).
  const appUpdate = await tx.application.updateMany({
    where: { id: applicationId, status: "PENDING" },
    data: { status: "ACCEPTED", decidedAt: dbNow },
  });
  if (appUpdate.count !== 1) throw AppError.conflict("This application can no longer be assigned.");

  // 5. Booking with the agreed-terms snapshot: shift terms overlaid with the
  //    accepted request's deltas, plus the boost snapshot (ADR-015).
  const agreed = mergeTerms(shiftTerms(shift), accepted ? deltasFromRow(accepted) : {});
  const booking = await tx.booking.create({
    data: {
      shiftId,
      workerId: application.workerId,
      applicationId,
      status: "CONFIRMED",
      confirmedAt: dbNow,
      agreedHourlyRate: new P.Decimal(agreed.hourlyRate.toFixed(2)),
      agreedStartAt: agreed.startAt,
      agreedEndAt: agreed.endAt,
      assistantOnSite: agreed.assistantOnSite,
      technicianOnSite: agreed.technicianOnSite,
      commuteReimbursementCents: agreed.commuteReimbursementCents,
      accommodationReimbursementCents: agreed.accommodationReimbursementCents,
      rewardBoostCents: shift.rewardBoostCents,
    },
  });

  // 6. Shift FILLED.
  await tx.shift.update({ where: { id: shiftId }, data: { status: "FILLED" } });

  // 7. Void everything else still open on this shift.
  const otherRequests = await tx.shiftChangeRequest.findMany({
    where: { shiftId, status: "OPEN", ...(accepted ? { id: { not: accepted.id } } : {}) },
    select: { id: true, applicationId: true, bookingId: true, worker: { select: { profileId: true } } },
  });
  const otherApplications = await tx.application.findMany({
    where: { shiftId, status: "PENDING", id: { not: applicationId } },
    select: { id: true, worker: { select: { profileId: true } } },
  });
  if (otherRequests.length > 0) {
    await tx.shiftChangeRequest.updateMany({
      where: { id: { in: otherRequests.map((r) => r.id) }, status: "OPEN" },
      data: { status: "VOIDED", respondedAt: dbNow, responseNote: "SHIFT_FILLED" },
    });
  }
  if (otherApplications.length > 0) {
    await tx.application.updateMany({
      where: { id: { in: otherApplications.map((a) => a.id) }, status: "PENDING" },
      data: { status: "VOIDED", decidedAt: dbNow },
    });
  }

  // 8. Timeline.
  events.push({
    shiftId,
    type: "ASSIGNED",
    actorId: actor.userId,
    actorKind: actor.kind,
    applicationId,
    bookingId: booking.id,
    changeRequestId: accepted?.id ?? null,
    data: { viaChangeRequest: accepted !== null, agreedTerms: snapshotJson(booking) },
  });
  for (const r of otherRequests) {
    events.push({
      shiftId,
      type: "CHANGE_VOIDED",
      actorId: null,
      actorKind: "SYSTEM",
      applicationId: r.applicationId,
      changeRequestId: r.id,
      data: { reason: "SHIFT_FILLED" },
    });
  }
  for (const a of otherApplications) {
    events.push({
      shiftId,
      type: "APPLICATION_VOIDED",
      actorId: null,
      actorKind: "SYSTEM",
      applicationId: a.id,
      data: { reason: "SHIFT_FILLED" },
    });
  }
  await writeShiftEvents(tx, events);

  // 9. Notifications.
  const assignedProfileId = application.worker.profileId;
  const notifications: NotificationInput[] = [
    {
      userId: assignedProfileId,
      type: NotificationType.SHIFT_ASSIGNED,
      title: `You're booked: ${shift.title}`,
      body: accepted
        ? "Your shift is confirmed on the agreed terms."
        : "Your shift is confirmed at the posted terms.",
      data: { shiftId, bookingId: booking.id, applicationId, changeRequestId: accepted?.id ?? null },
      email: { path: `/worker/bookings/${booking.id}`, button: "View booking" },
    },
  ];
  const voidedProfiles = new Set<string>([
    ...otherRequests.map((r) => r.worker.profileId),
    ...otherApplications.map((a) => a.worker.profileId),
  ]);
  voidedProfiles.delete(assignedProfileId);
  notifications.push(
    ...toEach(voidedProfiles, {
      type: NotificationType.SHIFT_FILLED,
      title: `Shift filled: ${shift.title}`,
      body: "This shift was given to another applicant. Your application and any open change request were closed.",
      data: { shiftId },
    }),
  );
  if (actor.kind === "WORKER") {
    // The worker accepted the org's counter: tell the org it is booked.
    notifications.push(
      ...toEach(await orgRecipientIds(tx, shift.organizationId), {
        type: NotificationType.CHANGE_REQUEST_ACCEPTED,
        title: `Counter offer accepted: ${shift.title}`,
        body: "The applicant accepted your counter offer and is now booked.",
        data: { shiftId, bookingId: booking.id, applicationId, changeRequestId: accepted?.id ?? null },
        email: { path: `/org/bookings/${booking.id}`, button: "View booking" },
      }),
    );
  }
  await createNotifications(tx, notifications);

  return {
    bookingId: booking.id,
    shiftId,
    applicationId,
    acceptedRequestId: accepted?.id ?? null,
    voidedRequestIds: otherRequests.map((r) => r.id),
    voidedApplicationIds: otherApplications.map((a) => a.id),
  };
}

/** JSON form of a booking's agreed-terms snapshot (events + API responses). */
export function snapshotJson(b: Booking) {
  return {
    agreedHourlyRate: Number(b.agreedHourlyRate),
    agreedStartAt: b.agreedStartAt.toISOString(),
    agreedEndAt: b.agreedEndAt.toISOString(),
    assistantOnSite: b.assistantOnSite,
    technicianOnSite: b.technicianOnSite,
    commuteReimbursementCents: b.commuteReimbursementCents,
    accommodationReimbursementCents: b.accommodationReimbursementCents,
    rewardBoostCents: b.rewardBoostCents,
  };
}

export function serializeBooking(b: Booking) {
  return {
    id: b.id,
    shiftId: b.shiftId,
    applicationId: b.applicationId,
    workerId: b.workerId,
    status: b.status,
    confirmedAt: b.confirmedAt,
    ...snapshotJson(b),
  };
}
