import { afterAll, describe, expect, it } from "vitest";
import { applyToShift, listShiftApplications, updateApplication } from "../../src/modules/applications/applications.service.js";
import { getBooking, updateBooking } from "../../src/modules/bookings/bookings.service.js";
import { getMessages, listConversations, markMessagesRead, sendMessage } from "../../src/modules/messages/messages.service.js";
import { runReminderJobs } from "../../src/modules/notifications/reminders.service.js";
import { createReviewSchema } from "../../src/modules/reviews/reviews.schemas.js";
import { createReview, listReviewsAbout } from "../../src/modules/reviews/reviews.service.js";
import { cleanup, createOrg, createShift, createWorker, prisma } from "./fixtures.js";

/** Messages, ratings and shift reminders (ADR-022) against the LOCAL database. */

afterAll(cleanup);
const HOUR = 3_600_000;

async function booked(startInHours = 48) {
  const org = await createOrg();
  const shift = await createShift(org, { startInHours });
  const w = await createWorker();
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  return { org, w, shiftId: shift.id, bookingId: booking!.id };
}
const completed = async () => {
  const x = await booked();
  await prisma.booking.update({ where: { id: x.bookingId }, data: { status: "COMPLETED", completedAt: new Date() } });
  return x;
};
const notes = (userId: string, type: string) =>
  prisma.notification.findMany({ where: { userId, type }, include: { deliveries: true } });

describe("messages", () => {
  it("only the two sides of the booking can read, send or mark as read", async () => {
    const { bookingId } = await booked();
    const strangers = [(await createWorker()).caller, (await createOrg()).owner];
    for (const c of strangers) {
      await expect(getMessages(c, bookingId)).rejects.toMatchObject({ status: 404 });
      await expect(sendMessage(c, bookingId, { body: "hi" })).rejects.toMatchObject({ status: 404 });
      await expect(markMessagesRead(c, bookingId)).rejects.toMatchObject({ status: 404 });
    }
    expect(await prisma.conversation.count({ where: { bookingId } })).toBe(0);
  });

  it("the pharmacy shares one inbox, and reading clears the unread count", async () => {
    const { org, w, bookingId } = await booked();
    await sendMessage(w.caller, bookingId, { body: "Where do I park?" });
    await sendMessage(org.manager, bookingId, { body: "Behind the store" });
    const seen = await getMessages(org.owner, bookingId);
    expect(seen.messages.map((m) => [m.body, m.mine])).toEqual([["Where do I park?", false], ["Behind the store", true]]);

    expect((await getBooking(org.owner, bookingId)).booking.unreadMessages).toBe(1);
    expect((await getBooking(w.caller, bookingId)).booking.unreadMessages).toBe(1);
    expect((await listConversations(w.caller, { scope: "worker" })).conversations).toMatchObject([
      { bookingId, unread: 1, lastMessage: { body: "Behind the store", mine: false } },
    ]);
    await markMessagesRead(org.owner, bookingId);
    expect((await getBooking(org.manager, bookingId)).booking.unreadMessages).toBe(0);
    expect((await getBooking(w.caller, bookingId)).booking.unreadMessages).toBe(1); // the other side is untouched
    await expect(listConversations(w.caller, { scope: "org" })).rejects.toMatchObject({ status: 403 });
  });

  it("many messages send one notification and email until it is read, and never the text", async () => {
    const { org, w, bookingId } = await booked();
    await Promise.all(["one secret", "two secret", "three secret"].map((body) => sendMessage(w.caller, bookingId, { body })));
    expect((await getMessages(w.caller, bookingId)).messages).toHaveLength(3);
    const first = await notes(org.owner.userId, "MESSAGE_RECEIVED");
    expect(first).toHaveLength(1);
    expect(first[0]!.deliveries).toHaveLength(1);
    expect(`${first[0]!.title} ${first[0]!.body}`).not.toContain("secret");
    await markMessagesRead(org.owner, bookingId);
    await sendMessage(w.caller, bookingId, { body: "four" });
    expect(await notes(org.owner.userId, "MESSAGE_RECEIVED")).toHaveLength(2);
    expect(await notes(org.manager.userId, "MESSAGE_RECEIVED")).toHaveLength(1); // still unread for the manager
  });

  it("a cancelled booking keeps its messages but takes no new ones", async () => {
    const { org, w, bookingId } = await booked();
    await sendMessage(org.owner, bookingId, { body: "See you then" });
    await updateBooking(w.caller, bookingId, { action: "CANCEL" });
    await expect(sendMessage(w.caller, bookingId, { body: "Sorry" })).rejects.toMatchObject({ status: 409 });
    expect(await getMessages(w.caller, bookingId)).toMatchObject({ canSend: false, messages: [{ body: "See you then" }] });
  });
});

