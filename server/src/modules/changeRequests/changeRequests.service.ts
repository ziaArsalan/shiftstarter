import { Prisma, type ChangeRequestParty, type Shift } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { writeShiftEvents } from "../shiftEvents/shiftEvents.service.js";
import {
  createNotifications,
  NotificationType,
  orgRecipientIds,
  toEach,
  type NotificationInput,
} from "../notifications/notifications.service.js";
import {
  assertShiftAssignable,
  assignApplicant,
  expireStaleRequests,
  lockShift,
  unexpiredAt,
} from "../assign/assign.service.js";
import {
  assertCounterDiffers,
  assertValidChangeRequest,
  bookingTerms,
  countersLeft,
  MAX_COUNTER_OFFERS,
  deltasFromRow,
  deltasToColumns,
  effectiveStatus,
  fromBaselineJson,
  isLiveOpen,
  mergeTerms,
  otherParty,
  providedKeys,
  shiftTerms,
  toBaselineJson,
  type TermDeltas,
} from "./changeRequests.rules.js";
import type {
  CounterChangeRequestInput,
  CreateChangeRequestInput,
  ListChangeRequestsQuery,
  RespondChangeRequestInput,
} from "./changeRequests.schemas.js";

/**
 * Shift change requests (ADR-017, ARCHITECTURE §6/§7a).
 *
 * Parties: a request is raised by one party (`proposedBy`) and answered by the
 * other. The WORKER party is the worker the request belongs to; the
 * ORGANIZATION party is any OWNER/MANAGER of the shift's org. ACCEPT / DECLINE /
 * COUNTER are the responder's; WITHDRAW is the raiser's.
 *
 * Every mutation takes the shift row lock first (same lock as assign), so a
 * request can never be created, countered or accepted on a shift that another
 * transaction is filling or cancelling.
 */

const OPEN_CONFLICT = "This change request is no longer open. It may have expired, been answered, or the shift was filled.";

const requestInclude = {
  worker: { select: { id: true, profileId: true, workerRole: true, profile: { select: { fullName: true } } } },
  shift: { select: { id: true, title: true, organizationId: true, status: true, startAt: true } },
} satisfies Prisma.ShiftChangeRequestInclude;

type RequestWithRefs = Prisma.ShiftChangeRequestGetPayload<{ include: typeof requestInclude }>;

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function serializeChangeRequest(r: RequestWithRefs, now: Date) {
  const baseline = fromBaselineJson(r.baselineTerms);
  const deltas = deltasFromRow(r);
  const proposed = mergeTerms(baseline, deltas);
  return {
    id: r.id,
    shiftId: r.shiftId,
    shiftTitle: r.shift.title,
    direction: r.direction,
    proposedBy: r.proposedBy,
    status: effectiveStatus(r, now),
    applicationId: r.applicationId,
    bookingId: r.bookingId,
    worker: { id: r.worker.id, fullName: r.worker.profile.fullName, workerRole: r.worker.workerRole },
    raisedById: r.raisedById,
    respondedById: r.respondedById,
    respondedAt: r.respondedAt,
    note: r.note,
    responseNote: r.responseNote,
    parentRequestId: r.parentRequestId,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    changedFields: providedKeys(deltas),
    /** Only the changed terms (null/absent = unchanged). */
    changes: deltas,
    /** Terms frozen when the request was raised ("Original"). */
    baseline: toBaselineJson(baseline),
    /** Baseline overlaid with the changes ("Requested"). */
    proposedTerms: toBaselineJson(proposed),
  };
}

// ---------------------------------------------------------------------------
// Party resolution
// ---------------------------------------------------------------------------

function partiesOf(caller: Caller, r: { workerId: string; shift: { organizationId: string } }) {
  const parties = new Set<ChangeRequestParty>();
  if (caller.workerId && caller.workerId === r.workerId) parties.add("WORKER");
  if (isOrgMemberOf(caller, r.shift.organizationId)) parties.add("ORGANIZATION");
  return parties;
}

async function loadVisible(caller: Caller, id: string) {
  const r = await prisma.shiftChangeRequest.findUnique({ where: { id }, include: requestInclude });
  if (!r || partiesOf(caller, r).size === 0) throw AppError.notFound("Change request not found");
  return r;
}

