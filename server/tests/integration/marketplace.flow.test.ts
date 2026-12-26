import { afterAll, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  applyToShift,
  listShiftApplications,
  updateApplication,
} from "../../src/modules/applications/applications.service.js";
import {
  counterChangeRequest,
  createApplicationChangeRequest,
  createBookingChangeRequest,
  getChangeRequest,
  respondToChangeRequest,
} from "../../src/modules/changeRequests/changeRequests.service.js";
import { cancelShift } from "../../src/modules/shifts/shifts.service.js";
import { listShiftEvents } from "../../src/modules/shiftEvents/shiftEvents.service.js";
import { listNotifications, markNotificationRead } from "../../src/modules/notifications/notifications.service.js";
import { toBaselineJson, shiftTerms } from "../../src/modules/changeRequests/changeRequests.rules.js";
import {
  BASE_RATE,
  cleanup,
  createOrg,
  createShift,
  createWorker,
  HOUR,
  prisma,
} from "./fixtures.js";

afterAll(cleanup);

const LIST = { page: 1, pageSize: 50 };

describe("change-request validation", () => {
  it("rejects a request with no changed field (and rolls back the application)", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();

    await expect(applyToShift(w.caller, shift.id, { changes: {} })).rejects.toMatchObject({
      status: 422,
      details: [{ path: "changes" }],
    });
    expect(await prisma.application.count({ where: { shiftId: shift.id } })).toBe(0);

    const { application } = await applyToShift(w.caller, shift.id, {});
    await expect(createApplicationChangeRequest(w.caller, application.id, { changes: {} })).rejects.toMatchObject({
      status: 422,
    });
  });

  it("rejects a proposed value equal to the baseline", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    await expect(
      applyToShift(w.caller, shift.id, { changes: { hourlyRate: BASE_RATE } }),
    ).rejects.toMatchObject({ status: 422, details: [{ path: "changes.hourlyRate" }] });

    const { application } = await applyToShift(w.caller, shift.id, {});
    await expect(
      createApplicationChangeRequest(w.caller, application.id, {
        changes: { hourlyRate: 70, assistantOnSite: false }, // assistantOnSite is already false
      }),
    ).rejects.toMatchObject({ status: 422, details: [{ path: "changes.assistantOnSite" }] });
  });

  it("rejects invalid merged terms (end before start)", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    await expect(
      applyToShift(w.caller, shift.id, { changes: { endAt: new Date(shift.startAt.getTime() - HOUR) } }),
    ).rejects.toMatchObject({ status: 422, details: [{ path: "changes.endAt" }] });
  });

  it("allows only one OPEN request per application, but many per shift", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const a = await createWorker();
    const b = await createWorker();

    const first = await applyToShift(a.caller, shift.id, { changes: { hourlyRate: 70 } });
    await expect(
      createApplicationChangeRequest(a.caller, first.application.id, { changes: { hourlyRate: 75 } }),
    ).rejects.toMatchObject({ status: 409 });

    await applyToShift(b.caller, shift.id, { changes: { technicianOnSite: true } });
    expect(await prisma.shiftChangeRequest.count({ where: { shiftId: shift.id, status: "OPEN" } })).toBe(2);
  });

  it("rejects a duplicate application", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    await applyToShift(w.caller, shift.id, {});
    await expect(applyToShift(w.caller, shift.id, {})).rejects.toMatchObject({ status: 409 });
  });

  it("only the worker who owns the application can request changes on it", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const owner = await createWorker();
    const stranger = await createWorker();
    const { application } = await applyToShift(owner.caller, shift.id, {});
    await expect(
      createApplicationChangeRequest(stranger.caller, application.id, { changes: { hourlyRate: 70 } }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("assign guards", () => {
  it("refuses a plain assign while the application has an OPEN request (Review, not Assign)", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const negotiating = await createWorker();
    const plain = await createWorker();
    const n = await applyToShift(negotiating.caller, shift.id, { changes: { hourlyRate: 72 } });
    const p = await applyToShift(plain.caller, shift.id, {});

    const list = await listShiftApplications(org.organizationId, shift.id, LIST);
    const byId = new Map(list.applications.map((a) => [a.id, a]));
    expect(byId.get(n.application.id)).toMatchObject({ hasOpenChangeRequest: true, action: "REVIEW" });
    expect(byId.get(p.application.id)).toMatchObject({ hasOpenChangeRequest: false, action: "ASSIGN" });

    await expect(updateApplication(org.owner, n.application.id, { action: "ASSIGN" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("open change request"),
    });
    expect(await prisma.booking.count({ where: { shiftId: shift.id } })).toBe(0);

    // Plain assign of the other applicant works and voids the negotiating one.
    const res = await updateApplication(org.owner, p.application.id, { action: "ASSIGN" });
    expect(res.booking).toMatchObject({ agreedHourlyRate: BASE_RATE, status: "CONFIRMED" });
    const voided = await prisma.shiftChangeRequest.findFirstOrThrow({ where: { applicationId: n.application.id } });
    expect(voided.status).toBe("VOIDED");
  });

  it("refuses assign and accept on an expired shift (start passed)", async () => {
    const org = await createOrg();
    const shift = await createShift(org, { startInHours: -1 });
    const plain = await createWorker();
    const negotiating = await createWorker();
    // The API refuses to apply to an expired shift, so seed the rows directly.
    await expect(applyToShift(plain.caller, shift.id, {})).rejects.toMatchObject({ status: 409 });
    const plainApp = await prisma.application.create({ data: { shiftId: shift.id, workerId: plain.workerId } });
    const negApp = await prisma.application.create({ data: { shiftId: shift.id, workerId: negotiating.workerId } });
    const request = await prisma.shiftChangeRequest.create({
      data: {
        shiftId: shift.id,
        direction: "WORKER_TO_OWNER",
        proposedBy: "WORKER",
        applicationId: negApp.id,
        workerId: negotiating.workerId,
        raisedById: negotiating.profileId,
        proposedHourlyRate: new Prisma.Decimal(75),
        baselineTerms: toBaselineJson(shiftTerms(shift)) as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + HOUR), // even an unexpired request can't rescue an expired shift
      },
    });

    await expect(updateApplication(org.owner, plainApp.id, { action: "ASSIGN" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("expired"),
    });
    await expect(respondToChangeRequest(org.owner, request.id, { action: "ACCEPT" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("expired"),
    });
    expect(await prisma.booking.count({ where: { shiftId: shift.id } })).toBe(0);
    const list = await listShiftApplications(org.organizationId, shift.id, LIST);
    expect(list.shiftAssignable).toBe(false);
    expect(list.applications.every((a) => a.action === null)).toBe(true);
  });

  it("refuses assign and accept on a cancelled shift", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const plain = await createWorker();
    const negotiating = await createWorker();
    const p = await applyToShift(plain.caller, shift.id, {});
    const n = await applyToShift(negotiating.caller, shift.id, { changes: { hourlyRate: 80 } });

    await cancelShift({ organizationId: org.organizationId, userId: org.owner.userId }, shift.id, {});

    await expect(updateApplication(org.owner, p.application.id, { action: "ASSIGN" })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("cancelled"),
    });
    await expect(
      respondToChangeRequest(org.owner, n.application.latestChangeRequest!.id, { action: "ACCEPT" }),
    ).rejects.toMatchObject({ status: 409, message: expect.stringContaining("cancelled") });
    expect(await prisma.booking.count({ where: { shiftId: shift.id } })).toBe(0);
  });

  it("cross-org members cannot see or assign another org's applications", async () => {
    const org = await createOrg();
    const other = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, {});
    await expect(updateApplication(other.owner, application.id, { action: "ASSIGN" })).rejects.toMatchObject({
      status: 404,
    });
    await expect(listShiftApplications(other.organizationId, shift.id, LIST)).rejects.toMatchObject({ status: 404 });
  });
});

describe("negotiation flows", () => {
  it("counter chain: request -> org counter -> worker accepts -> booked on countered terms", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const rival = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, {
      changes: { hourlyRate: 75, technicianOnSite: true },
      changeNote: "Need a tech",
    });
    await applyToShift(rival.caller, shift.id, {});
    const rootId = applied.application.latestChangeRequest!.id;

    // The raiser can't counter their own request; the org can.
    await expect(counterChangeRequest(w.caller, rootId, { changes: { hourlyRate: 70 } })).rejects.toMatchObject({
      status: 403,
    });
    // A counter identical to the offer is pointless -> accept instead.
    await expect(
      counterChangeRequest(org.manager, rootId, { changes: { hourlyRate: 75, technicianOnSite: true } }),
    ).rejects.toMatchObject({ status: 422 });

    const countered = await counterChangeRequest(org.manager, rootId, {
      changes: { hourlyRate: 68, technicianOnSite: true },
      note: "Can do 68",
    });
    expect(countered.request).toMatchObject({ proposedBy: "ORGANIZATION", status: "OPEN", parentRequestId: rootId });
    expect(countered.chain.map((c) => c.status)).toEqual(["COUNTERED", "OPEN"]);
    expect(countered.request.baseline.hourlyRate).toBe(BASE_RATE);
    expect(countered.request.proposedTerms.hourlyRate).toBe(68);

    // The org can't accept its own counter; the worker sees it and the plain Assign button stays hidden.
    await expect(
      respondToChangeRequest(org.owner, countered.request.id, { action: "ACCEPT" }),
    ).rejects.toMatchObject({ status: 403 });
    const workerNotes = await prisma.notification.count({
      where: { userId: w.profileId, type: "CHANGE_REQUEST_COUNTERED" },
    });
    expect(workerNotes).toBe(1);

    const accepted = await respondToChangeRequest(w.caller, countered.request.id, { action: "ACCEPT" });
    expect(accepted.chain.map((c) => c.status)).toEqual(["COUNTERED", "ACCEPTED"]);

    const booking = await prisma.booking.findUniqueOrThrow({ where: { shiftId: shift.id } });
    expect(Number(booking.agreedHourlyRate)).toBe(68);
    expect(booking.technicianOnSite).toBe(true);
    expect(booking.assistantOnSite).toBe(false);

    // Org is told the worker accepted; the rival is told the shift was filled.
    expect(
      await prisma.notification.count({ where: { userId: org.owner.userId, type: "CHANGE_REQUEST_ACCEPTED" } }),
    ).toBe(1);
    expect(await prisma.notification.count({ where: { userId: rival.profileId, type: "SHIFT_FILLED" } })).toBe(1);

    // get() returns the same chain from either end.
    const fromRoot = await getChangeRequest(org.owner, rootId);
    expect(fromRoot.chain.map((c) => c.id)).toEqual([rootId, countered.request.id]);
  });

  it("stops at 3 counter offers, and asking again doesn't restart the count", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 80 } });
    expect(applied.application.countersLeft).toBe(3);
    const c1 = await counterChangeRequest(org.owner, applied.application.latestChangeRequest!.id, { changes: { hourlyRate: 65 } });
    const c2 = await counterChangeRequest(w.caller, c1.request.id, { changes: { hourlyRate: 78 } });
    const c3 = await counterChangeRequest(org.owner, c2.request.id, { changes: { hourlyRate: 68 } });
    expect(c3.countersLeft).toBe(0);
    await expect(counterChangeRequest(w.caller, c3.request.id, { changes: { hourlyRate: 75 } })).rejects.toMatchObject({ status: 409 });

    await respondToChangeRequest(w.caller, c3.request.id, { action: "DECLINE" });
    await expect(
      createApplicationChangeRequest(w.caller, applied.application.id, { changes: { hourlyRate: 75 } }),
    ).rejects.toMatchObject({ status: 409 });
    // Still in the running at the posted terms.
    expect((await prisma.application.findUniqueOrThrow({ where: { id: applied.application.id } })).status).toBe("PENDING");
  });

  it("worker can counter the org's counter", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 80 } });
    const c1 = await counterChangeRequest(org.owner, applied.application.latestChangeRequest!.id, {
      changes: { hourlyRate: 65 },
    });
    const c2 = await counterChangeRequest(w.caller, c1.request.id, { changes: { hourlyRate: 72 } });
    expect(c2.request.proposedBy).toBe("WORKER");
    expect(c2.chain).toHaveLength(3);
    await respondToChangeRequest(org.owner, c2.request.id, { action: "ACCEPT" });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { shiftId: shift.id } });
    expect(Number(booking.agreedHourlyRate)).toBe(72);
  });

  it("decline leaves the application PENDING at posted terms; plain assign then works", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 90 } });
    const requestId = applied.application.latestChangeRequest!.id;

    // The worker can't decline their own request.
    await expect(respondToChangeRequest(w.caller, requestId, { action: "DECLINE" })).rejects.toMatchObject({
      status: 403,
    });
    const declined = await respondToChangeRequest(org.owner, requestId, { action: "DECLINE", note: "Too high" });
    expect(declined.request.status).toBe("DECLINED");
    expect((await prisma.application.findUniqueOrThrow({ where: { id: applied.application.id } })).status).toBe(
      "PENDING",
    );
    // Declining twice is a conflict.
    await expect(respondToChangeRequest(org.owner, requestId, { action: "DECLINE" })).rejects.toMatchObject({
      status: 409,
    });

    const res = await updateApplication(org.owner, applied.application.id, { action: "ASSIGN" });
    expect(res.booking?.agreedHourlyRate).toBe(BASE_RATE);
  });

  it("withdraw: request withdraw, then application withdraw voids a new open request", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 66 } });
    const firstId = applied.application.latestChangeRequest!.id;

    // Only the raiser can withdraw.
    await expect(respondToChangeRequest(org.owner, firstId, { action: "WITHDRAW" })).rejects.toMatchObject({
      status: 403,
    });
    const withdrawn = await respondToChangeRequest(w.caller, firstId, { action: "WITHDRAW" });
    expect(withdrawn.request.status).toBe("WITHDRAWN");

    // A fresh request is allowed once the first is closed.
    const second = await createApplicationChangeRequest(w.caller, applied.application.id, {
      changes: { commuteReimbursementCents: 2500 },
    });
    expect(second.request.status).toBe("OPEN");

    await updateApplication(w.caller, applied.application.id, { action: "WITHDRAW" });
    expect((await prisma.application.findUniqueOrThrow({ where: { id: applied.application.id } })).status).toBe(
      "WITHDRAWN",
    );
    expect((await prisma.shiftChangeRequest.findUniqueOrThrow({ where: { id: second.request.id } })).status).toBe(
      "VOIDED",
    );

    // Re-applying after a withdrawal reuses the row.
    const again = await applyToShift(w.caller, shift.id, {});
    expect(again.application.id).toBe(applied.application.id);
    expect(again.application.status).toBe("PENDING");
  });

  it("reject: org rejects an applicant, the worker is notified", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 99 } });
    await expect(updateApplication(w.caller, application.id, { action: "REJECT" })).rejects.toMatchObject({
      status: 403,
    });
    await updateApplication(org.manager, application.id, { action: "REJECT" });
    const app = await prisma.application.findUniqueOrThrow({ where: { id: application.id } });
    expect(app.status).toBe("REJECTED");
    expect(await prisma.shiftChangeRequest.count({ where: { applicationId: application.id, status: "OPEN" } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: w.profileId, type: "APPLICATION_REJECTED" } })).toBe(1);
  });
});

