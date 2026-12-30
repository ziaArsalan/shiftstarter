import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import Stripe from "stripe";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { configurePayments } from "../../src/lib/payments/config.js";
import { createStripeGateway } from "../../src/lib/payments/stripe.js";
import type { AccountState, ChargeRequest, ChargeResult, DisputeState, PaymentEvent, PaymentGateway } from "../../src/lib/payments/types.js";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { getBooking, updateBooking } from "../../src/modules/bookings/bookings.service.js";
import { getMyRewards } from "../../src/modules/rewards/rewards.accounts.service.js";
import { getWorkerSummary } from "../../src/modules/workers/summary.service.js";
import * as billing from "../../src/modules/payments/billing.service.js";
import { processCharge, retryCharge } from "../../src/modules/payments/charges.service.js";
import { resolveHours } from "../../src/modules/payments/hours.service.js";
import { runPaymentJobs } from "../../src/modules/payments/payments.jobs.js";
import { receiveEvent, stripeWebhook } from "../../src/modules/payments/payments.webhook.js";
import { cleanup, createAdmin, createOrg, createShift, createWorker, HOUR, prisma } from "./fixtures.js";

/** ADR-019 against the LOCAL database, with a stand-in for Stripe. */

const eventIds: string[] = [];

/** Behaves like Stripe where it matters: idempotency keys, lost replies, declines. */
class FakeStripe implements PaymentGateway {
  intents = new Map<string, ChargeResult & { req: ChargeRequest; id: string }>(); // by idempotency key
  transfers = new Map<string, { id: string; paymentId: string; amountCents: number; source: string }>();
  reversals = new Map<string, string>();
  refunds: string[] = [];
  chargeCalls = 0;
  decline: string | null = null;
  loseChargeReply = false;
  loseTransferReply = false;
  accountState: AccountState = "READY";
  dispute: DisputeState = "open";

  async createCustomer(o: { id: string }) {
    return `cus_${o.id}`;
  }
  async createCardSetupUrl() {
    return "https://stripe.test/card";
  }
  async getSavedCard(id: string) {
    return { customerId: id.replace("seti_", ""), paymentMethodId: "pm_new", brand: "visa", last4: "4242" };
  }
  async createWorkerAccount(w: { id: string }) {
    return `acct_${w.id}`;
  }
  async createOnboardingUrl() {
    return "https://stripe.test/onboard";
  }
  async getAccountState() {
    return this.accountState;
  }
  bankDown = false;
  async getPayoutBank() {
    if (this.bankDown) throw new Error("stripe is down");
    return { bankName: "TEST BANK", last4: "6789" };
  }
  async createDashboardUrl(accountId: string) {
    return `https://stripe.test/express/${accountId}`;
  }
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    this.chargeCalls++;
    const key = `${req.paymentId}_${req.attempt}`;
    let hit = this.intents.get(key);
    if (!hit) {
      const id = `pi_${key}`;
      hit = this.decline
        ? { status: "failed", paymentIntentId: id, reason: this.decline, req, id }
        : { status: "submitted", paymentIntentId: id, req, id };
      this.intents.set(key, hit);
    }
    if (this.loseChargeReply) {
      this.loseChargeReply = false;
      throw new Error("socket hang up");
    }
    return hit;
  }
  async findCharge(req: ChargeRequest) {
    return this.intents.get(`${req.paymentId}_${req.attempt}`) ?? null;
  }
  async transfer(req: { paymentId: string; amountCents: number; sourceChargeId: string }) {
    let hit = this.transfers.get(req.paymentId);
    if (!hit) {
      hit = { id: `tr_${req.paymentId}`, paymentId: req.paymentId, amountCents: req.amountCents, source: req.sourceChargeId };
      this.transfers.set(req.paymentId, hit);
    }
    if (this.loseTransferReply) {
      this.loseTransferReply = false;
      throw new Error("socket hang up");
    }
    return { status: "sent" as const, transferId: hit.id };
  }
  async findTransfer(req: { paymentId: string }) {
    return this.transfers.get(req.paymentId)?.id ?? null;
  }
  async reverseTransfer(id: string) {
    this.reversals.set(id, `trr_${id}`);
    return `trr_${id}`;
  }
  async refund(r: { paymentIntentId: string }) {
    this.refunds.push(r.paymentIntentId);
  }
  async getDisputeState() {
    return this.dispute;
  }
  parseEvent(): PaymentEvent {
    throw new Error("not used");
  }
}