function requireParty(caller: Caller, r: RequestWithRefs, party: ChangeRequestParty, what: string) {
  if (!partiesOf(caller, r).has(party)) {
    throw AppError.forbidden(
      party === "WORKER"
        ? `Only the worker can ${what} this request`
        : `Only the pharmacy can ${what} this request`,
    );
  }
}

/** Recipients on the other side of a request from `party`. */
async function recipientsFor(tx: Tx, party: ChangeRequestParty, r: { workerProfileId: string; organizationId: string }) {
  return party === "WORKER" ? [r.workerProfileId] : orgRecipientIds(tx, r.organizationId);
}

// ---------------------------------------------------------------------------
// Create (WORKER_TO_OWNER) — also used by POST /shifts/:id/applications
// ---------------------------------------------------------------------------

export interface OpenWorkerRequestArgs {
  shift: Shift;
  dbNow: Date;
  applicationId: string;
  workerId: string;
  raisedById: string; // worker's Profile id
  changes: TermDeltas;
  note?: string;
  /** false when the caller sends its own combined notification (apply flow). */
  notify?: boolean;
}

/**
 * Open a WORKER_TO_OWNER request on a PENDING application. Caller MUST hold the
 * shift lock (lockShift) and have checked the application belongs to the worker.
 */
export async function openWorkerRequestInTx(tx: Tx, args: OpenWorkerRequestArgs) {
  const { shift, dbNow } = args;
  assertShiftAssignable(shift, dbNow, "request changes on");

  const application = await tx.application.findUnique({
    where: { id: args.applicationId },
    select: { status: true, shiftId: true },
  });
  if (!application || application.shiftId !== shift.id) throw AppError.notFound("Application not found");
  if (application.status !== "PENDING") {
    throw AppError.conflict("You can only request changes on a pending application.");
  }

  await expireStaleRequests(tx, { applicationId: args.applicationId }, dbNow);
  const open = await tx.shiftChangeRequest.count({ where: { applicationId: args.applicationId, status: "OPEN" } });
  if (open > 0) {
    throw AppError.conflict(
      "You already have an open change request on this application. Withdraw it or wait for a response.",
    );
  }

  if ((await countersLeftOn(tx, args.applicationId)) === 0) {
    throw AppError.conflict(
      `All ${MAX_COUNTER_OFFERS} counter offers have been used on this application. It stays active at the posted terms.`,
    );
  }

  const baseline = shiftTerms(shift);
  assertValidChangeRequest(baseline, args.changes, dbNow);

  const request = await tx.shiftChangeRequest.create({
    data: {
      shiftId: shift.id,
      direction: "WORKER_TO_OWNER",
      proposedBy: "WORKER",
      status: "OPEN",
      applicationId: args.applicationId,
      workerId: args.workerId,
      raisedById: args.raisedById,
      note: args.note ?? null,
      ...deltasToColumns(args.changes),
      baselineTerms: toBaselineJson(baseline) as unknown as Prisma.InputJsonValue,
      // TTL undecided (ADR-017 open question): expire at shift start.
      expiresAt: shift.startAt,
    },
  });
  await writeShiftEvents(tx, [
    {
      shiftId: shift.id,
      type: "CHANGE_REQUESTED",
      actorId: args.raisedById,
      actorKind: "WORKER",
      applicationId: args.applicationId,
      changeRequestId: request.id,
      data: { changes: providedKeys(args.changes) },
    },
  ]);
  if (args.notify !== false) {
    await createNotifications(
      tx,
      toEach(await orgRecipientIds(tx, shift.organizationId), {
        type: NotificationType.CHANGE_REQUEST_RECEIVED,
        title: `Change request: ${shift.title}`,
        body: "An applicant asked to change this shift's terms. Review it to accept, counter or decline.",
        data: { shiftId: shift.id, applicationId: args.applicationId, changeRequestId: request.id },
      }),
    );
  }
  return request;
}

