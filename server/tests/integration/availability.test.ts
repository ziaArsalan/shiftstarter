import { afterAll, describe, expect, it } from "vitest";
import { createAvailability, listAvailability, setSameDay } from "../../src/modules/availability/availability.service.js";
import { matchingWorkers } from "../../src/modules/shifts/shifts.service.js";
import { cleanup, createOrg, createShift, createWorker, HOUR } from "./fixtures.js";

/** The same-day availability switch, against the LOCAL database. */

afterAll(cleanup);

const at = (hours: number) => new Date(Date.now() + hours * HOUR);
const hoursFromNow = (d: Date) => Math.round((d.getTime() - Date.now()) / HOUR) + 0; // + 0 turns -0 into 0
const list = async (workerId: string) =>
  (await listAvailability(workerId, { includePast: true })).availability.map((w) => [
    hoursFromNow(w.startAt),
    hoursFromNow(w.endAt),
  ]);

describe("same-day availability", () => {
  it("covers the next 24 hours, counts as a match for the pharmacy, and turns off again", async () => {
    const [org, w] = [await createOrg(), await createWorker()];
    const shift = await createShift(org, { startInHours: 5 });
    const isMatch = async () =>
      (await matchingWorkers(org.organizationId, shift.id, 100)).workers.some((x) => x.id === w.workerId);
    expect(await isMatch()).toBe(false);

    const on = await setSameDay(w.workerId, true);
    expect(on.sameDay.available).toBe(true);
    expect(hoursFromNow(on.sameDay.until!)).toBe(24);
    expect(await isMatch()).toBe(true);
    // Two taps never leave two windows.
    await Promise.all([setSameDay(w.workerId, true), setSameDay(w.workerId, true)]);
    expect(await list(w.workerId)).toEqual([[0, 24]]);

    expect((await setSameDay(w.workerId, false)).sameDay).toEqual({ available: false, until: null });
    expect(await list(w.workerId)).toEqual([]);
    expect(await isMatch()).toBe(false);
  });

  it("joins windows it touches and keeps later hours when turned off", async () => {
    const w = await createWorker();
    await createAvailability(w.workerId, { startAt: at(10), endAt: at(40) });
    await createAvailability(w.workerId, { startAt: at(100), endAt: at(110) });
    await setSameDay(w.workerId, true);
    expect(await list(w.workerId)).toEqual([[0, 40], [100, 110]]);
    await setSameDay(w.workerId, false);
    expect(await list(w.workerId)).toEqual([[24, 40], [100, 110]]);
  });
});
