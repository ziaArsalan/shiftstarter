import { afterAll, describe, expect, it } from "vitest";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { updateBooking } from "../../src/modules/bookings/bookings.service.js";
import {
  grantShiftRewards,
  handlePaymentSettled,
  reverseBookingRewards,
} from "../../src/modules/rewards/rewards.service.js";
import {
  adjustAccount,
  getMyRewards,
  processRedemption,
  requestRedemption,
} from "../../src/modules/rewards/rewards.accounts.service.js";
import { getRewardPolicy } from "../../src/modules/rewards/rewards.policy.js";
import { simulateRefund, simulateSettlement } from "../../src/modules/dev/dev.service.js";
import { cleanup, createAdmin, createOrg, createShift, createWorker, HOUR, prisma } from "./fixtures.js";

/**
 * ADR-015 ledger, earn guard, reversal and redemption queue against the LOCAL
 * database (tests/setup/localDb.ts refuses any other host).
 */

afterAll(cleanup);

async function booked(opts: { rewardBoostCents?: number } = {}) {
  const org = await createOrg();
  const shift = await createShift(org, opts);
  const w = await createWorker();
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  return { org, shift, w, bookingId: booking!.id };
}

async function startBookingIn(bookingId: string, ms: number) {
  const startAt = new Date(Date.now() + ms);
  await prisma.booking.update({
    where: { id: bookingId },
    data: { agreedStartAt: startAt, agreedEndAt: new Date(startAt.getTime() + 8 * HOUR) },
  });
}

/** Real lifecycle: check in, then complete (via the bookings service, incl. its reward guard call). */
async function complete(ctx: Awaited<ReturnType<typeof booked>>) {
  await startBookingIn(ctx.bookingId, 30 * 60_000);
  await updateBooking(ctx.w.caller, ctx.bookingId, { action: "CHECK_IN" });
  await startBookingIn(ctx.bookingId, -HOUR);
  await updateBooking(ctx.org.owner, ctx.bookingId, { action: "COMPLETE" });
}

const linesFor = (bookingId: string) =>
  prisma.rewardTransaction.findMany({
    where: { bookingId },
    include: { account: true },
    orderBy: [{ type: "asc" }, { amountCents: "asc" }],
  });

const workerAccount = (workerId: string) => prisma.rewardAccount.findUnique({ where: { workerId } });
const orgAccount = (organizationId: string) => prisma.rewardAccount.findUnique({ where: { organizationId } });

/** Ledger invariant: cached balance == sum of the account's lines. */
async function expectBalanceMatchesLedger(accountId: string) {
  const [acc, sum] = await Promise.all([
    prisma.rewardAccount.findUniqueOrThrow({ where: { id: accountId } }),
    prisma.rewardTransaction.aggregate({ where: { accountId }, _sum: { amountCents: true } }),
  ]);
  expect(acc.balanceCents).toBe(sum._sum.amountCents ?? 0);
  return acc.balanceCents;
}

