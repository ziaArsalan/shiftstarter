import { Prisma, type Shift } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeShiftEvents, type ShiftEventInput } from "../shiftEvents/shiftEvents.service.js";
import { createNotifications, type NotificationInput } from "../notifications/notifications.service.js";
import {
  assertValidShiftTerms,
  changedNegotiableTerms,
  isCancellable,
  isEditable,
  type NegotiableTerms,
} from "./shifts.rules.js";
import { getWorkerBaseRewardCents, serializeShift, shiftListingInclude } from "./shifts.serialize.js";
import { alertMatchingWorkers } from "./shiftAlerts.service.js";
import type {
  CancelShiftInput,
  CreateShiftInput,
  ListOrgShiftsQuery,
  UpdateShiftInput,
} from "./shifts.schemas.js";

/**
 * Org-side shift management. TENANT SCOPING: Express bypasses RLS, so every
 * query here filters by the caller's organizationId (resolved from their
 * membership in the controller). A shift id from another org is a 404.
 */

export interface OrgActor {
  organizationId: string;
  userId: string; // Profile id of the acting OWNER/MANAGER
}

type Tx = Prisma.TransactionClient;

function termsOf(shift: Shift): NegotiableTerms {
  return {
    hourlyRate: Number(shift.hourlyRate),
    startAt: shift.startAt,
    endAt: shift.endAt,
    assistantOnSite: shift.assistantOnSite,
    technicianOnSite: shift.technicianOnSite,
    commuteReimbursementCents: shift.commuteReimbursementCents,
    accommodationReimbursementCents: shift.accommodationReimbursementCents,
  };
}

async function ownedLocationOrThrow(db: Tx | typeof prisma, organizationId: string, locationId: string) {
  const location = await db.pharmacyLocation.findFirst({
    where: { id: locationId, organizationId },
    select: { id: true },
  });
  if (!location) {
    throw AppError.validation("Choose one of your organization's locations", [
      { path: "locationId", message: "Location not found in your organization" },
    ]);
  }
}

/**
 * Lock the shift row (SELECT ... FOR UPDATE) inside a transaction, scoped to the
 * caller's org. Serialises with the A2 assign transaction, which takes the same lock.
 */
async function lockOwnedShift(tx: Tx, organizationId: string, shiftId: string): Promise<Shift> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Shift" WHERE id = ${shiftId} AND "organizationId" = ${organizationId} FOR UPDATE`;
  if (locked.length === 0) throw AppError.notFound("Shift not found");
  return tx.shift.findUniqueOrThrow({ where: { id: shiftId } });
}

