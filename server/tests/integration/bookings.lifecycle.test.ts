import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The ADR-015 reward guard is a no-op seam until Phase B1; spy on it to prove
// completion calls it (and only completion).
const grantShiftRewards = vi.hoisted(() => vi.fn(async () => ({ granted: false, reason: "NOT_IMPLEMENTED" })));
vi.mock("../../src/modules/rewards/rewards.service.js", () => ({ grantShiftRewards }));

import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import {
  counterChangeRequest,
  createBookingChangeRequest,
  respondToChangeRequest,
} from "../../src/modules/changeRequests/changeRequests.service.js";
import { getBooking, listBookings, updateBooking } from "../../src/modules/bookings/bookings.service.js";
import { updateBookingSchema } from "../../src/modules/bookings/bookings.schemas.js";
import { updateShift } from "../../src/modules/shifts/shifts.service.js";
import { listShiftEvents } from "../../src/modules/shiftEvents/shiftEvents.service.js";
import type { Caller } from "../../src/lib/caller.js";
import { BASE_RATE, cleanup, createOrg, createShift, createWorker, HOUR, prisma } from "./fixtures.js";

afterAll(cleanup);
beforeEach(() => grantShiftRewards.mockClear());

const LIST = { page: 1, pageSize: 50 };

async function booked(opts: { rewardBoostCents?: number } = {}) {
  const org = await createOrg();
  const shift = await createShift(org, opts);
  const w = await createWorker();
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  return { org, shift, w, bookingId: booking!.id };
}

/** Move the booking's agreed start (tests can't wait for the clock). */
async function startBookingIn(bookingId: string, ms: number) {
  const startAt = new Date(Date.now() + ms);
  await prisma.booking.update({
    where: { id: bookingId },
    data: { agreedStartAt: startAt, agreedEndAt: new Date(startAt.getTime() + 8 * HOUR) },
  });
}

const notes = (userId: string, type: string) => prisma.notification.count({ where: { userId, type } });

describe("check-in location", () => {
  it("is saved and shown to both sides when shared, and optional", async () => {
    const shared = await booked();
    await startBookingIn(shared.bookingId, 30 * 60_000);
    const location = { latitude: 43.65, longitude: -79.38, accuracyM: 18 };
    const done = await updateBooking(shared.w.caller, shared.bookingId, { action: "CHECK_IN", location });
    expect(done.booking.checkInLocation).toEqual(location);
    expect((await getBooking(shared.org.manager, shared.bookingId)).booking.checkInLocation).toEqual(location);
    const stranger = await createOrg();
    await expect(getBooking(stranger.owner, shared.bookingId)).rejects.toMatchObject({ status: 404 });

    const refused = await booked();
    await startBookingIn(refused.bookingId, 30 * 60_000);
    const plain = await updateBooking(refused.w.caller, refused.bookingId, { action: "CHECK_IN" });
    expect(plain.booking).toMatchObject({ status: "CHECKED_IN", checkInLocation: null });
    const note = await prisma.notification.findFirstOrThrow({
      where: { userId: refused.org.owner.userId, type: "BOOKING_CHECKED_IN" },
    });
    expect(note.body).toContain("didn't share");
  });

  it("is refused on any other action, and out of range", () => {
    const location = { latitude: 43.65, longitude: -79.38, accuracyM: 18.4 };
    expect(updateBookingSchema.safeParse({ action: "COMPLETE", location }).success).toBe(false);
    expect(updateBookingSchema.safeParse({ action: "CHECK_IN", location: { ...location, latitude: 91 } }).success).toBe(false);
    expect(updateBookingSchema.parse({ action: "CHECK_IN", location }).location?.accuracyM).toBe(18);
  });
});