describe("earn guard (three-part rule)", () => {
  it("platform policy is seeded with the ADR-015 defaults", async () => {
    const p = await getRewardPolicy();
    expect(p).toMatchObject({
      workerEarnCents: 500,
      ownerEarnCents: 1000,
      workerMinRedeemCents: 5000,
      ownerMinRedeemCents: 10000,
    });
  });

  it("a completed-but-unpaid booking earns nothing", async () => {
    const ctx = await booked({ rewardBoostCents: 1500 });
    await complete(ctx); // bookings.service runs the guard after COMPLETE
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: ctx.bookingId } })).status).toBe("COMPLETED");

    expect(await grantShiftRewards(ctx.bookingId)).toEqual({ granted: false, reason: "PAYMENT_NOT_CONFIRMED" });
    expect(await linesFor(ctx.bookingId)).toHaveLength(0);
    expect(await workerAccount(ctx.w.workerId)).toBeNull();
    expect(await orgAccount(ctx.org.organizationId)).toBeNull();

    // A SUCCEEDED charge NOT confirmed by the webhook (e.g. a client redirect) is not enough.
    await prisma.payment.create({
      data: {
        bookingId: ctx.bookingId,
        payerUserId: ctx.org.owner.userId,
        payeeUserId: ctx.w.profileId,
        type: "CHARGE",
        status: "SUCCEEDED",
        amountCents: 50_000,
        webhookConfirmedAt: null,
      },
    });
    expect(await handlePaymentSettled(ctx.bookingId)).toEqual({ granted: false, reason: "PAYMENT_NOT_CONFIRMED" });
    expect(await linesFor(ctx.bookingId)).toHaveLength(0);
  });

  it("completed + webhook-confirmed charge earns worker EARN + BOOST and owner EARN on the ORGANIZATION account", async () => {
    const ctx = await booked({ rewardBoostCents: 1500 });
    await complete(ctx);
    const res = await simulateSettlement(ctx.bookingId);
    expect(res.rewards).toMatchObject({ granted: true });

    const lines = await linesFor(ctx.bookingId);
    // Ordered by type (enum order: EARN before BOOST), then amount.
    expect(lines.map((l) => [l.account.holderType, l.type, l.amountCents])).toEqual([
      ["WORKER", "EARN", 500],
      ["ORGANIZATION", "EARN", 1000],
      ["WORKER", "BOOST", 1500],
    ]);

    const wAcc = (await workerAccount(ctx.w.workerId))!;
    const oAcc = (await orgAccount(ctx.org.organizationId))!;
    expect(wAcc).toMatchObject({ holderType: "WORKER", workerId: ctx.w.workerId, organizationId: null });
    expect(oAcc).toMatchObject({ holderType: "ORGANIZATION", organizationId: ctx.org.organizationId, workerId: null });
    expect(await expectBalanceMatchesLedger(wAcc.id)).toBe(2000);
    expect(await expectBalanceMatchesLedger(oAcc.id)).toBe(1000);

    // The org account is visible to an OWNER, never a MANAGER.
    const ownerView = await getMyRewards(ctx.org.owner, "organization");
    expect(ownerView.account).toMatchObject({ holderType: "ORGANIZATION", balanceCents: 1000 });
    expect(ownerView.history[0].shift).toMatchObject({ bookingId: ctx.bookingId, shiftTitle: ctx.shift.title });
    await expect(getMyRewards(ctx.org.manager, "organization")).rejects.toMatchObject({ status: 403 });

    // Worker history shows both lines tied to the shift (base + boost = total).
    const workerView = await getMyRewards(ctx.w.caller, "worker");
    expect(workerView.history.map((h) => [h.type, h.amountCents, h.shift?.bookingId])).toEqual(
      expect.arrayContaining([
        ["EARN", 500, ctx.bookingId],
        ["BOOST", 1500, ctx.bookingId],
      ]),
    );

    // Notified: worker once, owner once.
    expect(await prisma.notification.count({ where: { userId: ctx.w.profileId, type: "REWARD_EARNED" } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: ctx.org.owner.userId, type: "REWARD_EARNED" } })).toBe(1);
  });

  it("is idempotent under repeated and concurrent settlement", async () => {
    const ctx = await booked({ rewardBoostCents: 700 });
    await complete(ctx);
    await simulateSettlement(ctx.bookingId);
    const replays = await Promise.all(Array.from({ length: 6 }, () => handlePaymentSettled(ctx.bookingId)));
    for (const r of replays) expect(r).toEqual({ granted: false, reason: "ALREADY_GRANTED" });
    await simulateSettlement(ctx.bookingId); // replayed webhook
    await grantShiftRewards(ctx.bookingId);

    expect(await linesFor(ctx.bookingId)).toHaveLength(3);
    expect(await prisma.payment.count({ where: { bookingId: ctx.bookingId, type: "CHARGE" } })).toBe(1);
    expect(await expectBalanceMatchesLedger((await workerAccount(ctx.w.workerId))!.id)).toBe(1200);
    expect(await expectBalanceMatchesLedger((await orgAccount(ctx.org.organizationId))!.id)).toBe(1000);
  });

  it("concurrent first settlements produce exactly one set of lines", async () => {
    const ctx = await booked();
    await complete(ctx);
    // Record the webhook-confirmed charge directly, then race N settlement handlers.
    await prisma.payment.create({
      data: {
        bookingId: ctx.bookingId,
        payerUserId: ctx.org.owner.userId,
        payeeUserId: ctx.w.profileId,
        type: "CHARGE",
        status: "SUCCEEDED",
        amountCents: 48_000,
        webhookConfirmedAt: new Date(),
      },
    });
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => handlePaymentSettled(ctx.bookingId)));
    const granted = results.filter((r) => r.status === "fulfilled" && r.value.granted);
    expect(granted).toHaveLength(1);
    expect(await linesFor(ctx.bookingId)).toHaveLength(2); // no boost on this one
  });

  it("racing simulated settlements record exactly one CHARGE and one set of lines", async () => {
    const ctx = await booked({ rewardBoostCents: 400 });
    await complete(ctx);
    // No charge exists yet: every caller starts from "not found" and, without the booking lock, would create its own.
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => simulateSettlement(ctx.bookingId)));
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    expect(ok).toHaveLength(8);

    const charges = await prisma.payment.findMany({ where: { bookingId: ctx.bookingId, type: "CHARGE" } });
    expect(charges).toHaveLength(1);
    expect(new Set(ok.map((r) => r.paymentId))).toEqual(new Set([charges[0].id]));
    expect(ok.filter((r) => r.rewards.granted)).toHaveLength(1);

    expect(await linesFor(ctx.bookingId)).toHaveLength(3);
    expect(await expectBalanceMatchesLedger((await workerAccount(ctx.w.workerId))!.id)).toBe(900);
    expect(await expectBalanceMatchesLedger((await orgAccount(ctx.org.organizationId))!.id)).toBe(1000);

    // A sequential replay after the race still adds nothing.
    const replay = await simulateSettlement(ctx.bookingId);
    expect(replay).toMatchObject({ paymentId: charges[0].id, rewards: { granted: false, reason: "ALREADY_GRANTED" } });
    expect(await prisma.payment.count({ where: { bookingId: ctx.bookingId, type: "CHARGE" } })).toBe(1);
  });

  it("racing simulated settlements before completion still record one CHARGE and earn nothing", async () => {
    const ctx = await booked();
    const results = await Promise.all(Array.from({ length: 6 }, () => simulateSettlement(ctx.bookingId)));
    for (const r of results) expect(r.rewards).toEqual({ granted: false, reason: "NOT_COMPLETED" });
    expect(await prisma.payment.count({ where: { bookingId: ctx.bookingId, type: "CHARGE" } })).toBe(1);
    expect(await linesFor(ctx.bookingId)).toHaveLength(0);
  });

  it("simulated settlement of an unknown booking is a 404 and writes nothing", async () => {
    await expect(simulateSettlement("no-such-booking")).rejects.toMatchObject({ status: 404 });
    expect(await prisma.payment.count({ where: { bookingId: "no-such-booking" } })).toBe(0);
  });

  it("event order is irrelevant: settlement before completion earns on completion", async () => {
    const ctx = await booked();
    const early = await simulateSettlement(ctx.bookingId);
    expect(early.rewards).toEqual({ granted: false, reason: "NOT_COMPLETED" });
    expect(await linesFor(ctx.bookingId)).toHaveLength(0);

    await complete(ctx); // completion runs the same guard, which now sees the confirmed charge
    expect((await linesFor(ctx.bookingId)).map((l) => l.type).sort()).toEqual(["EARN", "EARN"]);
  });

  it("boost earns only the BOOKING snapshot value, never the Shift's current boost", async () => {
    const ctx = await booked({ rewardBoostCents: 1500 });
    // Shift edited after assignment; snapshot differs.
    await prisma.shift.update({ where: { id: ctx.shift.id }, data: { rewardBoostCents: 9_999 } });
    await prisma.booking.update({ where: { id: ctx.bookingId }, data: { rewardBoostCents: 700 } });
    await complete(ctx);
    await simulateSettlement(ctx.bookingId);
    const boost = (await linesFor(ctx.bookingId)).filter((l) => l.type === "BOOST");
    expect(boost).toHaveLength(1);
    expect(boost[0].amountCents).toBe(700);

    // No boost on the booking -> no BOOST line, even if the shift now has one.
    const plain = await booked({ rewardBoostCents: 0 });
    await prisma.shift.update({ where: { id: plain.shift.id }, data: { rewardBoostCents: 2_500 } });
    await complete(plain);
    await simulateSettlement(plain.bookingId);
    expect((await linesFor(plain.bookingId)).some((l) => l.type === "BOOST")).toBe(false);
  });

  it("cancelled bookings never earn, even with a confirmed charge", async () => {
    const ctx = await booked();
    await updateBooking(ctx.org.owner, ctx.bookingId, { action: "CANCEL" });
    const res = await simulateSettlement(ctx.bookingId);
    expect(res.rewards).toEqual({ granted: false, reason: "NOT_COMPLETED" });
    expect(await linesFor(ctx.bookingId)).toHaveLength(0);
  });
});