async function serializeOne(shiftId: string) {
  const [shift, baseRewardCents] = await Promise.all([
    prisma.shift.findUniqueOrThrow({ where: { id: shiftId }, include: shiftListingInclude }),
    getWorkerBaseRewardCents(),
  ]);
  return serializeShift(shift, { baseRewardCents, now: new Date() });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listOrgShifts(organizationId: string, query: ListOrgShiftsQuery) {
  const where: Prisma.ShiftWhereInput = {
    organizationId,
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total, baseRewardCents] = await Promise.all([
    prisma.shift.findMany({
      where,
      include: shiftListingInclude,
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.shift.count({ where }),
    getWorkerBaseRewardCents(),
  ]);
  const now = new Date();
  return {
    shifts: rows.map((s) => serializeShift(s, { baseRewardCents, now })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getOrgShift(organizationId: string, shiftId: string) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, organizationId },
    select: { id: true },
  });
  if (!shift) throw AppError.notFound("Shift not found");
  return serializeOne(shift.id);
}

// ---------------------------------------------------------------------------
// Create / publish
// ---------------------------------------------------------------------------

export async function createShift(actor: OrgActor, input: CreateShiftInput) {
  const now = new Date();
  const rewardBoostCents = input.rewardBoostCents ?? 0;
  assertValidShiftTerms({ ...input, rewardBoostCents }, now, { requireFutureStart: true });
  await ownedLocationOrThrow(prisma, actor.organizationId, input.locationId);

  const id = await prisma.$transaction(async (tx) => {
    const shift = await tx.shift.create({
      data: {
        organizationId: actor.organizationId,
        locationId: input.locationId,
        title: input.title,
        description: input.description ?? null,
        roleRequired: input.roleRequired,
        startAt: input.startAt,
        endAt: input.endAt,
        hourlyRate: new Prisma.Decimal(input.hourlyRate.toFixed(2)),
        requiredCredentials: input.requiredCredentials,
        requiredSkills: input.requiredSkills,
        requiredSoftware: input.requiredSoftware,
        preferredLanguages: input.preferredLanguages,
        assistantOnSite: input.assistantOnSite,
        technicianOnSite: input.technicianOnSite,
        commuteReimbursementCents: input.commuteReimbursementCents,
        accommodationReimbursementCents: input.accommodationReimbursementCents,
        rewardBoostCents,
        status: input.publish ? "OPEN" : "DRAFT",
        // slots: never set from input (Q-Z1) — DB default 1.
      },
    });
    const events: ShiftEventInput[] = [
      { shiftId: shift.id, type: "SHIFT_CREATED", actorId: actor.userId, actorKind: "ORG_MEMBER" },
    ];
    if (input.publish) {
      events.push({ shiftId: shift.id, type: "SHIFT_PUBLISHED", actorId: actor.userId, actorKind: "ORG_MEMBER" });
    }
    await writeShiftEvents(tx, events);
    return shift.id;
  });

  const [shift] = await Promise.all([serializeOne(id), input.publish ? alertMatchingWorkers(id, actor.userId) : null]);
  return shift;
}

export async function publishShift(actor: OrgActor, shiftId: string) {
  await prisma.$transaction(async (tx) => {
    const shift = await lockOwnedShift(tx, actor.organizationId, shiftId);
    if (shift.status !== "DRAFT") throw AppError.conflict("Only a draft shift can be published");
    assertValidShiftTerms(
      { ...termsOf(shift), rewardBoostCents: shift.rewardBoostCents },
      new Date(),
      { requireFutureStart: true },
    );
    await tx.shift.update({ where: { id: shift.id }, data: { status: "OPEN" } });
    await writeShiftEvents(tx, [
      { shiftId: shift.id, type: "SHIFT_PUBLISHED", actorId: actor.userId, actorKind: "ORG_MEMBER" },
    ]);
  });
  const [shift] = await Promise.all([serializeOne(shiftId), alertMatchingWorkers(shiftId, actor.userId)]);
  return shift;
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export async function updateShift(actor: OrgActor, shiftId: string, input: UpdateShiftInput) {
  const newRole = await prisma.$transaction(async (tx) => {
    const shift = await lockOwnedShift(tx, actor.organizationId, shiftId);
    if (!isEditable(shift.status)) {
      throw AppError.conflict(
        shift.status === "FILLED"
          ? "This shift is assigned; the booking holds the agreed terms. Request a change on the booking instead."
          : "This shift can no longer be edited",
      );
    }
    if (input.locationId && input.locationId !== shift.locationId) {
      await ownedLocationOrThrow(tx, actor.organizationId, input.locationId);
    }

    const before = termsOf(shift);
    const after: NegotiableTerms = {
      hourlyRate: input.hourlyRate ?? before.hourlyRate,
      startAt: input.startAt ?? before.startAt,
      endAt: input.endAt ?? before.endAt,
      assistantOnSite: input.assistantOnSite ?? before.assistantOnSite,
      technicianOnSite: input.technicianOnSite ?? before.technicianOnSite,
      commuteReimbursementCents: input.commuteReimbursementCents ?? before.commuteReimbursementCents,
      accommodationReimbursementCents:
        input.accommodationReimbursementCents ?? before.accommodationReimbursementCents,
    };
    const rewardBoostCents = input.rewardBoostCents ?? shift.rewardBoostCents;
    const changed = changedNegotiableTerms(before, after);
    const timesChanged = changed.includes("startAt") || changed.includes("endAt");
    assertValidShiftTerms({ ...after, rewardBoostCents }, new Date(), {
      requireFutureStart: timesChanged,
    });

    await tx.shift.update({
      where: { id: shift.id },
      data: {
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.roleRequired !== undefined ? { roleRequired: input.roleRequired } : {}),
        ...(input.requiredCredentials !== undefined
          ? { requiredCredentials: input.requiredCredentials }
          : {}),
        ...(input.requiredSkills !== undefined ? { requiredSkills: input.requiredSkills } : {}),
        ...(input.requiredSoftware !== undefined ? { requiredSoftware: input.requiredSoftware } : {}),
        ...(input.preferredLanguages !== undefined ? { preferredLanguages: input.preferredLanguages } : {}),
        hourlyRate: new Prisma.Decimal(after.hourlyRate.toFixed(2)),
        startAt: after.startAt,
        endAt: after.endAt,
        assistantOnSite: after.assistantOnSite,
        technicianOnSite: after.technicianOnSite,
        commuteReimbursementCents: after.commuteReimbursementCents,
        accommodationReimbursementCents: after.accommodationReimbursementCents,
        rewardBoostCents,
      },
    });

    const otherChanged: string[] = (
      ["locationId", "title", "description", "roleRequired", "requiredCredentials"] as const
    ).filter((k) => input[k] !== undefined);
    if (input.rewardBoostCents !== undefined && input.rewardBoostCents !== shift.rewardBoostCents) {
      otherChanged.push("rewardBoostCents");
    }
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: "SHIFT_UPDATED",
        actorId: actor.userId,
        actorKind: "ORG_MEMBER",
        data: { changedTerms: changed, changedFields: otherChanged },
      },
    ]);

    // ADR-017: editing an OPEN shift's negotiable terms makes every OPEN
    // pre-assignment request's baseline stale -> void them and notify.
    if (shift.status === "OPEN" && changed.length > 0) {
      await voidOpenWork(tx, shift, { reason: "TERMS_CHANGED", voidApplications: false });
    }
    return shift.status === "OPEN" && input.roleRequired !== undefined && input.roleRequired !== shift.roleRequired;
  });
  // A corrected role opens the shift to workers who haven't heard of it.
  const [shift] = await Promise.all([serializeOne(shiftId), newRole ? alertMatchingWorkers(shiftId, actor.userId) : null]);
  return shift;
}