describe("owner -> worker change on a confirmed booking", () => {
  async function booked() {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, {});
    const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
    return { org, shift, w, bookingId: booking!.id };
  }

  it("one OPEN per booking; decline leaves the booking unchanged and notifies the org", async () => {
    const { org, w, bookingId } = await booked();
    const r = await createBookingChangeRequest(org.owner, bookingId, { changes: { hourlyRate: 55 } });
    expect(r.request).toMatchObject({ direction: "OWNER_TO_WORKER", proposedBy: "ORGANIZATION", status: "OPEN" });
    await expect(
      createBookingChangeRequest(org.manager, bookingId, { changes: { assistantOnSite: true } }),
    ).rejects.toMatchObject({ status: 409 });
    // Owner->worker requests can't be countered.
    await expect(counterChangeRequest(w.caller, r.request.id, { changes: { hourlyRate: 58 } })).rejects.toMatchObject({
      status: 409,
    });

    await respondToChangeRequest(w.caller, r.request.id, { action: "DECLINE" });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(Number(booking.agreedHourlyRate)).toBe(BASE_RATE);
    expect(
      await prisma.notification.count({ where: { userId: org.owner.userId, type: "CHANGE_REQUEST_DECLINED" } }),
    ).toBe(1);
  });

  it("accept updates the booking snapshot; editing nothing else", async () => {
    const { org, w, bookingId } = await booked();
    const r = await createBookingChangeRequest(org.owner, bookingId, {
      changes: { assistantOnSite: true, accommodationReimbursementCents: 10000 },
    });
    await respondToChangeRequest(w.caller, r.request.id, { action: "ACCEPT" });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(booking.assistantOnSite).toBe(true);
    expect(booking.accommodationReimbursementCents).toBe(10000);
    expect(Number(booking.agreedHourlyRate)).toBe(BASE_RATE);
  });
});