describe("reversal", () => {
  it("writes linked REVERSAL lines, keeps history, can go negative after a redemption, and notifies", async () => {
    const admin = await createAdmin();
    const ctx = await booked({ rewardBoostCents: 1000 });
    await complete(ctx);
    await simulateSettlement(ctx.bookingId); // worker 500 + 1000 boost, org 1000

    // Top the worker up to the $50 minimum, redeem everything.
    const wAcc = (await workerAccount(ctx.w.workerId))!;
    await adjustAccount(admin, { accountId: wAcc.id, amountCents: 3500, note: "QA top-up" });
    const { redemption } = await requestRedemption(ctx.w.caller, "worker");
    expect(redemption.amountCents).toBe(5000);
    await processRedemption(admin, redemption.id, { action: "MARK_SENT", sentAt: new Date() });
    expect(await expectBalanceMatchesLedger(wAcc.id)).toBe(0);

    const originals = await linesFor(ctx.bookingId);
    const res = await simulateRefund(ctx.bookingId, "Charge refunded");
    expect(res.reversalIds).toHaveLength(3);

    const reversals = await prisma.rewardTransaction.findMany({
      where: { type: "REVERSAL", reversesTransactionId: { in: originals.map((o) => o.id) } },
    });
    expect(reversals).toHaveLength(3);
    for (const r of reversals) {
      const orig = originals.find((o) => o.id === r.reversesTransactionId)!;
      expect(r.amountCents).toBe(-orig.amountCents);
      expect(r.accountId).toBe(orig.accountId);
      expect(r.reason).toBe("Charge refunded");
    }
    // Originals untouched (append-only).
    const after = await linesFor(ctx.bookingId);
    expect(after.map((l) => [l.id, l.amountCents])).toEqual(originals.map((l) => [l.id, l.amountCents]));

    // Worker already redeemed -> negative balance; org back to 0.
    expect(await expectBalanceMatchesLedger(wAcc.id)).toBe(-1500);
    expect(await expectBalanceMatchesLedger((await orgAccount(ctx.org.organizationId))!.id)).toBe(0);

    // History shows the reversal inline, tied to the shift.
    const view = await getMyRewards(ctx.w.caller, "worker");
    const rev = view.history.filter((h) => h.type === "REVERSAL");
    expect(rev).toHaveLength(2);
    expect(rev[0].shift?.bookingId).toBe(ctx.bookingId);
    expect(view.account.canRequestRedemption).toBe(false);
    await expect(requestRedemption(ctx.w.caller, "worker")).rejects.toMatchObject({ status: 409 });

    // Notified.
    expect(await prisma.notification.count({ where: { userId: ctx.w.profileId, type: "REWARD_REVERSED" } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: ctx.org.owner.userId, type: "REWARD_REVERSED" } })).toBe(1);

    // Replayed refund: nothing new. Re-settlement can't re-earn (charge refunded + lines exist).
    expect((await reverseBookingRewards(ctx.bookingId, "again")).reversalIds).toHaveLength(0);
    expect((await handlePaymentSettled(ctx.bookingId)).granted).toBe(false);
    expect(await expectBalanceMatchesLedger(wAcc.id)).toBe(-1500);
  });
});