// ---------------------------------------------------------------------------
// Cancel / delete
// ---------------------------------------------------------------------------

export async function cancelShift(actor: OrgActor, shiftId: string, input: CancelShiftInput) {
  await prisma.$transaction(async (tx) => {
    const shift = await lockOwnedShift(tx, actor.organizationId, shiftId);
    if (!isCancellable(shift.status)) {
      throw AppError.conflict(
        shift.status === "FILLED"
          ? "This shift is assigned. Cancel the booking instead."
          : "This shift is already closed",
      );
    }
    await tx.shift.update({ where: { id: shift.id }, data: { status: "CANCELLED" } });
    await writeShiftEvents(tx, [
      {
        shiftId: shift.id,
        type: "SHIFT_CANCELLED",
        actorId: actor.userId,
        actorKind: "ORG_MEMBER",
        ...(input.reason ? { data: { reason: input.reason } } : {}),
      },
    ]);
    await voidOpenWork(tx, shift, { reason: "SHIFT_CANCELLED", voidApplications: true });
  });
  return serializeOne(shiftId);
}

export async function deleteShift(actor: OrgActor, shiftId: string) {
  await prisma.$transaction(async (tx) => {
    const shift = await lockOwnedShift(tx, actor.organizationId, shiftId);
    if (shift.status !== "DRAFT") {
      throw AppError.conflict("Only a draft shift can be deleted. Cancel a published shift instead.");
    }
    // Drafts are never visible to workers, so there are no applications or
    // requests to void; SHIFT_CREATED events cascade with the row.
    await tx.shift.delete({ where: { id: shift.id } });
  });
}

// ---------------------------------------------------------------------------
// Void cascade (shared by cancel and terms edit)
// ---------------------------------------------------------------------------

type VoidReason = "SHIFT_CANCELLED" | "TERMS_CHANGED";

/**
 * Void the shift's OPEN change requests (TERMS_CHANGED: only pre-assignment
 * WORKER_TO_OWNER ones) and, when `voidApplications`, its PENDING applications.
 * Writes ShiftEvents and one in-app notification per affected worker. Must run
 * inside the transaction that holds the shift row lock.
 */