/** POST /applications/:id/change-requests — worker, own PENDING application. */
export async function createApplicationChangeRequest(
  caller: Caller,
  applicationId: string,
  input: CreateChangeRequestInput,
) {
  if (!caller.workerId) throw AppError.forbidden("A worker profile is required for this action");
  const workerId = caller.workerId;
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { id: true, shiftId: true, workerId: true },
  });
  if (!application || application.workerId !== workerId) throw AppError.notFound("Application not found");

  const id = await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, application.shiftId);
    const request = await openWorkerRequestInTx(tx, {
      shift,
      dbNow,
      applicationId,
      workerId,
      raisedById: caller.userId,
      changes: input.changes,
      note: input.note,
    });
    return request.id;
  }, "You already have an open change request on this application.");
  return getChangeRequest(caller, id);
}

// ---------------------------------------------------------------------------
// Create (OWNER_TO_WORKER) — org asks for a change on a CONFIRMED booking
// ---------------------------------------------------------------------------

/** POST /bookings/:id/change-requests — OWNER/MANAGER of the booking's org. */
export async function createBookingChangeRequest(caller: Caller, bookingId: string, input: CreateChangeRequestInput) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { id: true, shiftId: true, shift: { select: { organizationId: true } } },
  });
  if (!booking || !isOrgMemberOf(caller, booking.shift.organizationId)) {
    throw AppError.notFound("Booking not found");
  }

  const id = await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, booking.shiftId);
    const current = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { worker: { select: { profileId: true } } },
    });
    if (current.status !== "CONFIRMED") {
      throw AppError.conflict("Changes can only be requested on a confirmed booking.");
    }
    if (current.agreedStartAt.getTime() <= dbNow.getTime()) {
      throw AppError.conflict("This shift has already started. You can't request a change.");
    }
    await expireStaleRequests(tx, { bookingId }, dbNow);
    const open = await tx.shiftChangeRequest.count({ where: { bookingId, status: "OPEN" } });
    if (open > 0) {
      throw AppError.conflict("This booking already has an open change request. Withdraw it or wait for a response.");
    }

    const baseline = bookingTerms(current);
    assertValidChangeRequest(baseline, input.changes, dbNow);

    const request = await tx.shiftChangeRequest.create({
      data: {
        shiftId: shift.id,
        direction: "OWNER_TO_WORKER",
        proposedBy: "ORGANIZATION",
        status: "OPEN",
        bookingId,
        workerId: current.workerId,
        raisedById: caller.userId,
        note: input.note ?? null,
        ...deltasToColumns(input.changes),
        baselineTerms: toBaselineJson(baseline) as unknown as Prisma.InputJsonValue,
        expiresAt: current.agreedStartAt,
      },
    });
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: "CHANGE_REQUESTED",
        actorId: caller.userId,
        actorKind: "ORG_MEMBER",
        bookingId,
        changeRequestId: request.id,
        data: { changes: providedKeys(input.changes) },
      },
    ]);
    await createNotifications(tx, [
      {
        userId: current.worker.profileId,
        type: NotificationType.CHANGE_REQUEST_RECEIVED,
        title: `Change requested: ${shift.title}`,
        body: "The pharmacy asked to change your booked shift. Nothing changes unless you accept.",
        data: { shiftId: shift.id, bookingId, changeRequestId: request.id },
        email: { path: `/worker/bookings/${bookingId}`, button: "Review the change" },
      },
    ]);
    return request.id;
  }, "This booking already has an open change request.");
  return getChangeRequest(caller, id);
}

// ---------------------------------------------------------------------------
// Respond: ACCEPT | DECLINE | WITHDRAW
// ---------------------------------------------------------------------------

export async function respondToChangeRequest(caller: Caller, id: string, input: RespondChangeRequestInput) {
  const r = await loadVisible(caller, id);
  switch (input.action) {
    case "ACCEPT":
      requireParty(caller, r, otherParty(r.proposedBy), "accept");
      if (r.direction === "WORKER_TO_OWNER") {
        if (!r.applicationId) throw AppError.conflict(OPEN_CONFLICT);
        await assignApplicant(
          r.shiftId,
          r.applicationId,
          r.id,
          { userId: caller.userId, kind: r.proposedBy === "WORKER" ? "ORG_MEMBER" : "WORKER" },
          { note: input.note },
        );
      } else {
        await acceptBookingChange(caller, r, input.note);
      }
      break;
    case "DECLINE":
      requireParty(caller, r, otherParty(r.proposedBy), "decline");
      await closeRequest(caller, r, "DECLINED", input.note);
      break;
    case "WITHDRAW":
      requireParty(caller, r, r.proposedBy, "withdraw");
      await closeRequest(caller, r, "WITHDRAWN", input.note);
      break;
  }
  return getChangeRequest(caller, id);
}