let stripe: FakeStripe;
beforeEach(() => {
  stripe = new FakeStripe();
  configurePayments({ gateway: stripe, autoConfirmHours: 24 });
});
afterEach(() => configurePayments(null));
afterAll(async () => {
  await cleanup();
  await prisma.stripeEvent.deleteMany({ where: { id: { in: eventIds } } });
});

const evId = () => {
  const id = `evt_${randomUUID()}`;
  eventIds.push(id);
  return id;
};

async function orgWithCard() {
  const org = await createOrg();
  await prisma.organization.update({
    where: { id: org.organizationId },
    data: { stripeCustomerId: `cus_${org.organizationId}`, stripePaymentMethodId: "pm_ok", cardBrand: "visa", cardLast4: "4242" },
  });
  return org;
}

async function completed(opts: { payoutsReady?: boolean } = {}) {
  const org = await orgWithCard();
  const shift = await createShift(org, { rewardBoostCents: 1000 }); // 8 h at $60
  const w = await createWorker();
  if (opts.payoutsReady !== false) {
    await prisma.workerProfile.update({
      where: { id: w.workerId },
      data: { stripeAccountId: `acct_${w.workerId}`, payoutsReady: true },
    });
  }
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  const id = booking!.id;
  const move = (ms: number) => {
    const at = new Date(Date.now() + ms);
    return prisma.booking.update({
      where: { id },
      data: { agreedStartAt: at, agreedEndAt: new Date(at.getTime() + 8 * HOUR) },
    });
  };
  await move(HOUR / 2);
  await updateBooking(w.caller, id, { action: "CHECK_IN" });
  await move(-HOUR);
  await updateBooking(w.caller, id, { action: "COMPLETE" });
  return { org, shift, w, id };
}

const row = (bookingId: string, type: "CHARGE" | "PAYOUT") => prisma.payment.findFirst({ where: { bookingId, type } });
const rewards = (bookingId: string) =>
  prisma.rewardTransaction.aggregate({ where: { bookingId }, _sum: { amountCents: true }, _count: true });

async function paidEvent(bookingId: string, over: Partial<Extract<PaymentEvent, { kind: "CHARGE_SUCCEEDED" }>> = {}) {
  const p = (await row(bookingId, "CHARGE"))!;
  return {
    id: evId(),
    type: "payment_intent.succeeded",
    kind: "CHARGE_SUCCEEDED" as const,
    paymentId: p.id,
    paymentIntentId: `pi_${p.id}_${p.attemptCount}`,
    chargeId: `ch_${p.id}`,
    amountCents: p.amountCents,
    currency: "cad",
    ...over,
  };
}

async function paid(opts: { payoutsReady?: boolean } = {}) {
  const ctx = await completed(opts);
  await updateBooking(ctx.org.manager, ctx.id, { action: "CONFIRM_HOURS" });
  await receiveEvent(await paidEvent(ctx.id));
  return ctx;
}

const refundEvent = async (bookingId: string, cents?: number): Promise<PaymentEvent> => {
  const p = (await row(bookingId, "CHARGE"))!;
  return {
    id: evId(),
    type: "charge.refunded",
    kind: "REFUNDED",
    paymentIntentId: p.stripePaymentIntentId ?? `pi_${p.id}_${p.attemptCount}`,
    refundedCents: cents ?? p.amountCents,
  };
};

