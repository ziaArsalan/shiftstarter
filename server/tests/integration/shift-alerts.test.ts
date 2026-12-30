import { afterAll, describe, expect, it } from "vitest";
import * as shifts from "../../src/modules/shifts/shifts.service.js";
import { alertMatchingWorkers } from "../../src/modules/shifts/shiftAlerts.service.js";
import type { CreateShiftInput } from "../../src/modules/shifts/shifts.schemas.js";
import { cleanup, createOrg, createShift, createWorker, HOUR, prisma, type OrgFixture, type WorkerFixture } from "./fixtures.js";

afterAll(cleanup);

const actorOf = (org: OrgFixture) => ({ organizationId: org.organizationId, userId: org.owner.userId });

function input(org: OrgFixture, over: Partial<CreateShiftInput> = {}): CreateShiftInput {
  const startAt = new Date(Date.now() + 24 * HOUR);
  return {
    locationId: org.locationId,
    title: "Alert test",
    roleRequired: "PHARMACIST",
    startAt,
    endAt: new Date(startAt.getTime() + 8 * HOUR),
    hourlyRate: 62.5,
    requiredCredentials: [],
    requiredSkills: [],
    requiredSoftware: [],
    preferredLanguages: [],
    assistantOnSite: false,
    technicianOnSite: false,
    commuteReimbursementCents: 0,
    accommodationReimbursementCents: 0,
    publish: true,
    ...over,
  } as CreateShiftInput;
}

const alerts = (w: WorkerFixture, shiftId: string) =>
  prisma.notification.findMany({
    where: { userId: w.profileId, type: "SHIFT_POSTED", data: { path: ["shiftId"], equals: shiftId } },
    include: { deliveries: true },
  });

describe("new shift alerts", () => {
  it("tells verified workers with the same role, in the app only", async () => {
    const org = await createOrg();
    const match = await createWorker();
    const otherRole = await createWorker({ workerRole: "PHARMACY_STUDENT" });
    const unverified = await createWorker({ registrationStatus: "IN_PROGRESS" });
    const suspended = await createWorker();
    await prisma.profile.update({ where: { id: suspended.profileId }, data: { status: "SUSPENDED" } });

    const { id } = await shifts.createShift(actorOf(org), input(org));
    const [alert, ...more] = await alerts(match, id);
    expect(more).toEqual([]);
    expect(alert).toMatchObject({ title: "New Pharmacist shift in Toronto", readAt: null, deliveries: [] });
    expect(alert!.body).toMatch(/^\$62\.50\/hour\. .+ to .+/);
    for (const w of [otherRole, unverified, suspended]) expect(await alerts(w, id)).toEqual([]);
  });

  it("stays quiet about a draft until it is published", async () => {
    const org = await createOrg();
    const w = await createWorker();
    const { id } = await shifts.createShift(actorOf(org), input(org, { publish: false }));
    expect(await alerts(w, id)).toHaveLength(0);
    await shifts.publishShift(actorOf(org), id);
    expect(await alerts(w, id)).toHaveLength(1);
  });

  it("a corrected role reaches the right workers, and nobody hears twice", async () => {
    const org = await createOrg();
    const pharmacist = await createWorker();
    const student = await createWorker({ workerRole: "PHARMACY_STUDENT" });
    const { id } = await shifts.createShift(actorOf(org), input(org, { roleRequired: "PHARMACY_STUDENT" }));
    expect([(await alerts(student, id)).length, (await alerts(pharmacist, id)).length]).toEqual([1, 0]);
    await shifts.updateShift(actorOf(org), id, { roleRequired: "PHARMACIST" });
    await shifts.updateShift(actorOf(org), id, { title: "Only the title" });
    await shifts.updateShift(actorOf(org), id, { roleRequired: "PHARMACY_STUDENT" });
    expect([(await alerts(student, id)).length, (await alerts(pharmacist, id)).length]).toEqual([1, 1]);
  });

  it("never points to a shift workers can't open", async () => {
    const org = await createOrg();
    const w = await createWorker();
    const started = await createShift(org, { startInHours: -1 });
    const cancelled = await createShift(org, { status: "CANCELLED" });
    for (const s of [started, cancelled]) {
      await alertMatchingWorkers(s.id, org.owner.userId);
      expect(await alerts(w, s.id)).toEqual([]);
    }
  });
});