describe("redemption queue", () => {
  it("enforces the worker $50 and organization $100 minimums and OWNER-only org redemption", async () => {
    const admin = await createAdmin();
    const org = await createOrg();
    const w = await createWorker();

    // No account yet -> below minimum.
    await expect(requestRedemption(w.caller, "worker")).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("$50.00"),
    });

    const wAcc = await prisma.rewardAccount.create({ data: { holderType: "WORKER", workerId: w.workerId } });
    await adjustAccount(admin, { accountId: wAcc.id, amountCents: 4999, note: "test" });
    await expect(requestRedemption(w.caller, "worker")).rejects.toMatchObject({ status: 409 });
    await adjustAccount(admin, { accountId: wAcc.id, amountCents: 1, note: "test" });
    const ok = await requestRedemption(w.caller, "worker");
    expect(ok.redemption).toMatchObject({ amountCents: 5000, status: "REQUESTED", provider: "TANGO_MANUAL" });

    const oAcc = await prisma.rewardAccount.create({
      data: { holderType: "ORGANIZATION", organizationId: org.organizationId },
    });
    await adjustAccount(admin, { accountId: oAcc.id, amountCents: 9999, note: "test" });
    await expect(requestRedemption(org.owner, "organization")).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("$100.00"),
    });
    await adjustAccount(admin, { accountId: oAcc.id, amountCents: 1, note: "test" });
    await expect(requestRedemption(org.manager, "organization")).rejects.toMatchObject({ status: 403 });
    const orgReq = await requestRedemption(org.owner, "organization");
    expect(orgReq.redemption.amountCents).toBe(10000);
  });

  it("allows one open request per account; SENT posts REDEEM + notifies; CANCELLED releases the hold", async () => {
    const admin = await createAdmin();
    const w = await createWorker();
    const acc = await prisma.rewardAccount.create({ data: { holderType: "WORKER", workerId: w.workerId } });
    await adjustAccount(admin, { accountId: acc.id, amountCents: 8000, note: "test" });

    const first = await requestRedemption(w.caller, "worker");
    expect(first.redemption.amountCents).toBe(8000);
    let view = await getMyRewards(w.caller, "worker");
    expect(view.account).toMatchObject({ balanceCents: 8000, heldCents: 8000, availableCents: 0 });
    expect(view.account.canRequestRedemption).toBe(false);

    // Second request while one is open: refused by the service...
    await expect(requestRedemption(w.caller, "worker")).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("already have a redemption request"),
    });
    // ...and by the DB partial unique index, even concurrently.
    await expect(
      prisma.rewardRedemption.create({
        data: { accountId: acc.id, amountCents: 100, requestedById: w.profileId, status: "REQUESTED" },
      }),
    ).rejects.toThrow();

    // Cancel releases the hold; requester notified.
    await processRedemption(admin, first.redemption.id, { action: "CANCEL", reason: "Wrong email on file" });
    expect(await prisma.notification.count({ where: { userId: w.profileId, type: "REDEMPTION_CANCELLED" } })).toBe(1);
    view = await getMyRewards(w.caller, "worker");
    expect(view.account).toMatchObject({ balanceCents: 8000, heldCents: 0, availableCents: 8000 });
    // Can't process twice.
    await expect(
      processRedemption(admin, first.redemption.id, { action: "MARK_SENT", sentAt: new Date() }),
    ).rejects.toMatchObject({ status: 409 });

    // Concurrent requests -> exactly one succeeds.
    const racing = await Promise.allSettled([1, 2, 3, 4].map(() => requestRedemption(w.caller, "worker")));
    const won = racing.filter((r) => r.status === "fulfilled");
    expect(won).toHaveLength(1);
    const second = (won[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof requestRedemption>>>).value;

    const sentAt = new Date("2026-12-03T00:00:00Z");
    const sent = await processRedemption(admin, second.redemption.id, {
      action: "MARK_SENT",
      sentAt,
      externalRef: "TANGO-RA-123",
    });
    expect(sent.redemption).toMatchObject({ status: "SENT", externalRef: "TANGO-RA-123" });
    expect(new Date(sent.redemption.sentAt!).toISOString()).toBe(sentAt.toISOString());
    const redeem = await prisma.rewardTransaction.findUniqueOrThrow({ where: { redemptionId: second.redemption.id } });
    expect(redeem).toMatchObject({ type: "REDEEM", amountCents: -8000 });
    expect(await expectBalanceMatchesLedger(acc.id)).toBe(0);
    expect(await prisma.notification.count({ where: { userId: w.profileId, type: "REDEMPTION_SENT" } })).toBe(1);
  });
});
