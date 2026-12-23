import { afterAll, describe, expect, it } from "vitest";
import { searchShifts } from "../../src/modules/shifts/search.service.js";
import { searchShiftsQuery } from "../../src/modules/shifts/shifts.schemas.js";
import { cleanup, createOrg, createShift, createWorker } from "./fixtures.js";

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
