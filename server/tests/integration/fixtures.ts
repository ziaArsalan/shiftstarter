import { randomUUID } from "node:crypto";
import { Prisma, type RegistrationStatus, type ShiftStatus, type WorkerRole } from "@prisma/client";
import { prisma } from "../../src/lib/prisma.js";
import type { Caller } from "../../src/lib/caller.js";

/**
 * Test data for DB-backed tests. Every row is tagged with a per-run id so
 * parallel test files never collide, and `cleanup()` removes exactly what was
 * created (FK order: bookings -> shifts (cascades applications, requests,
 * events) -> locations -> orgs -> profiles (cascades workers, memberships,
 * notifications)). Reward accounts and payments are removed before bookings.
 */

const HOUR = 3_600_000;
const RUN = randomUUID().slice(0, 8);

const created = { orgIds: new Set<string>(), profileIds: new Set<string>() };

export interface OrgFixture {
  organizationId: string;
  locationId: string;
  owner: Caller;
  manager: Caller;
}

export interface WorkerFixture {
  caller: Caller;
  profileId: string;
  workerId: string;
}

async function profile(label: string) {
  const id = randomUUID();
  await prisma.profile.create({
    data: { id, email: `${label}-${RUN}-${id.slice(0, 8)}@test.local`, fullName: `${label} ${id.slice(0, 4)}` },
  });
  created.profileIds.add(id);
  return id;
}

export async function createOrg(): Promise<OrgFixture> {
  const ownerId = await profile("owner");
  const managerId = await profile("manager");
  const org = await prisma.organization.create({ data: { name: `Test Pharmacy ${RUN}` } });
  created.orgIds.add(org.id);
  await prisma.membership.createMany({
    data: [
      { organizationId: org.id, profileId: ownerId, role: "OWNER" },
      { organizationId: org.id, profileId: managerId, role: "MANAGER" },
    ],
  });
  const location = await prisma.pharmacyLocation.create({
    data: {
      organizationId: org.id,
      name: "Main St",
      addressLine1: "1 Main St",
      city: "Toronto",
      state: "ON",
      postalCode: "M5V 1A1",
      country: "CA",
    },
  });
  const caller = (userId: string, orgRole: "OWNER" | "MANAGER"): Caller => ({
    userId,
    workerId: null,
    organizationId: org.id,
    orgRole,
  });
  return {
    organizationId: org.id,
    locationId: location.id,
    owner: caller(ownerId, "OWNER"),
    manager: caller(managerId, "MANAGER"),
  };
}

/** Verified by default, because only verified workers may apply to shifts. */
export async function createWorker(
  opts: { workerRole?: WorkerRole; registrationStatus?: RegistrationStatus } = {},
): Promise<WorkerFixture> {
  const profileId = await profile("worker");
  const worker = await prisma.workerProfile.create({ 
    data: {
      profileId,
      workerRole: opts.workerRole ?? "PHARMACIST",
      registrationStatus: opts.registrationStatus ?? "VERIFIED",
    },
  });
  return {
    profileId,
    workerId: worker.id,
    caller: { userId: profileId, workerId: worker.id, organizationId: null, orgRole: null },
  };
}

/** A SUPER_ADMIN profile (admin endpoints take its id as the actor). */
export async function createAdmin(): Promise<string> {
  const id = await profile("admin");
  await prisma.profile.update({ where: { id }, data: { platformRole: "SUPER_ADMIN" } });
  return id;
}

export const BASE_RATE = 60;

export async function createShift(
  org: OrgFixture,
  opts: { startInHours?: number; status?: ShiftStatus; rewardBoostCents?: number } = {},
) {
  const startAt = new Date(Date.now() + (opts.startInHours ?? 48) * HOUR);
  return prisma.shift.create({
    data: {
      organizationId: org.organizationId,
      locationId: org.locationId,
      title: `Test shift ${RUN}`,
      roleRequired: "PHARMACIST",
      startAt,
      endAt: new Date(startAt.getTime() + 8 * HOUR),
      hourlyRate: new Prisma.Decimal(BASE_RATE),
      status: opts.status ?? "OPEN",
      rewardBoostCents: opts.rewardBoostCents ?? 0,
    },
  });
}

export async function cleanup() {
  const orgIds = [...created.orgIds];
  const profileIds = [...created.profileIds];
  // Reward accounts (cascade: ledger lines, redemptions) and payments reference
  // bookings/profiles, so they go first.
  await prisma.rewardAccount.deleteMany({
    where: {
      OR: [{ organizationId: { in: orgIds } }, { worker: { profileId: { in: profileIds } } }],
    },
  });
  if (orgIds.length > 0) {
    await prisma.payment.deleteMany({ where: { booking: { shift: { organizationId: { in: orgIds } } } } });
    await prisma.dispute.deleteMany({ where: { booking: { shift: { organizationId: { in: orgIds } } } } });
    await prisma.booking.deleteMany({ where: { shift: { organizationId: { in: orgIds } } } });
    await prisma.shift.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.pharmacyLocation.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  }
  if (profileIds.length > 0) {
    const workerIds = (
      await prisma.workerProfile.findMany({ where: { profileId: { in: profileIds } }, select: { id: true } })
    ).map((w) => w.id);
    await prisma.adminAuditLog.deleteMany({ where: { workerId: { in: workerIds } } });
    await prisma.conversation.deleteMany({ where: { messages: { some: { senderId: { in: profileIds } } } } });
    await prisma.consentRecord.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.analyticsEvent.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.profile.deleteMany({ where: { id: { in: profileIds } } });
  }
  created.orgIds.clear();
  created.profileIds.clear();
}

export { HOUR, prisma };