describe("booking lifecycle: check-in -> complete", () => {
  it("runs the happy path with events, notifications and the reward seam", async () => {
    const { org, shift, w, bookingId } = await booked({ rewardBoostCents: 1500 });

    // Too early: check-in opens shortly before the start.
    await expect(updateBooking(w.caller, bookingId, { action: "CHECK_IN" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("Check-in opens"),
    });
    // Can't complete a booking nobody checked in to.
    await expect(updateBooking(org.owner, bookingId, { action: "COMPLETE" })).rejects.toMatchObject({
      status: 409,
    });

    await startBookingIn(bookingId, 30 * 60_000);
    const checkedIn = await updateBooking(w.caller, bookingId, { action: "CHECK_IN" });
    expect(checkedIn.booking).toMatchObject({ status: "CHECKED_IN", allowedActions: [] });
    expect(checkedIn.booking.checkedInAt).not.toBeNull();
    // Both org members hear about it.
    expect(await notes(org.owner.userId, "BOOKING_CHECKED_IN")).toBe(1);
    expect(await notes(org.manager.userId, "BOOKING_CHECKED_IN")).toBe(1);

    // Checked in -> can't be cancelled any more; can't complete before the start.
    await expect(updateBooking(org.owner, bookingId, { action: "CANCEL" })).rejects.toMatchObject({ status: 409 });
    await expect(updateBooking(org.manager, bookingId, { action: "COMPLETE" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("not started"),
    });

    await startBookingIn(bookingId, -HOUR);
    const done = await updateBooking(org.manager, bookingId, { action: "COMPLETE" });
    expect(done.booking).toMatchObject({ status: "COMPLETED", rewardBoostCents: 1500 });
    expect(done.booking.totalRewardCents).toBe(done.booking.baseRewardCents + 1500);
    expect((await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } })).status).toBe("COMPLETED");
    expect(await notes(w.profileId, "BOOKING_COMPLETED")).toBe(1);

    // Completion calls the reward guard seam exactly once, with the booking id.
    expect(grantShiftRewards).toHaveBeenCalledTimes(1);
    expect(grantShiftRewards).toHaveBeenCalledWith(bookingId);

    // Terminal: a second completion is a conflict and does not re-run the guard.
    await expect(updateBooking(w.caller, bookingId, { action: "COMPLETE" })).rejects.toMatchObject({ status: 409 });
    expect(grantShiftRewards).toHaveBeenCalledTimes(1);

    const events = await listShiftEvents(org.organizationId, shift.id);
    const tail = events.slice(-2);
    expect(tail.map((e) => e.type)).toEqual(["BOOKING_CHECKED_IN", "BOOKING_COMPLETED"]);
    expect(tail[0]).toMatchObject({ actorKind: "WORKER", bookingId });
    expect(tail[1]).toMatchObject({ actorKind: "ORG_MEMBER", bookingId });
    expect(tail[1].actor?.id).toBe(org.manager.userId);
  });

  it("the worker may complete their own shift too (ADR-015: completed by the pharmacist)", async () => {
    const { org, w, bookingId } = await booked();
    await startBookingIn(bookingId, -HOUR);
    await updateBooking(w.caller, bookingId, { action: "CHECK_IN" });
    const done = await updateBooking(w.caller, bookingId, { action: "COMPLETE" });
    expect(done.booking.status).toBe("COMPLETED");
    expect(await notes(org.owner.userId, "BOOKING_COMPLETED")).toBe(1);
    expect(grantShiftRewards).toHaveBeenCalledWith(bookingId);
  });
});

describe("booking cancel", () => {
  it("worker cancel closes the shift, voids an open owner request and notifies the org", async () => {
    const { org, shift, w, bookingId } = await booked();
    const request = await createBookingChangeRequest(org.owner, bookingId, { changes: { hourlyRate: 55 } });

    const res = await updateBooking(w.caller, bookingId, { action: "CANCEL", note: "Family emergency" });
    expect(res.booking).toMatchObject({ status: "CANCELLED", openChangeRequest: null, canRequestChange: false });
    expect(res.booking.cancelledAt).not.toBeNull();
    expect((await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } })).status).toBe("CANCELLED");
    expect(
      (await prisma.shiftChangeRequest.findUniqueOrThrow({ where: { id: request.request.id } })).status,
    ).toBe("VOIDED");
    expect(await notes(org.owner.userId, "BOOKING_CANCELLED")).toBe(1);
    expect(await notes(org.manager.userId, "BOOKING_CANCELLED")).toBe(1);
    expect(grantShiftRewards).not.toHaveBeenCalled();

    const events = await listShiftEvents(org.organizationId, shift.id);
    const cancelled = events.find((e) => e.type === "BOOKING_CANCELLED");
    expect(cancelled).toMatchObject({ actorKind: "WORKER", data: { by: "WORKER", note: "Family emergency" } });
    expect(events.some((e) => e.type === "CHANGE_VOIDED" && e.changeRequestId === request.request.id)).toBe(true);

    // Cancelled is terminal.
    await expect(updateBooking(org.owner, bookingId, { action: "CANCEL" })).rejects.toMatchObject({ status: 409 });
    await expect(updateBooking(w.caller, bookingId, { action: "CHECK_IN" })).rejects.toMatchObject({ status: 409 });
  });

  it("org cancel notifies the worker; no cancel once the shift has started", async () => {
    const { org, w, bookingId } = await booked();
    await updateBooking(org.manager, bookingId, { action: "CANCEL" });
    expect(await notes(w.profileId, "BOOKING_CANCELLED")).toBe(1);

    const started = await booked();
    await startBookingIn(started.bookingId, -10 * 60_000);
    await expect(updateBooking(started.org.owner, started.bookingId, { action: "CANCEL" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("already started"),
    });
  });
});