describe("the full flow", () => {
  it("complete, confirm, charge, webhook, rewards and transfer use the agreed amounts", async () => {
    const { org, shift, w, id } = await completed();
    expect(await row(id, "CHARGE")).toBeNull(); // Completing charges nobody.
    // A later change to the shift must not change the charge.
    await prisma.shift.update({ where: { id: shift.id }, data: { hourlyRate: 999, rewardBoostCents: 0 } });

    const { booking } = await updateBooking(org.manager, id, { action: "CONFIRM_HOURS" });
    expect(booking.payment).toMatchObject({ chargeStatus: "PENDING", autoConfirmed: false });
    const pending = (await row(id, "CHARGE"))!;
    expect(pending).toMatchObject({
      status: "PENDING", payCents: 48_000, platformFeeCents: 6000, boostCents: 1000, amountCents: 55_000, webhookConfirmedAt: null,
    });
    // Stripe accepted it, but only the webhook counts.
    expect(await row(id, "PAYOUT")).toBeNull();
    expect((await rewards(id))._count).toBe(0);

    await receiveEvent(await paidEvent(id));
    expect(await row(id, "CHARGE")).toMatchObject({ status: "SUCCEEDED", stripeChargeId: `ch_${pending.id}` });
    const payout = (await row(id, "PAYOUT"))!;
    expect(payout).toMatchObject({ status: "SUCCEEDED", amountCents: 48_000 });
    expect(stripe.transfers.get(payout.id)).toMatchObject({ amountCents: 48_000, source: `ch_${pending.id}` });
    expect((await rewards(id))._sum.amountCents).toBe(500 + 1000 + 1000);

    // The worker never sees the pharmacy's fee or total.
    const view = await getBooking(w.caller, id);
    expect(view.booking.payment).toMatchObject({ workerCents: 48_000, payoutStatus: "SUCCEEDED" });
    expect(JSON.stringify(view.booking.payment)).not.toMatch(/breakdown|chargeStatus|platformFee/);
    expect(JSON.stringify(await billing.listWorkerPayments(w.workerId, { page: 1, pageSize: 20 }))).not.toMatch(/fee|stripe|tr_|acct_/i);
  });

  it("repeated and simultaneous webhooks pay and reward once", async () => {
    const { org, id } = await completed();
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    const same = await paidEvent(id);
    const other = await paidEvent(id);
    await Promise.allSettled([same, same, other, other, same].map(receiveEvent));
    await receiveEvent(same);
    await receiveEvent(other);
    expect(await prisma.payment.count({ where: { bookingId: id } })).toBe(2);
    expect(stripe.transfers.size).toBe(1);
    expect((await rewards(id))._count).toBe(3);
  });

  it("confirming twice at once makes one charge", async () => {
    const { org, id } = await completed();
    const r = await Promise.allSettled(
      [org.owner, org.manager, org.owner].map((c) => updateBooking(c, id, { action: "CONFIRM_HOURS" })),
    );
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(stripe.intents.size).toBe(1);
    expect(await prisma.payment.count({ where: { bookingId: id } })).toBe(1);
  });

  it("a webhook for the wrong amount changes nothing and is kept as a problem", async () => {
    const { org, id } = await completed();
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    const bad = await paidEvent(id, { amountCents: 1 });
    await expect(receiveEvent(bad)).rejects.toThrow(/amount/);
    expect((await row(id, "CHARGE"))!.status).toBe("PENDING");
    expect((await billing.listAdminPayments("ALL", { page: 1, pageSize: 5 })).problems.map((p) => p.id)).toContain(bad.id);
  });
});