describe("timeline and notifications", () => {
  it("records every step in order and exposes it to the org only", async () => {
    const org = await createOrg();
    const other = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const applied = await applyToShift(w.caller, shift.id, { changes: { hourlyRate: 70 } });
    const c = await counterChangeRequest(org.owner, applied.application.latestChangeRequest!.id, {
      changes: { hourlyRate: 65 },
    });
    await respondToChangeRequest(w.caller, c.request.id, { action: "ACCEPT" });

    const events = await listShiftEvents(org.organizationId, shift.id);
    expect(events.map((e) => e.type)).toEqual([
      "APPLIED",
      "CHANGE_REQUESTED",
      "CHANGE_COUNTERED",
      "CHANGE_ACCEPTED",
      "ASSIGNED",
    ]);
    expect(events[0].actor?.id).toBe(w.profileId);
    expect(events[2]).toMatchObject({ actorKind: "ORG_MEMBER" });
    await expect(listShiftEvents(other.organizationId, shift.id)).rejects.toMatchObject({ status: 404 });
  });

  it("lists own notifications and marks one read", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, {});
    await updateApplication(org.owner, application.id, { action: "ASSIGN" });

    const list = await listNotifications(w.profileId, { unreadOnly: true, page: 1, pageSize: 20 });
    expect(list.unreadCount).toBe(1);
    expect(list.notifications[0]).toMatchObject({ type: "SHIFT_ASSIGNED", readAt: null });

    const read = await markNotificationRead(w.profileId, list.notifications[0].id);
    expect(read.readAt).not.toBeNull();
    expect((await listNotifications(w.profileId, { unreadOnly: true, page: 1, pageSize: 20 })).unreadCount).toBe(0);
    // Someone else's notification is a 404.
    await expect(markNotificationRead(org.owner.userId, read.id)).rejects.toMatchObject({ status: 404 });
  });
});