/**
 * DECLINE (responder) or WITHDRAW (raiser). A declined pre-assignment request
 * leaves the application PENDING at the posted terms; a declined booking
 * request leaves the booking unchanged (ADR-017 non-destructive default) and
 * notifies the org.
 */
async function closeRequest(
  caller: Caller,
  r: RequestWithRefs,
  status: "DECLINED" | "WITHDRAWN",
  note: string | undefined,
) {
  await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, r.shiftId);
    const { count } = await tx.shiftChangeRequest.updateMany({
      where: { id: r.id, status: "OPEN", ...unexpiredAt(dbNow) },
      data: { status, respondedById: caller.userId, respondedAt: dbNow, responseNote: note ?? null },
    });
    if (count !== 1) throw AppError.conflict(OPEN_CONFLICT);

    const actingParty = status === "WITHDRAWN" ? r.proposedBy : otherParty(r.proposedBy);
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: status === "DECLINED" ? "CHANGE_DECLINED" : "CHANGE_WITHDRAWN",
        actorId: caller.userId,
        actorKind: actingParty === "WORKER" ? "WORKER" : "ORG_MEMBER",
        applicationId: r.applicationId,
        bookingId: r.bookingId,
        changeRequestId: r.id,
      },
    ]);

    const recipients = await recipientsFor(tx, otherParty(actingParty), {
      workerProfileId: r.worker.profileId,
      organizationId: shift.organizationId,
    });
    const body =
      status === "WITHDRAWN"
        ? "The change request was withdrawn."
        : r.direction === "OWNER_TO_WORKER"
          ? "The worker declined the change. The booking stays as it was."
          : actingParty === "ORGANIZATION"
            ? "The pharmacy declined your requested changes. Your application is still active at the posted terms."
            : "The applicant declined your counter offer. Their application is still active at the posted terms.";
    await createNotifications(
      tx,
      toEach(recipients, {
        type: status === "DECLINED" ? NotificationType.CHANGE_REQUEST_DECLINED : NotificationType.CHANGE_REQUEST_WITHDRAWN,
        title: `${status === "DECLINED" ? "Change declined" : "Change withdrawn"}: ${shift.title}`,
        body,
        data: { shiftId: shift.id, applicationId: r.applicationId, bookingId: r.bookingId, changeRequestId: r.id },
      }),
    );
  }, OPEN_CONFLICT);
}

/** Worker accepts an OWNER_TO_WORKER request: the booking snapshot changes, in one transaction. */
async function acceptBookingChange(caller: Caller, r: RequestWithRefs, note: string | undefined) {
  if (!r.bookingId) throw AppError.conflict(OPEN_CONFLICT);
  const bookingId = r.bookingId;
  await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, r.shiftId);
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (booking.status !== "CONFIRMED") throw AppError.conflict("This booking is no longer confirmed.");
    if (booking.agreedStartAt.getTime() <= dbNow.getTime()) {
      throw AppError.conflict("This shift has already started. The change can no longer be accepted.");
    }
    const { count } = await tx.shiftChangeRequest.updateMany({
      where: { id: r.id, bookingId, status: "OPEN", ...unexpiredAt(dbNow) },
      data: { status: "ACCEPTED", respondedById: caller.userId, respondedAt: dbNow, responseNote: note ?? null },
    });
    if (count !== 1) throw AppError.conflict(OPEN_CONFLICT);

    const deltas = deltasFromRow(r);
    const current = bookingTerms(booking);
    // Re-validate against the booking as it is now (it may have changed since).
    const next = mergeTerms(current, deltas);
    assertValidChangeRequest(current, deltas, dbNow);
    await tx.booking.update({
      where: { id: bookingId },
      data: {
        agreedHourlyRate: new Prisma.Decimal(next.hourlyRate.toFixed(2)),
        agreedStartAt: next.startAt,
        agreedEndAt: next.endAt,
        assistantOnSite: next.assistantOnSite,
        technicianOnSite: next.technicianOnSite,
        commuteReimbursementCents: next.commuteReimbursementCents,
        accommodationReimbursementCents: next.accommodationReimbursementCents,
      },
    });
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: "CHANGE_ACCEPTED",
        actorId: caller.userId,
        actorKind: "WORKER",
        bookingId,
        changeRequestId: r.id,
        data: {
          changes: providedKeys(deltas),
          before: toBaselineJson(current) as unknown as Prisma.InputJsonValue,
          after: toBaselineJson(next) as unknown as Prisma.InputJsonValue,
        },
      },
    ]);
    await createNotifications(
      tx,
      toEach(await orgRecipientIds(tx, shift.organizationId), {
        type: NotificationType.CHANGE_REQUEST_ACCEPTED,
        title: `Change accepted: ${shift.title}`,
        body: "The worker accepted your change. The booking now has the new terms.",
        data: { shiftId: shift.id, bookingId, changeRequestId: r.id },
        email: { path: `/org/bookings/${bookingId}`, button: "View booking" },
      }),
    );
  }, OPEN_CONFLICT);
}