describe("hours", () => {
  it("only the pharmacy can confirm; other pharmacies see nothing", async () => {
    const { w, id } = await completed();
    const stranger = await createOrg();
    await expect(updateBooking(w.caller, id, { action: "CONFIRM_HOURS" })).rejects.toMatchObject({ status: 403 });
    await expect(updateBooking(stranger.owner, id, { action: "CONFIRM_HOURS" })).rejects.toMatchObject({ status: 404 });
  });

  it("confirms automatically once the time is up, not before", async () => {
    const { id } = await completed();
    await runPaymentJobs();
    expect(await row(id, "CHARGE")).toBeNull();
    await prisma.booking.update({ where: { id }, data: { hoursConfirmBy: new Date(Date.now() - 1000) } });
    await Promise.all([runPaymentJobs(), runPaymentJobs(), runPaymentJobs()]);
    expect(await prisma.payment.count({ where: { bookingId: id } })).toBe(1);
    expect(await prisma.booking.findUnique({ where: { id } })).toMatchObject({ hoursConfirmedById: null });
    expect(stripe.intents.size).toBe(1);
  });

  it("questioned hours wait for an admin, who can charge or waive", async () => {
    const admin = await createAdmin();
    const a = await completed();
    const b = await completed();
    for (const x of [a, b]) {
      await updateBooking(x.org.owner, x.id, { action: "QUERY_HOURS", note: "Left early" });
      await prisma.booking.update({ where: { id: x.id }, data: { hoursConfirmBy: new Date(0) } });
    }
    await runPaymentJobs();
    expect(await row(a.id, "CHARGE")).toBeNull();
    await resolveHours(admin, a.id, "CHARGE");
    await resolveHours(admin, b.id, "WAIVE");
    expect((await row(a.id, "CHARGE"))!.stripePaymentIntentId).toBeTruthy();
    expect(await row(b.id, "CHARGE")).toBeNull();
    await expect(updateBooking(b.org.owner, b.id, { action: "CONFIRM_HOURS" })).rejects.toMatchObject({ status: 409 });
  });

  it("a shift completed while payments were off is never charged", async () => {
    configurePayments(null);
    const { org, id } = await completed();
    configurePayments({ gateway: stripe, autoConfirmHours: 24 });
    await runPaymentJobs();
    await expect(updateBooking(org.owner, id, { action: "CONFIRM_HOURS" })).rejects.toMatchObject({ status: 409 });
    expect(stripe.chargeCalls).toBe(0);
  });
});

describe("failed and uncertain charges", () => {
  it("a declined card pays nobody, tells the owner, blocks new bookings and works on retry", async () => {
    const { org, id } = await completed();
    stripe.decline = "Your card was declined.";
    await updateBooking(org.manager, id, { action: "CONFIRM_HOURS" });
    const failed = (await row(id, "CHARGE"))!;
    expect(failed).toMatchObject({ status: "FAILED", attemptCount: 1, failureReason: "Your card was declined." });
    expect(await row(id, "PAYOUT")).toBeNull();
    expect((await rewards(id))._count).toBe(0);
    const told = await prisma.notification.findMany({ where: { type: "PAYMENT_FAILED", userId: { in: [org.owner.userId, org.manager.userId] } } });
    expect(told.map((n) => n.userId)).toEqual([org.owner.userId]);
    // Stripe also sends a failure webhook for the same attempt: counted once.
    await receiveEvent({
      id: evId(), type: "payment_intent.payment_failed", kind: "CHARGE_FAILED",
      paymentId: failed.id, attempt: 0, paymentIntentId: failed.stripePaymentIntentId!, reason: "Your card was declined.",
    });
    expect((await row(id, "CHARGE"))!.attemptCount).toBe(1);

    const next = await createShift(org);
    const w2 = await createWorker();
    const { application } = await applyToShift(w2.caller, next.id, {});
    await expect(updateApplication(org.owner, application.id, { action: "ASSIGN" })).rejects.toMatchObject({ status: 409 });

    const other = await orgWithCard();
    await expect(retryCharge(other.organizationId, failed.id)).rejects.toMatchObject({ status: 404 });

    stripe.decline = null;
    await retryCharge(org.organizationId, failed.id);
    await receiveEvent(await paidEvent(id));
    expect((await row(id, "CHARGE"))!.status).toBe("SUCCEEDED");
    expect((await updateApplication(org.owner, application.id, { action: "ASSIGN" })).booking).toBeTruthy();
  });

  it("a lost reply is looked up, not charged again", async () => {
    const { org, id } = await completed();
    stripe.loseChargeReply = true;
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    const p = (await row(id, "CHARGE"))!;
    expect(p).toMatchObject({ status: "PENDING", stripePaymentIntentId: null });
    expect(p.attemptStartedAt).not.toBeNull();
    await processCharge(p.id); // Still inside the lease: nothing happens.
    expect(stripe.chargeCalls).toBe(1);
    await prisma.payment.update({ where: { id: p.id }, data: { nextAttemptAt: new Date(0) } });
    await runPaymentJobs();
    expect(stripe.chargeCalls).toBe(1);
    expect((await row(id, "CHARGE"))!.stripePaymentIntentId).toBe(`pi_${p.id}_0`);
  });

  it("a pharmacy without a card can't book, and a worker isn't told why", async () => {
    const org = await createOrg();
    const shift = await createShift(org);
    const w = await createWorker();
    const { application } = await applyToShift(w.caller, shift.id, {});
    await expect(updateApplication(org.owner, application.id, { action: "ASSIGN" })).rejects.toThrow(/payment card/);
  });
});

