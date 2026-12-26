import type { Application, Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { writeShiftEvents, type ShiftEventInput } from "../shiftEvents/shiftEvents.service.js";
import {
  createNotifications,
  NotificationType,
  orgRecipientIds,
  toEach,
} from "../notifications/notifications.service.js";
import {
  assertShiftAssignable,
  assignApplicant,
  lockShift,
  serializeBooking,
} from "../assign/assign.service.js";
import {
  changeRequestInclude,
  openWorkerRequestInTx,
  pickLiveOpen,
  serializeChangeRequest,
} from "../changeRequests/changeRequests.service.js";
import { countersLeft } from "../changeRequests/changeRequests.rules.js";
import { getWorkerRatings } from "../reviews/reviews.service.js";
import { isAssignable } from "../shifts/shifts.rules.js";
import { getWorkerBaseRewardCents, serializeShift, shiftListingInclude } from "../shifts/shifts.serialize.js";
import type { ApplyInput, ListApplicationsQuery, UpdateApplicationInput } from "./applications.schemas.js";

/**
 * Applications (plan item 9). Tenant scoping: a worker sees only their own
 * applications; an org member only applications to their org's shifts.
 * Assign goes through the single assign transaction (assign/assign.service.ts).
 */

function serializeApplication(a: Application) {
  return {
    id: a.id,
    shiftId: a.shiftId,
    workerId: a.workerId,
    status: a.status,
    coverNote: a.coverNote,
    appliedAt: a.appliedAt,
    decidedAt: a.decidedAt,
  };
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

/** POST /shifts/:id/applications — worker applies, optionally with requested changes (same txn). */
export async function applyToShift(caller: Caller, shiftId: string, input: ApplyInput) {
  if (!caller.workerId) throw AppError.forbidden("A worker profile is required for this action");
  const workerId = caller.workerId;

  const workerProfile = await prisma.workerProfile.findUnique({
    where: { id: workerId },
    select: { registrationStatus: true },
  });
  if (!workerProfile || workerProfile.registrationStatus !== "VERIFIED") {
    throw AppError.forbidden("Your registration must be verified before you can apply to shifts.");
  }

  const applicationId = await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, shiftId);
    if (shift.status === "DRAFT") throw AppError.notFound("Shift not found"); // drafts are invisible to workers
    assertShiftAssignable(shift, dbNow, "apply to");

    const existing = await tx.application.findUnique({
      where: { shiftId_workerId: { shiftId, workerId } },
      select: { id: true, status: true },
    });
    let application: Application;
    if (existing && existing.status !== "WITHDRAWN") {
      throw AppError.conflict("You have already applied to this shift.");
    } else if (existing) {
      // Re-applying after a withdrawal reuses the row (unique per shift+worker).
      application = await tx.application.update({
        where: { id: existing.id },
        data: { status: "PENDING", coverNote: input.coverNote ?? null, appliedAt: dbNow, decidedAt: null },
      });
    } else {
      application = await tx.application.create({
        data: { shiftId, workerId, status: "PENDING", coverNote: input.coverNote ?? null, appliedAt: dbNow },
      });
    }

    await writeShiftEvents(tx, [
      {
        shiftId,
        type: "APPLIED",
        actorId: caller.userId,
        actorKind: "WORKER",
        applicationId: application.id,
        data: { withChanges: input.changes !== undefined, reapplied: Boolean(existing) },
      },
    ]);

    let changeRequestId: string | null = null;
    if (input.changes !== undefined) {
      // Validation failure here rolls back the application too.
      const request = await openWorkerRequestInTx(tx, {
        shift,
        dbNow,
        applicationId: application.id,
        workerId,
        raisedById: caller.userId,
        changes: input.changes,
        note: input.changeNote,
        notify: false,
      });
      changeRequestId = request.id;
    }

    await createNotifications(
      tx,
      toEach(await orgRecipientIds(tx, shift.organizationId), {
        type: changeRequestId ? NotificationType.CHANGE_REQUEST_RECEIVED : NotificationType.APPLICATION_RECEIVED,
        title: `${changeRequestId ? "New application with requested changes" : "New application"}: ${shift.title}`,
        body: changeRequestId
          ? "Someone applied and asked to change the terms. Review it to accept, counter or decline."
          : "Someone applied at the posted terms.",
        data: { shiftId, applicationId: application.id, changeRequestId },
      }),
    );
    return application.id;
  }, "You have already applied to this shift.");

  return getMyApplication(workerId, applicationId);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