describe("ratings", () => {
  it("each side rates once, only after completion, even when two managers rate at once", async () => {
    const open = await booked();
    await expect(createReview(open.w.caller, open.bookingId, { rating: 5 })).rejects.toMatchObject({ status: 409 });

    const { org, w, bookingId } = await completed();
    await expect(createReview((await createWorker()).caller, bookingId, { rating: 1 })).rejects.toMatchObject({ status: 404 });
    const r = await Promise.allSettled([
      createReview(org.owner, bookingId, { rating: 4, comment: "Reliable" }),
      createReview(org.manager, bookingId, { rating: 4, comment: "Reliable" }),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await createReview(w.caller, bookingId, { rating: 3 });
    await expect(createReview(w.caller, bookingId, { rating: 5 })).rejects.toMatchObject({ status: 409 });

    expect((await getBooking(w.caller, bookingId)).booking.review).toEqual({
      canReview: false,
      given: { rating: 3, comment: null },
      received: { rating: 4, comment: "Reliable" },
    });
    expect((await getBooking(org.manager, bookingId)).booking.review).toMatchObject({ canReview: false, given: { rating: 4 }, received: { rating: 3 } });
    expect(await notes(w.profileId, "REVIEW_RECEIVED")).toHaveLength(1);
    expect(await listReviewsAbout({ targetOrganizationId: org.organizationId })).toMatchObject({ average: 3, count: 1 });
  });

  it("a pharmacy sees an applicant's average and count, never the comments", async () => {
    const { org, w, bookingId } = await completed();
    await createReview(org.owner, bookingId, { rating: 5, comment: "Private note" });
    const other = await createOrg();
    const shift = await createShift(other, { startInHours: 100 });
    await applyToShift(w.caller, shift.id, {});
    const { applications } = await listShiftApplications(other.organizationId, shift.id, { page: 1, pageSize: 10 });
    expect(applications[0]!.worker.rating).toEqual({ average: 5, count: 1 });
    expect(JSON.stringify(applications)).not.toContain("Private note");
  });

  it("accepts only whole stars from 1 to 5", () => {
    for (const rating of [0, 6, 4.5, "5"]) expect(createReviewSchema.safeParse({ rating }).success).toBe(false);
    expect(createReviewSchema.safeParse({ rating: 1 }).success).toBe(true);
  });
});

describe("shift reminders and the remaining emails", () => {
  it("reminds once, again after a new time, and never for a late or cancelled booking", async () => {
    const ok = await booked(20);
    const late = await booked(20);
    const gone = await booked(20);
    const early = new Date(Date.now() - 48 * HOUR);
    await prisma.booking.updateMany({ where: { id: { in: [ok.bookingId, gone.bookingId] } }, data: { confirmedAt: early } });
    await updateBooking(gone.w.caller, gone.bookingId, { action: "CANCEL" });
    await Promise.all([runReminderJobs(), runReminderJobs()]);
    await runReminderJobs();
    const sent = await notes(ok.w.profileId, "BOOKING_REMINDER");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.deliveries).toHaveLength(1);
    for (const x of [late, gone]) expect(await notes(x.w.profileId, "BOOKING_REMINDER")).toHaveLength(0);

    await prisma.booking.update({ where: { id: ok.bookingId }, data: { agreedStartAt: new Date(Date.now() + 22 * HOUR) } });
    await runReminderJobs();
    expect(await notes(ok.w.profileId, "BOOKING_REMINDER")).toHaveLength(2);
  });

  it("emails a worker who was not selected", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, {});
    await updateApplication(org.owner, application.id, { action: "REJECT" });
    const [n] = await notes(w.profileId, "APPLICATION_REJECTED");
    expect(n!.deliveries).toMatchObject([{ channel: "EMAIL", path: "/worker/applications" }]);
  });
});