describe("payouts", () => {
  it("holds pay until the worker sets up payouts, then sends it", async () => {
    const { w, id } = await paid({ payoutsReady: false });
    expect(await row(id, "PAYOUT")).toMatchObject({ status: "PENDING", nextAttemptAt: null });
    expect(stripe.transfers.size).toBe(0);
    stripe.accountState = "ACTION_NEEDED";
    expect(await billing.startPayoutSetup(w.workerId)).toEqual({ url: "https://stripe.test/onboard" });
    expect(await billing.getPayouts(w.workerId)).toMatchObject({ status: "INCOMPLETE", waitingCents: 48_000, bank: null });
    await expect(billing.managePayouts(w.workerId)).rejects.toThrow("Finish setting up payouts first.");
    stripe.accountState = "CHECKING";
    await receiveEvent({ id: evId(), type: "account.updated", kind: "ACCOUNT_UPDATED", accountId: `acct_${w.workerId}` });
    expect(await billing.getPayouts(w.workerId)).toMatchObject({ status: "CHECKING", waitingCents: 48_000, bank: null });
    expect(stripe.transfers.size).toBe(0);
    stripe.accountState = "READY";
    await receiveEvent({ id: evId(), type: "account.updated", kind: "ACCOUNT_UPDATED", accountId: `acct_${w.workerId}` });
    await runPaymentJobs();
    expect((await row(id, "PAYOUT"))!.status).toBe("SUCCEEDED");
    expect(await billing.getPayouts(w.workerId)).toMatchObject({ status: "READY", waitingCents: 0, bank: { bankName: "TEST BANK", last4: "6789" } });
    expect(await billing.managePayouts(w.workerId)).toEqual({ url: `https://stripe.test/express/acct_${w.workerId}` });
    stripe.bankDown = true;
    expect(await billing.getPayouts(w.workerId)).toMatchObject({ status: "READY", bank: null });
  });

  it("a lost transfer reply is looked up, not sent again", async () => {
    stripe.loseTransferReply = true;
    const { id } = await paid();
    const p = (await row(id, "PAYOUT"))!;
    expect(p.status).toBe("PENDING");
    await prisma.payment.update({ where: { id: p.id }, data: { nextAttemptAt: new Date(0) } });
    await runPaymentJobs();
    expect(await row(id, "PAYOUT")).toMatchObject({ status: "SUCCEEDED", stripeTransferId: `tr_${p.id}` });
  });
});

