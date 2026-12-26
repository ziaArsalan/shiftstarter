import { afterAll, describe, expect, it } from "vitest";
import { searchShifts } from "../../src/modules/shifts/search.service.js";
import { searchShiftsQuery } from "../../src/modules/shifts/shifts.schemas.js";
import { cleanup, createOrg, createShift, createWorker, HOUR, prisma } from "./fixtures.js";

/** Marketplace search filters, against the LOCAL database. */

afterAll(cleanup);

describe("boosted filter", () => {
  it("returns only shifts with a boost, and everything when it is off", async () => {
    const [org, worker] = [await createOrg(), await createWorker()];
    const plain = await createShift(org);
    const boosted = await createShift(org, { rewardBoostCents: 1000 });
    const mine = async (query: Record<string, string>) => {
      const found = await searchShifts(worker.caller, searchShiftsQuery.parse({ pageSize: "50", ...query }));
      return found.shifts.map((s) => s.id).filter((id) => id === plain.id || id === boosted.id);
    };

    expect(await mine({ boosted: "true" })).toEqual([boosted.id]);
    expect((await mine({})).sort()).toEqual([plain.id, boosted.id].sort());
    expect((await mine({ boosted: "false" })).sort()).toEqual([plain.id, boosted.id].sort());
  });
});

describe("emergency filter and sorting", () => {
  it("finds shifts within 24 hours and sorts by each option", async () => {
    const [org, worker] = [await createOrg(), await createWorker()];
    const soon = await createShift(org, { startInHours: 20 });
    const later = await createShift(org, { startInHours: 26, rewardBoostCents: 2000 });
    const far = await createShift(org, { startInHours: 72 });
    // `later`: best rate but short, so `far` pays the most in total.
    await prisma.shift.update({
      where: { id: later.id },
      data: { hourlyRate: 90, endAt: new Date(later.startAt.getTime() + 2 * HOUR) },
    });
    await prisma.shift.update({ where: { id: far.id }, data: { hourlyRate: 70 } });
    const ids = [soon.id, later.id, far.id];
    for (const [i, id] of ids.entries()) {
      await prisma.shift.update({ where: { id }, data: { createdAt: new Date(Date.now() + i * 1000) } });
    }
    const mine = async (query: Record<string, string>) =>
      (await searchShifts(worker.caller, searchShiftsQuery.parse({ pageSize: "50", ...query }))).shifts
        .map((s) => s.id)
        .filter((id) => ids.includes(id));

    expect(await mine({ emergency: "true" })).toEqual([soon.id]);
    expect(await mine({})).toEqual([soon.id, later.id, far.id]);
    expect(await mine({ sort: "RATE" })).toEqual([later.id, far.id, soon.id]);
    expect(await mine({ sort: "PAY" })).toEqual([far.id, soon.id, later.id]);
    expect(await mine({ sort: "REWARD" })).toEqual([later.id, soon.id, far.id]);
    expect(await mine({ sort: "NEWEST" })).toEqual([far.id, later.id, soon.id]);
  });

  it("sorts by distance only when there is somewhere to measure from", async () => {
    const [org, worker] = [await createOrg(), await createWorker()];
    const [near, away] = [await createShift(org, { startInHours: 60 }), await createShift(org, { startInHours: 50 })];
    const other = await prisma.pharmacyLocation.create({
      data: {
        organizationId: org.organizationId, name: "Far St", addressLine1: "2 Far St", city: "Ottawa", state: "ON",
        postalCode: "K1A 0B1", country: "CA", latitude: 45.42, longitude: -75.7,
      },
    });
    await prisma.pharmacyLocation.update({ where: { id: org.locationId }, data: { latitude: 43.64, longitude: -79.39 } });
    await prisma.shift.update({ where: { id: away.id }, data: { locationId: other.id } });
    const query = searchShiftsQuery.parse({ pageSize: "50", sort: "NEAREST" });
    await expect(searchShifts(worker.caller, query)).rejects.toMatchObject({ status: 422 });

    const profile = await prisma.workerProfile.update({
      where: { id: worker.workerId },
      data: { latitude: 43.65, longitude: -79.38 },
    });
    const found = await searchShifts({ workerProfile: profile, isSuperAdmin: false }, query);
    expect(found.shifts.map((s) => s.id).filter((id) => id === near.id || id === away.id)).toEqual([near.id, away.id]);
  });
});