async function voidOpenWork(
  tx: Tx,
  shift: Shift,
  opts: { reason: VoidReason; voidApplications: boolean },
) {
  const requests = await tx.shiftChangeRequest.findMany({
    where: {
      shiftId: shift.id,
      status: "OPEN",
      ...(opts.reason === "TERMS_CHANGED" ? { direction: "WORKER_TO_OWNER" as const } : {}),
    },
    select: { id: true, applicationId: true, worker: { select: { profileId: true } } },
  });
  const applications = opts.voidApplications
    ? await tx.application.findMany({
        where: { shiftId: shift.id, status: "PENDING" },
        select: { id: true, worker: { select: { profileId: true } } },
      })
    : [];

  const now = new Date();
  if (requests.length > 0) {
    await tx.shiftChangeRequest.updateMany({
      where: { id: { in: requests.map((r) => r.id) }, status: "OPEN" },
      data: { status: "VOIDED", respondedAt: now, responseNote: opts.reason },
    });
  }
  if (applications.length > 0) {
    await tx.application.updateMany({
      where: { id: { in: applications.map((a) => a.id) }, status: "PENDING" },
      data: { status: "VOIDED", decidedAt: now },
    });
  }

  await writeShiftEvents(tx, [
    ...requests.map<ShiftEventInput>((r) => ({
      shiftId: shift.id,
      type: "CHANGE_VOIDED",
      actorId: null,
      actorKind: "SYSTEM",
      changeRequestId: r.id,
      applicationId: r.applicationId,
      data: { reason: opts.reason },
    })),
    ...applications.map<ShiftEventInput>((a) => ({
      shiftId: shift.id,
      type: "APPLICATION_VOIDED",
      actorId: null,
      actorKind: "SYSTEM",
      applicationId: a.id,
      data: { reason: opts.reason },
    })),
  ]);

  // One notification per affected worker.
  const workerProfileIds = new Set<string>([
    ...requests.map((r) => r.worker.profileId),
    ...applications.map((a) => a.worker.profileId),
  ]);
  const notifications: NotificationInput[] = [...workerProfileIds].map((userId) =>
    opts.reason === "SHIFT_CANCELLED"
      ? {
          userId,
          type: "SHIFT_CANCELLED",
          title: `Shift cancelled: ${shift.title}`,
          body: "The pharmacy cancelled this shift. Your application and any open change request were closed.",
          data: { shiftId: shift.id },
        }
      : {
          userId,
          type: "CHANGE_REQUEST_VOIDED",
          title: `Shift terms changed: ${shift.title}`,
          body: "The pharmacy changed this shift's terms, so your open change request was closed. Your application is still active at the new posted terms.",
          data: { shiftId: shift.id, reason: opts.reason },
        },
  );
  await createNotifications(tx, notifications);
}

// ---------------------------------------------------------------------------
// Matching workers (read-only — no auto-invites)
// ---------------------------------------------------------------------------

/**
 * Workers whose role matches the shift and who have an availability window
 * overlapping it. Read-only; only fields safe to show an org are returned.
 */
export async function matchingWorkers(organizationId: string, shiftId: string, limit: number) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, organizationId },
    select: { roleRequired: true, startAt: true, endAt: true },
  });
  if (!shift) throw AppError.notFound("Shift not found");

  const where: Prisma.WorkerProfileWhereInput = {
    workerRole: shift.roleRequired,
    profile: { status: "ACTIVE" },
    availability: { some: { startAt: { lt: shift.endAt }, endAt: { gt: shift.startAt } } },
  };
  const [count, workers] = await Promise.all([
    prisma.workerProfile.count({ where }),
    limit === 0
      ? Promise.resolve([])
      : prisma.workerProfile.findMany({
          where,
          take: limit,
          orderBy: { id: "asc" },
          select: {
            id: true,
            workerRole: true,
            city: true,
            state: true,
            yearsExperience: true,
            profile: { select: { fullName: true } },
          },
        }),
  ]);
  return {
    count,
    workers: workers.map((w) => ({
      id: w.id,
      fullName: w.profile.fullName,
      workerRole: w.workerRole,
      city: w.city,
      state: w.state,
      yearsExperience: w.yearsExperience,
    })),
  };
}