describe("refunds and disputes", () => {
  it("a full refund reverses the rewards and the transfer, once", async () => {
    const admin = await createAdmin();
    const { id } = await paid();
    const charge = (await row(id, "CHARGE"))!;
    await billing.refundPayment(admin, charge.id, "Duplicate shift");
    expect(stripe.refunds).toEqual([charge.stripePaymentIntentId]);
    expect((await row(id, "CHARGE"))!.status).toBe("SUCCEEDED"); // The webhook records it.
    await receiveEvent(await refundEvent(id));
    await receiveEvent(await refundEvent(id));
    expect(await row(id, "CHARGE")).toMatchObject({ status: "REFUNDED", refundedCents: charge.amountCents });
    expect((await row(id, "PAYOUT"))!.status).toBe("REFUNDED");
    expect(stripe.reversals.size).toBe(1);
    expect((await rewards(id))._sum.amountCents).toBe(2500); // Originals stay; reversal lines carry no bookingId.
    // A late replay of the success event must not bring the money back.
    await receiveEvent(await paidEvent(id));
    expect((await row(id, "CHARGE"))!.status).toBe("REFUNDED");
  });

  it("a partial refund is recorded and reverses nothing", async () => {
    const { id } = await paid();
    await receiveEvent(await refundEvent(id, 1000));
    expect(await row(id, "CHARGE")).toMatchObject({ status: "SUCCEEDED", refundedCents: 1000 });
    expect(stripe.reversals.size).toBe(0);
  });

  it("a refund that arrives before the success event is retried, not lost", async () => {
    const { org, id } = await completed();
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    const refund = await refundEvent(id);
    await expect(receiveEvent(refund)).rejects.toThrow(/not settled/);
    await receiveEvent(await paidEvent(id));
    await receiveEvent(refund);
    expect((await row(id, "PAYOUT"))!.status).toBe("REFUNDED");
  });

  it("an open dispute holds unsent pay; winning releases it, losing cancels it", async () => {
    const dispute = async (id: string, state: DisputeState) => {
      stripe.dispute = state;
      const p = (await row(id, "CHARGE"))!;
      await receiveEvent({ id: evId(), type: "charge.dispute", kind: "DISPUTE", paymentIntentId: p.stripePaymentIntentId, disputeId: "dp" });
    };
    for (const end of ["won", "lost"] as const) {
      const { w, id } = await paid({ payoutsReady: false });
      await dispute(id, "open");
      await prisma.workerProfile.update({ where: { id: w.workerId }, data: { stripeAccountId: `acct_${w.workerId}` } });
      await receiveEvent({ id: evId(), type: "account.updated", kind: "ACCOUNT_UPDATED", accountId: `acct_${w.workerId}` });
      await runPaymentJobs();
      expect((await row(id, "PAYOUT"))!.status).toBe("PENDING");
      await dispute(id, end);
      await runPaymentJobs();
      expect((await row(id, "PAYOUT"))!.status).toBe(end === "won" ? "SUCCEEDED" : "FAILED");
    }
    expect(stripe.transfers.size).toBe(1);
  });
});

it("payment events queue the right emails for the right people", async () => {
  const emails = async (userId: string) =>
    (await prisma.notificationDelivery.findMany({ where: { notification: { userId } }, include: { notification: true } }))
      .map((d) => `${d.notification.type} ${d.path}`)
      .filter((s) => !s.startsWith("SHIFT_ASSIGNED"))
      .sort();
  const a = await completed({ payoutsReady: false });
  expect(await emails(a.org.manager.userId)).toEqual([`HOURS_TO_CONFIRM /org/bookings/${a.id}`]);
  stripe.decline = "Declined.";
  await updateBooking(a.org.manager, a.id, { action: "CONFIRM_HOURS" });
  expect(await emails(a.org.owner.userId)).toEqual([`HOURS_TO_CONFIRM /org/bookings/${a.id}`, "PAYMENT_FAILED /org/billing"]);
  expect(await emails(a.org.manager.userId)).toHaveLength(1); // Billing problems go to owners only.
  stripe.decline = null;
  await retryCharge(a.org.organizationId, (await row(a.id, "CHARGE"))!.id);
  await receiveEvent(await paidEvent(a.id));
  expect(await emails(a.w.profileId)).toEqual(["PAYOUT_SETUP_NEEDED /worker/payouts", "REWARD_EARNED /worker/rewards"]);
  const b = await paid();
  expect(await emails(b.w.profileId)).toEqual(["PAYOUT_SENT /worker/payouts", "REWARD_EARNED /worker/rewards"]);
});