// ---------------------------------------------------------------------------
// Counter (pre-assignment only)
// ---------------------------------------------------------------------------

/**
 * POST /change-requests/:id/counter — the responder answers with a new
 * proposal. The parent becomes COUNTERED and a new OPEN row (proposedBy
 * flipped, same application, same frozen baseline) waits for the other side.
 * A counter is a full proposal against the baseline: terms it leaves out are
 * the posted terms (the UI prefills the modal with the offer being countered).
 */
export async function counterChangeRequest(caller: Caller, id: string, input: CounterChangeRequestInput) {
  const parent = await loadVisible(caller, id);
  if (parent.direction !== "WORKER_TO_OWNER" || !parent.applicationId) {
    throw AppError.conflict("A change on a booked shift can only be accepted or declined.");
  }
  const responder = otherParty(parent.proposedBy);
  requireParty(caller, parent, responder, "counter");
  const applicationId = parent.applicationId;

  const newId = await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, parent.shiftId);
    assertShiftAssignable(shift, dbNow, "negotiate on");

    const application = await tx.application.findUniqueOrThrow({
      where: { id: applicationId },
      select: { status: true },
    });
    if (application.status !== "PENDING") throw AppError.conflict("This application is no longer pending.");

    if ((await countersLeftOn(tx, applicationId)) === 0) {
      throw AppError.conflict(`All ${MAX_COUNTER_OFFERS} counter offers have been used. Accept or decline this one.`);
    }

    const baseline = fromBaselineJson(parent.baselineTerms);
    assertValidChangeRequest(baseline, input.changes, dbNow);
    assertCounterDiffers(baseline, deltasFromRow(parent), input.changes);

    // Parent first (frees the one-OPEN-per-application slot), conditionally.
    const { count } = await tx.shiftChangeRequest.updateMany({
      where: { id: parent.id, status: "OPEN", ...unexpiredAt(dbNow) },
      data: { status: "COUNTERED", respondedById: caller.userId, respondedAt: dbNow },
    });
    if (count !== 1) throw AppError.conflict(OPEN_CONFLICT);

    const counter = await tx.shiftChangeRequest.create({
      data: {
        shiftId: shift.id,
        direction: "WORKER_TO_OWNER",
        proposedBy: responder,
        status: "OPEN",
        applicationId,
        workerId: parent.workerId,
        raisedById: caller.userId,
        note: input.note ?? null,
        ...deltasToColumns(input.changes),
        baselineTerms: parent.baselineTerms as Prisma.InputJsonValue,
        parentRequestId: parent.id,
        expiresAt: shift.startAt,
      },
    });
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: "CHANGE_COUNTERED",
        actorId: caller.userId,
        actorKind: responder === "WORKER" ? "WORKER" : "ORG_MEMBER",
        applicationId,
        changeRequestId: counter.id,
        data: { parentRequestId: parent.id, changes: providedKeys(input.changes) },
      },
    ]);
    const recipients = await recipientsFor(tx, parent.proposedBy, {
      workerProfileId: parent.worker.profileId,
      organizationId: shift.organizationId,
    });
    const notifications: NotificationInput[] = toEach(recipients, {
      type: NotificationType.CHANGE_REQUEST_COUNTERED,
      title: `Counter offer: ${shift.title}`,
      body:
        responder === "ORGANIZATION"
          ? "The pharmacy sent a counter offer. Accept it to be booked, counter it, or decline it."
          : "The applicant sent a counter offer. Review it to accept, counter or decline.",
      data: { shiftId: shift.id, applicationId, changeRequestId: counter.id },
    });
    await createNotifications(tx, notifications);
    return counter.id;
  }, OPEN_CONFLICT);
  return getChangeRequest(caller, newId);
}