describe("booking role checks and scoping", () => {
  it("only the booked worker checks in; strangers and other orgs get 404", async () => {
    const { org, w, bookingId } = await booked();
    const stranger = await createWorker();
    const otherOrg = await createOrg();
    await startBookingIn(bookingId, 10 * 60_000);

    // Org members can't check a worker in (403, role check before state check).
    await expect(updateBooking(org.owner, bookingId, { action: "CHECK_IN" })).rejects.toMatchObject({ status: 403 });
    await expect(updateBooking(org.manager, bookingId, { action: "CHECK_IN" })).rejects.toMatchObject({
      status: 403,
    });

    // Not a party at all: invisible.
    for (const caller of [stranger.caller, otherOrg.owner, otherOrg.manager]) {
      await expect(getBooking(caller, bookingId)).rejects.toMatchObject({ status: 404 });
      await expect(updateBooking(caller, bookingId, { action: "CANCEL" })).rejects.toMatchObject({ status: 404 });
    }
    await expect(createBookingChangeRequest(otherOrg.owner, bookingId, { changes: { hourlyRate: 70 } })).rejects.toMatchObject(
      { status: 404 },
    );

    // The worker sees no contact details of themselves via org fields; the org does.
    const asWorker = await getBooking(w.caller, bookingId);
    expect(asWorker.booking.viewerParties).toEqual(["WORKER"]);
    expect(asWorker.booking.allowedActions).toEqual(["CHECK_IN", "CANCEL"]);
    expect(asWorker.booking.worker).not.toHaveProperty("email");
    const asOrg = await getBooking(org.manager, bookingId);
    expect(asOrg.booking.viewerParties).toEqual(["ORGANIZATION"]);
    expect(asOrg.booking.allowedActions).toEqual(["CANCEL"]);
    expect(asOrg.booking.canRequestChange).toBe(true);
    expect(asOrg.booking.worker).toHaveProperty("email");
  });

  it("GET /bookings is scoped to the caller's side", async () => {
    const a = await booked();
    const b = await booked();

    const workerList = await listBookings(a.w.caller, { ...LIST });
    expect(workerList.scope).toBe("worker");
    expect(workerList.bookings.map((x) => x.id)).toEqual([a.bookingId]);

    const orgList = await listBookings(a.org.owner, { ...LIST });
    expect(orgList.scope).toBe("org");
    expect(orgList.bookings.map((x) => x.id)).toEqual([a.bookingId]);
    expect(orgList.bookings.map((x) => x.id)).not.toContain(b.bookingId);

    // Asking for the wrong side is a 403, not someone else's data.
    await expect(listBookings(a.w.caller, { ...LIST, scope: "org" })).rejects.toMatchObject({ status: 403 });
    await expect(listBookings(a.org.owner, { ...LIST, scope: "worker" })).rejects.toMatchObject({ status: 403 });
    const nobody: Caller = { userId: randomUUID(), workerId: null, organizationId: null, orgRole: null };
    await expect(listBookings(nobody, { ...LIST })).rejects.toMatchObject({ status: 403 });

    // Status filter.
    await updateBooking(a.w.caller, a.bookingId, { action: "CANCEL" });
    expect((await listBookings(a.org.owner, { ...LIST, status: "CONFIRMED" })).bookings).toHaveLength(0);
    expect((await listBookings(a.org.owner, { ...LIST, status: "CANCELLED" })).bookings).toHaveLength(1);
  });
});