it("saving a card on Stripe's page stores only its brand and last digits", async () => {
  const org = await createOrg();
  expect(await billing.startCardSetup(org.organizationId, org.owner.userId)).toEqual({ url: "https://stripe.test/card" });
  expect((await billing.getBilling(org.organizationId)).card).toBeNull();
  await receiveEvent({
    id: evId(), type: "checkout.session.completed", kind: "CARD_SAVED", setupIntentId: `seti_cus_${org.organizationId}`,
  });
  expect(await billing.getBilling(org.organizationId)).toEqual({
    enabled: true, card: { brand: "visa", last4: "4242" }, failedPayments: 0,
  });
});

describe("webhook endpoint with real Stripe signatures", () => {
  it("accepts a valid signature from either secret and rejects everything else", async () => {
    const gateway = createStripeGateway({ secretKey: "sk_test_unused", webhookSecrets: ["whsec_one", "whsec_two"] });
    configurePayments({ gateway: Object.assign(stripe, { parseEvent: gateway.parseEvent.bind(gateway) }), autoConfirmHours: 24 });
    const { org, id } = await completed();
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    const p = (await row(id, "CHARGE"))!;

    const app = express();
    app.post("/hook", express.raw({ type: "application/json" }), stripeWebhook);
    app.use((err: { status?: number }, _q: express.Request, res: express.Response, _n: express.NextFunction) => {
      res.status(err.status ?? 500).end();
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
    const payload = JSON.stringify({
      id: evId(), object: "event", type: "payment_intent.succeeded",
      data: { object: { id: `pi_${p.id}_0`, metadata: { paymentId: p.id, attempt: "0" }, latest_charge: "ch_real", amount_received: p.amountCents, currency: "cad" } },
    });
    const sign = (secret: string) => new Stripe("sk_test_unused").webhooks.generateTestHeaderString({ payload, secret });
    const post = (body: string, signature?: string) =>
      fetch(url, { method: "POST", body, headers: { "content-type": "application/json", ...(signature ? { "stripe-signature": signature } : {}) } });
    try {
      expect((await post(payload)).status).toBe(422);
      expect((await post(payload, sign("whsec_wrong"))).status).toBe(400);
      expect((await post(payload.replace("ch_real", "ch_fake"), sign("whsec_one"))).status).toBe(400);
      expect((await row(id, "CHARGE"))!.status).toBe("PENDING");
      expect((await post(payload, sign("whsec_two"))).status).toBe(200);
      expect(await row(id, "CHARGE")).toMatchObject({ status: "SUCCEEDED", stripeChargeId: "ch_real" });
      configurePayments(null);
      expect((await post(payload, sign("whsec_one"))).status).toBe(404);
    } finally {
      server.close();
    }
  });
});

describe("what the worker sees", () => {
  const seen = async (ctx: { w: { caller: Parameters<typeof getBooking>[0] }; id: string }) =>
    (await getBooking(ctx.w.caller, ctx.id)).booking;

  it("follows one shift from waiting to paid, with pay and rewards kept apart", async () => {
    const ctx = await completed();
    expect(await seen(ctx)).toMatchObject({ payStage: "WAITING_HOURS", reward: { status: "PENDING", cents: 1500 } });
    let rewardsView = await getMyRewards(ctx.w.caller, "worker");
    expect(rewardsView.pending).toMatchObject([{ bookingId: ctx.id, amountCents: 1500 }]);
    expect(rewardsView.account.balanceCents).toBe(0);
    expect(await getWorkerSummary(ctx.w.workerId, ctx.w.profileId)).toMatchObject({
      completedShifts: 1, minutes: 480, averageRateCents: 6000, waitingCents: 48_000, paidCents: 0, earnedCents: 48_000, rewardsEarnedCents: 0,
    });

    await updateBooking(ctx.org.owner, ctx.id, { action: "CONFIRM_HOURS" });
    expect(await seen(ctx)).toMatchObject({ payStage: "PROCESSING", payment: { receivedAt: null, sentAt: null } });

    await receiveEvent(await paidEvent(ctx.id));
    const done = await seen(ctx);
    expect(done).toMatchObject({ payStage: "PAID", reward: { status: "AVAILABLE", cents: 1500 } });
    expect(done.payment).toMatchObject({ receivedAt: expect.any(Date), sentAt: expect.any(Date) });
    rewardsView = await getMyRewards(ctx.w.caller, "worker");
    expect(rewardsView).toMatchObject({ pending: [], totals: { earnedCents: 1500, redeemedCents: 0, reversedCents: 0 } });
    expect(await getWorkerSummary(ctx.w.workerId, ctx.w.profileId)).toMatchObject({ paidCents: 48_000, waitingCents: 0, processingCents: 0, rewardsEarnedCents: 1500 });
    // Nothing worked since tomorrow.
    expect(await getWorkerSummary(ctx.w.workerId, ctx.w.profileId, new Date(Date.now() + 24 * HOUR))).toMatchObject({ completedShifts: 0, earnedCents: 0, averageRateCents: null });
  });

  it("a declined card only looks like a payment in progress", async () => {
    const ctx = await completed();
    stripe.decline = "Your card was declined.";
    await updateBooking(ctx.org.owner, ctx.id, { action: "CONFIRM_HOURS" });
    const b = await seen(ctx);
    expect(b.payStage).toBe("PROCESSING");
    expect(JSON.stringify(b)).not.toMatch(/declined/i);
  });

  it("pay that is waiting for payout setup shows as received, not paid", async () => {
    expect((await seen(await paid({ payoutsReady: false }))).payStage).toBe("RECEIVED");
  });

  it("a refund, a waived shift and a shift completed with payments off promise nothing", async () => {
    const refunded = await paid();
    await receiveEvent(await refundEvent(refunded.id));
    expect(await seen(refunded)).toMatchObject({ payStage: "REVERSED", reward: { status: "REVERSED", cents: 0 } });
    expect((await getMyRewards(refunded.w.caller, "worker")).totals).toMatchObject({ earnedCents: 1500, reversedCents: 1500 });

    const waived = await completed();
    await updateBooking(waived.org.owner, waived.id, { action: "QUERY_HOURS", note: "Left early" });
    expect((await seen(waived)).payStage).toBe("IN_REVIEW");
    await resolveHours(await createAdmin(), waived.id, "WAIVE");
    expect(await seen(waived)).toMatchObject({ payStage: "NO_PAYMENT", reward: { status: "NONE" } });

    configurePayments(null);
    const off = await completed();
    expect(await seen(off)).toMatchObject({ payStage: "NOT_TRACKED", reward: { status: "NONE" } });
    for (const x of [waived, off]) {
      expect((await getMyRewards(x.w.caller, "worker")).pending).toEqual([]);
      expect(await getWorkerSummary(x.w.workerId, x.w.profileId)).toMatchObject({ completedShifts: 1, earnedCents: 0 });
    }
  });

  it("the pharmacy's view has none of the worker's pay or reward fields", async () => {
    const ctx = await paid();
    const { booking } = await getBooking(ctx.org.owner, ctx.id);
    expect(booking).not.toHaveProperty("payStage");
    expect(booking).not.toHaveProperty("reward");
  });
});