async function countersLeftOn(db: Tx | typeof prisma, applicationId: string): Promise<number> {
  return countersLeft(
    await db.shiftChangeRequest.findMany({ where: { applicationId }, select: { parentRequestId: true } }),
  );
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** GET /change-requests/:id — baseline vs proposed, plus the whole counter chain (oldest first). */
export async function getChangeRequest(caller: Caller, id: string) {
  const r = await loadVisible(caller, id);
  const now = new Date();

  // Walk up to the root, then down via `counter` — a chain is linear
  // (parentRequestId is unique).
  const ancestors: RequestWithRefs[] = [];
  let parentId = r.parentRequestId;
  while (parentId && ancestors.length < 1000) {
    const p: RequestWithRefs | null = await prisma.shiftChangeRequest.findUnique({
      where: { id: parentId },
      include: requestInclude,
    });
    if (!p) break;
    ancestors.unshift(p);
    parentId = p.parentRequestId;
  }
  const descendants: RequestWithRefs[] = [];
  let childOf = r.id;
  while (descendants.length < 1000) {
    const c: RequestWithRefs | null = await prisma.shiftChangeRequest.findUnique({
      where: { parentRequestId: childOf },
      include: requestInclude,
    });
    if (!c) break;
    descendants.push(c);
    childOf = c.id;
  }

  return {
    request: serializeChangeRequest(r, now),
    countersLeft: r.applicationId ? await countersLeftOn(prisma, r.applicationId) : 0,
    chain: [...ancestors, r, ...descendants].map((x) => serializeChangeRequest(x, now)),
  };
}

function statusWhere(status: ListChangeRequestsQuery["status"], now: Date): Prisma.ShiftChangeRequestWhereInput {
  if (!status) return {};
  if (status === "OPEN") return { status: "OPEN", ...unexpiredAt(now) };
  if (status === "EXPIRED") {
    return { OR: [{ status: "EXPIRED" }, { status: "OPEN", expiresAt: { lte: now } }] };
  }
  return { status };
}

async function listWhere(where: Prisma.ShiftChangeRequestWhereInput, query: ListChangeRequestsQuery) {
  const now = new Date();
  const fullWhere: Prisma.ShiftChangeRequestWhereInput = { AND: [where, statusWhere(query.status, now)] };
  const [rows, total] = await Promise.all([
    prisma.shiftChangeRequest.findMany({
      where: fullWhere,
      include: requestInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.shiftChangeRequest.count({ where: fullWhere }),
  ]);
  return {
    changeRequests: rows.map((r) => serializeChangeRequest(r, now)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** GET /orgs/me/shifts/:id/change-requests */
export async function listShiftChangeRequests(organizationId: string, shiftId: string, query: ListChangeRequestsQuery) {
  const shift = await prisma.shift.findFirst({ where: { id: shiftId, organizationId }, select: { id: true } });
  if (!shift) throw AppError.notFound("Shift not found");
  return listWhere({ shiftId }, query);
}

/** GET /workers/me/change-requests */
export async function listWorkerChangeRequests(workerId: string, query: ListChangeRequestsQuery) {
  return listWhere({ workerId }, query);
}

/** The application's current OPEN (and unexpired) request, if any — used by application lists. */
export function pickLiveOpen<T extends { status: RequestWithRefs["status"]; expiresAt: Date | null }>(
  rows: T[],
  now: Date,
): T | null {
  return rows.find((r) => isLiveOpen(r, now)) ?? null;
}

export { requestInclude as changeRequestInclude };
