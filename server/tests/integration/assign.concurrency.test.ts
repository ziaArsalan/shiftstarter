import { afterAll, describe, expect, it } from "vitest";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { respondToChangeRequest } from "../../src/modules/changeRequests/changeRequests.service.js";
import { AppError } from "../../src/lib/errors.js";
import { cleanup, createOrg, createShift, createWorker, prisma, type WorkerFixture } from "./fixtures.js";

/**
 * ADR-017 CONCURRENCY RULE, against the real local Postgres (no mocks):
 * four applicants each hold an OPEN change request on ONE shift; all four
 * accepts fire in parallel -> exactly one booking, the other three requests
 * VOIDED, every other PENDING application VOIDED, every affected worker notified.
 */

afterAll(cleanup);

async function seedFourRequestsPlusOnePlain() {
  const org = await createOrg();
  const shift = await createShift(org, { rewardBoostCents: 250 });
  const requesters: WorkerFixture[] = [];
  for (let i = 0; i < 4; i += 1) requesters.push(await createWorker());
  const plain = await createWorker();

  // Applies run in parallel too (they serialise on the shift row lock).
  const applied = await Promise.all(
    requesters.map((w, i) => applyToShift(w.caller, shift.id, { changes: { hourlyRate: 61 + i } })),
  );
  const plainApp = await applyToShift(plain.caller, shift.id, {});

  const requestIds = applied.map((a) => a.application.latestChangeRequest!.id);
  const applicationIds = applied.map((a) => a.application.id);
  return { org, shift, requesters, plain, plainApplicationId: plainApp.application.id, requestIds, applicationIds };
}

describe("assignApplicant concurrency (real Postgres)", () => {
  it.each([1, 2, 3])("four parallel accepts -> exactly one booking (round %i)", async () => {
    const s = await seedFourRequestsPlusOnePlain();

    // Precondition: four OPEN requests on the same shift at the same time is normal.
    expect(await prisma.shiftChangeRequest.count({ where: { shiftId: s.shift.id, status: "OPEN" } })).toBe(4);

    const results = await Promise.allSettled(
      s.requestIds.map((id) => respondToChangeRequest(s.org.owner, id, { action: "ACCEPT" })),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(AppError);
      expect((r.reason as AppError).status).toBe(409);
    }

    const winnerIndex = results.findIndex((r) => r.status === "fulfilled");
    const winnerRequestId = s.requestIds[winnerIndex];
    const winnerAppId = s.applicationIds[winnerIndex];
    const winner = s.requesters[winnerIndex];

    // Exactly one booking, with the winner's agreed terms + boost snapshot.
    const bookings = await prisma.booking.findMany({ where: { shiftId: s.shift.id } });
    expect(bookings).toHaveLength(1);
    expect(bookings[0].applicationId).toBe(winnerAppId);
    expect(Number(bookings[0].agreedHourlyRate)).toBe(61 + winnerIndex);
    expect(bookings[0].agreedStartAt.getTime()).toBe(s.shift.startAt.getTime());
    expect(bookings[0].rewardBoostCents).toBe(250);

    const shift = await prisma.shift.findUniqueOrThrow({ where: { id: s.shift.id } });
    expect(shift.status).toBe("FILLED");

    // Requests: winner ACCEPTED, the other three VOIDED.
    const requests = await prisma.shiftChangeRequest.findMany({ where: { shiftId: s.shift.id } });
    expect(requests.find((r) => r.id === winnerRequestId)?.status).toBe("ACCEPTED");
    const others = requests.filter((r) => r.id !== winnerRequestId);
    expect(others).toHaveLength(3);
    expect(others.every((r) => r.status === "VOIDED")).toBe(true);

    // Applications: winner ACCEPTED; the three other requesters + the plain applicant VOIDED.
    const apps = await prisma.application.findMany({ where: { shiftId: s.shift.id } });
    expect(apps.find((a) => a.id === winnerAppId)?.status).toBe("ACCEPTED");
    const otherApps = apps.filter((a) => a.id !== winnerAppId);
    expect(otherApps).toHaveLength(4);
    expect(otherApps.every((a) => a.status === "VOIDED")).toBe(true);

    // Notifications: winner told they're booked; every voided worker told the shift is filled.
    const winnerNotes = await prisma.notification.findMany({
      where: { userId: winner.profileId, type: "SHIFT_ASSIGNED" },
    });
    expect(winnerNotes).toHaveLength(1);
    const losers = [...s.requesters.filter((_, i) => i !== winnerIndex), s.plain];
    for (const w of losers) {
      const n = await prisma.notification.count({ where: { userId: w.profileId, type: "SHIFT_FILLED" } });
      expect(n).toBe(1);
    }

    // Timeline written in the same transaction.
    const events = await prisma.shiftEvent.groupBy({
      by: ["type"],
      where: { shiftId: s.shift.id },
      _count: { _all: true },
    });
    const count = (t: string) => events.find((e) => e.type === t)?._count._all ?? 0;
    expect(count("ASSIGNED")).toBe(1);
    expect(count("CHANGE_ACCEPTED")).toBe(1);
    expect(count("CHANGE_VOIDED")).toBe(3);
    expect(count("APPLICATION_VOIDED")).toBe(4);
  });

  it("parallel accepts racing a plain assign still produce exactly one booking", async () => {
    const s = await seedFourRequestsPlusOnePlain();
    const results = await Promise.allSettled([
      ...s.requestIds.map((id) => respondToChangeRequest(s.org.owner, id, { action: "ACCEPT" })),
      updateApplication(s.org.manager, s.plainApplicationId, { action: "ASSIGN" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.booking.count({ where: { shiftId: s.shift.id } })).toBe(1);
    expect(await prisma.shiftChangeRequest.count({ where: { shiftId: s.shift.id, status: "OPEN" } })).toBe(0);
    expect(await prisma.application.count({ where: { shiftId: s.shift.id, status: "PENDING" } })).toBe(0);
    expect(await prisma.application.count({ where: { shiftId: s.shift.id, status: "ACCEPTED" } })).toBe(1);
  });
});