const workerApplicationInclude = {
  shift: { include: shiftListingInclude },
  booking: true,
  changeRequests: { include: changeRequestInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
} satisfies Prisma.ApplicationInclude;

type WorkerApplicationRow = Prisma.ApplicationGetPayload<{ include: typeof workerApplicationInclude }>;

function serializeWorkerApplication(a: WorkerApplicationRow, baseRewardCents: number, now: Date) {
  const latest = a.changeRequests[0] ?? null;
  return {
    ...serializeApplication(a),
    shift: serializeShift(a.shift, { baseRewardCents, now }),
    booking: a.booking ? serializeBooking(a.booking) : null,
    hasOpenChangeRequest: pickLiveOpen(a.changeRequests, now) !== null,
    /** Most recent request on this application (its status shows the negotiation state). */
    latestChangeRequest: latest ? serializeChangeRequest(latest, now) : null,
    countersLeft: countersLeft(a.changeRequests),
  };
}

async function getMyApplication(workerId: string, id: string) {
  const [row, baseRewardCents] = await Promise.all([
    prisma.application.findFirst({ where: { id, workerId }, include: workerApplicationInclude }),
    getWorkerBaseRewardCents(),
  ]);
  if (!row) throw AppError.notFound("Application not found");
  return { application: serializeWorkerApplication(row, baseRewardCents, new Date()) };
}

/** GET /workers/me/applications */
export async function listMyApplications(workerId: string, query: ListApplicationsQuery) {
  const where: Prisma.ApplicationWhereInput = { workerId, ...(query.status ? { status: query.status } : {}) };
  const [rows, total, baseRewardCents] = await Promise.all([
    prisma.application.findMany({
      where,
      include: workerApplicationInclude,
      orderBy: [{ appliedAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.application.count({ where }),
    getWorkerBaseRewardCents(),
  ]);
  const now = new Date();
  return {
    applications: rows.map((a) => serializeWorkerApplication(a, baseRewardCents, now)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/**
 * GET /orgs/me/shifts/:id/applications — each row flags whether an OPEN
 * (unexpired) change request exists, and `action` tells the UI which button to
 * show: ASSIGN (green), REVIEW (blue), or null (not actionable: application not
 * pending, or the shift is not assignable — expired / cancelled / filled).
 */
export async function listShiftApplications(organizationId: string, shiftId: string, query: ListApplicationsQuery) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, organizationId },
    select: { id: true, status: true, startAt: true },
  });
  if (!shift) throw AppError.notFound("Shift not found");

  const rows = await prisma.application.findMany({
    where: { shiftId, ...(query.status ? { status: query.status } : {}) },
    include: {
      worker: {
        select: {
          id: true,
          workerRole: true,
          yearsExperience: true,
          city: true,
          state: true,
          profileId: true,
          profile: { select: { fullName: true } },
        },
      },
      booking: { select: { id: true, status: true } },
      changeRequests: {
        where: { status: "OPEN" },
        include: changeRequestInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      },
    },
    orderBy: [{ appliedAt: "asc" }, { id: "asc" }],
    skip: (query.page - 1) * query.pageSize,
    take: query.pageSize,
  });
  const total = await prisma.application.count({
    where: { shiftId, ...(query.status ? { status: query.status } : {}) },
  });

  const ratings = await getWorkerRatings(rows.map((a) => a.worker.profileId));
  const now = new Date();
  const shiftAssignable = isAssignable(shift, now);
  return {
    shiftAssignable,
    applications: rows.map((a) => {
      const open = pickLiveOpen(a.changeRequests, now);
      const action = a.status === "PENDING" && shiftAssignable ? (open ? "REVIEW" : "ASSIGN") : null;
      return {
        ...serializeApplication(a),
        worker: {
          id: a.worker.id,
          fullName: a.worker.profile.fullName,
          workerRole: a.worker.workerRole,
          yearsExperience: a.worker.yearsExperience,
          city: a.worker.city,
          state: a.worker.state,
          rating: ratings.get(a.worker.profileId) ?? { average: null, count: 0 },
        },
        booking: a.booking,
        hasOpenChangeRequest: open !== null,
        openChangeRequest: open ? serializeChangeRequest(open, now) : null,
        action,
      };
    }),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

// ---------------------------------------------------------------------------
// PATCH /applications/:id — ASSIGN | REJECT | WITHDRAW
// ---------------------------------------------------------------------------

export async function updateApplication(caller: Caller, id: string, input: UpdateApplicationInput) {
  const app = await prisma.application.findUnique({
    where: { id },
    select: { id: true, shiftId: true, workerId: true, shift: { select: { organizationId: true } } },
  });
  const isWorker = Boolean(app && caller.workerId && caller.workerId === app.workerId);
  const isOrg = Boolean(app && isOrgMemberOf(caller, app.shift.organizationId));
  if (!app || (!isWorker && !isOrg)) throw AppError.notFound("Application not found");

  if (input.action === "ASSIGN") {
    if (!isOrg) throw AppError.forbidden("Only the pharmacy can assign an applicant");
    const result = await assignApplicant(app.shiftId, id, null, { userId: caller.userId, kind: "ORG_MEMBER" }, {
      note: input.note,
    });
    const [application, booking] = await Promise.all([
      prisma.application.findUniqueOrThrow({ where: { id } }),
      prisma.booking.findUniqueOrThrow({ where: { id: result.bookingId } }),
    ]);
    return { application: serializeApplication(application), booking: serializeBooking(booking) };
  }

  if (input.action === "REJECT" && !isOrg) throw AppError.forbidden("Only the pharmacy can reject an applicant");
  if (input.action === "WITHDRAW" && !isWorker) throw AppError.forbidden("Only the applicant can withdraw");

  await closeApplication(caller, app.shiftId, id, input.action === "REJECT" ? "REJECTED" : "WITHDRAWN", input.note);
  const application = await prisma.application.findUniqueOrThrow({ where: { id } });
  return { application: serializeApplication(application), booking: null };
}

/**
 * REJECT (org) / WITHDRAW (worker) a PENDING application. Its OPEN change
 * request, if any, is VOIDED in the same transaction (ADR-017: withdrawing the
 * application voids its open request; a rejected application can't keep one).
 */
async function closeApplication(
  caller: Caller,
  shiftId: string,
  applicationId: string,
  status: "REJECTED" | "WITHDRAWN",
  note: string | undefined,
) {
  await runTx(async (tx: Tx) => {
    const { shift, dbNow } = await lockShift(tx, shiftId);
    const { count } = await tx.application.updateMany({
      where: { id: applicationId, status: "PENDING" },
      data: { status, decidedAt: dbNow },
    });
    if (count !== 1) throw AppError.conflict("This application is no longer pending.");

    const reason = status === "REJECTED" ? "APPLICATION_REJECTED" : "APPLICATION_WITHDRAWN";
    const open = await tx.shiftChangeRequest.findMany({
      where: { applicationId, status: "OPEN" },
      select: { id: true },
    });
    if (open.length > 0) {
      await tx.shiftChangeRequest.updateMany({
        where: { id: { in: open.map((r) => r.id) }, status: "OPEN" },
        data: { status: "VOIDED", respondedAt: dbNow, responseNote: reason },
      });
    }

    const events: ShiftEventInput[] = [
      {
        shiftId,
        type: status === "REJECTED" ? "APPLICATION_REJECTED" : "APPLICATION_WITHDRAWN",
        actorId: caller.userId,
        actorKind: status === "REJECTED" ? "ORG_MEMBER" : "WORKER",
        applicationId,
        ...(note ? { data: { note } } : {}),
      },
      ...open.map<ShiftEventInput>((r) => ({
        shiftId,
        type: "CHANGE_VOIDED",
        actorId: null,
        actorKind: "SYSTEM",
        applicationId,
        changeRequestId: r.id,
        data: { reason },
      })),
    ];
    await writeShiftEvents(tx, events);

    if (status === "REJECTED") {
      const worker = await tx.application.findUniqueOrThrow({
        where: { id: applicationId },
        select: { worker: { select: { profileId: true } } },
      });
      await createNotifications(tx, [
        {
          userId: worker.worker.profileId,
          type: NotificationType.APPLICATION_REJECTED,
          title: `Application not selected: ${shift.title}`,
          body: "The pharmacy did not select your application for this shift.",
          data: { shiftId, applicationId },
          email: { path: "/worker/applications", button: "View my applications" },
        },
      ]);
    } else {
      await createNotifications(
        tx,
        toEach(await orgRecipientIds(tx, shift.organizationId), {
          type: NotificationType.APPLICATION_WITHDRAWN,
          title: `Application withdrawn: ${shift.title}`,
          body: "An applicant withdrew their application.",
          data: { shiftId, applicationId },
        }),
      );
    }
  }, "This application is no longer pending.");
}