describe("booking agreed-terms snapshot", () => {
  it("editing the parent Shift after a booking exists does not change the booking", async () => {
    const org = await createOrg();
    const shift = await createShift(org, { rewardBoostCents: 1000 });
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 75 } });
    const countered = await counterChangeRequest(org.owner, applied.application.latestChangeRequest!.id, {
      changes: { hourlyRate: 70, technicianOnSite: true },
    });
    await respondToChangeRequest(w.caller, countered.request.id, { action: "ACCEPT" });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { shiftId: shift.id } });
    const before = await getBooking(org.owner, booking.id);
    expect(before.booking).toMatchObject({ agreedHourlyRate: 70, technicianOnSite: true, rewardBoostCents: 1000 });

    // 1. The API refuses to edit an assigned shift's terms.
    await expect(
      updateShift({ organizationId: org.organizationId, userId: org.owner.userId }, shift.id, {
        hourlyRate: 99,
        rewardBoostCents: 5000,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // 2. Even a direct write to the Shift row (any future path) leaves the booking alone.
    await prisma.shift.update({
      where: { id: shift.id },
      data: {
        hourlyRate: 99,
        startAt: new Date(shift.startAt.getTime() + 2 * HOUR),
        endAt: new Date(shift.endAt.getTime() + 2 * HOUR),
        assistantOnSite: true,
        technicianOnSite: false,
        commuteReimbursementCents: 4000,
        accommodationReimbursementCents: 9000,
        rewardBoostCents: 5000,
      },
    });
    const after = await getBooking(org.owner, booking.id);
    const snapshotKeys = [
      "agreedHourlyRate",
      "agreedStartAt",
      "agreedEndAt",
      "assistantOnSite",
      "technicianOnSite",
      "commuteReimbursementCents",
      "accommodationReimbursementCents",
      "rewardBoostCents",
      "totalRewardCents",
    ] as const;
    for (const k of snapshotKeys) expect(after.booking[k]).toEqual(before.booking[k]);
    // ...while the listing info reflects the edited shift.
    expect(after.booking.shift.hourlyRate).toBe(99);
  });

  it("owner change: accept updates only the booking; decline leaves it unchanged and notifies the owner", async () => {
    const { org, shift, w, bookingId } = await booked();

    // Decline (ADR-017 non-destructive default).
    const r1 = await createBookingChangeRequest(org.manager, bookingId, { changes: { hourlyRate: 52 } });
    const pending = await getBooking(w.caller, bookingId);
    expect(pending.booking.openChangeRequest?.id).toBe(r1.request.id);
    expect(pending.booking.agreedHourlyRate).toBe(BASE_RATE); // nothing changes until the worker accepts
    await respondToChangeRequest(w.caller, r1.request.id, { action: "DECLINE" });
    const declined = await getBooking(org.owner, bookingId);
    expect(declined.booking).toMatchObject({ status: "CONFIRMED", agreedHourlyRate: BASE_RATE, openChangeRequest: null });
    expect(await notes(org.owner.userId, "CHANGE_REQUEST_DECLINED")).toBe(1);
    expect(await notes(org.manager.userId, "CHANGE_REQUEST_DECLINED")).toBe(1);

    // Accept.
    const newStart = new Date(shift.startAt.getTime() + HOUR);
    const r2 = await createBookingChangeRequest(org.owner, bookingId, {
      changes: { startAt: newStart, commuteReimbursementCents: 3000 },
    });
    await respondToChangeRequest(w.caller, r2.request.id, { action: "ACCEPT" });
    const accepted = await getBooking(w.caller, bookingId);
    expect(accepted.booking).toMatchObject({
      agreedStartAt: newStart.toISOString(),
      commuteReimbursementCents: 3000,
      agreedHourlyRate: BASE_RATE,
    });
    // The Shift (the posting) is untouched by a booking change.
    const shiftNow = await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(shiftNow.startAt.getTime()).toBe(shift.startAt.getTime());
    expect(shiftNow.commuteReimbursementCents).toBe(0);

    const types = (await listShiftEvents(org.organizationId, shift.id)).map((e) => e.type);
    expect(types.filter((t) => t === "CHANGE_REQUESTED")).toHaveLength(2);
    expect(types).toContain("CHANGE_DECLINED");
    expect(types).toContain("CHANGE_ACCEPTED");
  });
});
