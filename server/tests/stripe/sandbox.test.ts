import Stripe from "stripe";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { configurePayments } from "../../src/lib/payments/config.js";
import { createStripeGateway } from "../../src/lib/payments/stripe.js";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { updateBooking } from "../../src/modules/bookings/bookings.service.js";
import * as billing from "../../src/modules/payments/billing.service.js";
import { processCharge, retryCharge } from "../../src/modules/payments/charges.service.js";
import { receiveEvent } from "../../src/modules/payments/payments.webhook.js";
import {
  cleanup,
  createAdmin,
  createOrg,
  createShift,
  createWorker,
  HOUR,
  prisma,
  type OrgFixture,
} from "../integration/fixtures.js";

/**
 * The payment flow against the REAL Stripe, in test mode (M4 sign-off).
 * Skipped unless STRIPE_SANDBOX_KEY is set: run `npm run test:stripe`.
 * Uses the local database. Stripe's own events are read back from its API,
 * signed here and passed through the same signature check as the webhook.
 * Not covered: Stripe's hosted card and payout pages, and delivery over the internet.
 */
const key = process.env.STRIPE_SANDBOX_KEY ?? "";
if (key && !/^(sk|rk)_test_/.test(key)) throw new Error("Only a Stripe TEST key (sk_test_...) may be used here.");

const SECRET = "whsec_sandbox_local";
const started = Math.floor(Date.now() / 1000) - 5;
const eventIds: string[] = [];
const accounts: string[] = [];

describe.skipIf(!key)("real Stripe, test mode", () => {
  const api = new Stripe(key || "sk_test_unused", { maxNetworkRetries: 2 });
  const gateway = createStripeGateway({ secretKey: key || "sk_test_unused", webhookSecrets: [SECRET] });
  let workerAccount = "";

  async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, seconds = 45): Promise<T> {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  /** Wait for Stripe's own event about `match`, then deliver it signed, like the webhook would. */
  async function deliver(type: string, match: (o: Record<string, unknown>) => boolean) {
    const event = await until(type, async () => {
      const page = await api.events.list({ type, created: { gte: started }, limit: 100 });
      return page.data.find((e) => match(e.data.object as unknown as Record<string, unknown>));
    });
    const payload = JSON.stringify(event);
    const signature = api.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    eventIds.push(event.id);
    const send = () => receiveEvent(gateway.parseEvent(Buffer.from(payload), signature));
    await send();
    return send;
  }

  /** Stands in for the owner typing a test card on Stripe's page. */
  async function saveCard(org: OrgFixture, testCard: string) {
    const { url } = await billing.startCardSetup(org.organizationId, org.owner.userId);
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const { stripeCustomerId } = await prisma.organization.findUniqueOrThrow({ where: { id: org.organizationId } });
    const pm = await api.paymentMethods.attach(testCard, { customer: stripeCustomerId! });
    await prisma.organization.update({
      where: { id: org.organizationId },
      data: { stripePaymentMethodId: pm.id, cardBrand: pm.card!.brand, cardLast4: pm.card!.last4 },
    });
  }

  async function confirmedShift(testCard: string) {
    const org = await createOrg();
    await saveCard(org, testCard);
    const shift = await createShift(org, { rewardBoostCents: 1000 }); // 8 h at $60
    const w = await createWorker();
    await prisma.workerProfile.update({
      where: { id: w.workerId },
      data: { stripeAccountId: workerAccount, payoutsReady: true },
    });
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
    await updateBooking(org.owner, id, { action: "CONFIRM_HOURS" });
    return { org, w, id };
  }

  const row = (bookingId: string, type: "CHARGE" | "PAYOUT") =>
    prisma.payment.findFirst({ where: { bookingId, type } });
  /** What is left of a booking's rewards. A reversal is its own line, linked to the one it cancels. */
  const rewards = async (bookingId: string) => {
    const lines = await prisma.rewardTransaction.findMany({
      where: { OR: [{ bookingId }, { reverses: { bookingId } }] },
    });
    return lines.reduce((sum, l) => sum + l.amountCents, 0);
  };
  const ours = (paymentId: string) => (o: Record<string, unknown>) =>
    (o.metadata as Record<string, string> | undefined)?.paymentId === paymentId;
  /** One Stripe account can't belong to two workers, so free it for the next test. */
  const releaseAccount = () =>
    prisma.workerProfile.updateMany({ where: { stripeAccountId: workerAccount }, data: { stripeAccountId: null } });

  beforeAll(() => configurePayments({ gateway, autoConfirmHours: 24 }));
  afterAll(async () => {
    configurePayments(null);
    await cleanup();
    await prisma.stripeEvent.deleteMany({ where: { id: { in: eventIds } } });
    // Accounts that received test money may refuse deletion; they are harmless test data.
    for (const id of accounts) {
      await api.v2.core.accounts.close(id, { applied_configurations: ["recipient"] }).catch(() => {});
    }
  }, 60_000);

  it("a new worker gets a Stripe account and a payout setup page", async () => {
    const w = await createWorker();
    const { url } = await billing.startPayoutSetup(w.workerId);
    expect(url).toMatch(/^https:\/\/[a-z]+\.stripe\.com\//);
    const { stripeAccountId } = await prisma.workerProfile.findUniqueOrThrow({ where: { id: w.workerId } });
    accounts.push(stripeAccountId!);
    expect(await gateway.getAccountState(stripeAccountId!)).toBe("ACTION_NEEDED");
  }, 60_000);

  describe("with a worker who can be paid", () => {
    beforeAll(async () => {
      // A worker who has already finished Stripe's page: same transfers, with Stripe's published test details.
      const account = await api.v2.core.accounts.create({
        contact_email: "sandbox-worker@example.com",
        display_name: "Test Worker",
        dashboard: "none",
        identity: {
          country: "CA",
          entity_type: "individual",
          individual: {
            given_name: "Test",
            surname: "Worker",
            relationship: { title: "Pharmacist" },
            email: "sandbox-worker@example.com",
            phone: "0000000000",
            date_of_birth: { day: 1, month: 1, year: 1901 },
            id_numbers: [{ type: "ca_sin", value: "000000000" }],
            address: {
              line1: "address_full_match",
              city: "Toronto",
              state: "ON",
              postal_code: "M5V 1A1",
              country: "CA",
            },
          },
          attestations: {
            terms_of_service: { account: { date: new Date(started * 1000).toISOString(), ip: "127.0.0.1" } },
          },
        },
        defaults: {
          profile: { business_url: "https://accessible.stripe.com", product_description: "Pharmacy relief shifts" },
          responsibilities: { fees_collector: "application", losses_collector: "application" },
        },
        configuration: {
          merchant: { mcc: "8099" }, // Stripe's own page asks a real worker for this.
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
      });
      accounts.push(account.id);
      workerAccount = account.id;
      await api.accounts.createExternalAccount(account.id, {
        external_account: {
          object: "bank_account",
          country: "CA",
          currency: "cad",
          routing_number: "11000-000",
          account_number: "000123456789",
        },
      });
      try {
        await until("the test worker account to be ready", async () => (await gateway.getAccountState(account.id)) === "READY", 75);
      } catch (err) {
        const a = await api.v2.core.accounts.retrieve(account.id, {
          include: ["configuration.recipient", "requirements"],
        });
        const state = {
          reason: err instanceof Error ? err.message : String(err),
          platformCountry: (await api.accounts.retrieveCurrent()).country,
          balance: a.configuration?.recipient?.capabilities?.stripe_balance,
          stillNeeded: a.requirements?.entries?.map((r) => r.description),
        };
        throw new Error(`The test worker account can't be paid yet: ${JSON.stringify(state, null, 2)}`);
      }
    }, 120_000);

    afterEach(releaseAccount);

    it("charges $550, sends the worker $480, gives rewards once, and a refund takes it all back", async () => {
      const { id } = await confirmedShift("pm_card_visa");
      const charge = (await row(id, "CHARGE"))!;
      expect(charge).toMatchObject({ status: "PENDING", amountCents: 55_000 });
      expect(await rewards(id)).toBe(0); // Only Stripe's confirmation counts.

      const again = await deliver("payment_intent.succeeded", ours(charge.id));
      await Promise.all([again(), again()]);
      expect(await row(id, "CHARGE")).toMatchObject({ status: "SUCCEEDED" });
      const payout = (await row(id, "PAYOUT"))!;
      expect(payout, payout.failureReason ?? "").toMatchObject({ status: "SUCCEEDED", amountCents: 48_000 });
      expect(await rewards(id)).toBe(500 + 1000 + 1000);

      // What Stripe itself recorded.
      const intents = await api.paymentIntents.list({ created: { gte: started }, limit: 100 });
      const mine = intents.data.filter((p) => p.metadata.paymentId === charge.id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ amount_received: 55_000, currency: "cad" });
      const transfers = await api.transfers.list({ transfer_group: id });
      expect(transfers.data).toHaveLength(1);
      expect(transfers.data[0]).toMatchObject({ amount: 48_000, currency: "cad", destination: workerAccount });

      await billing.refundPayment(await createAdmin(), charge.id, "Sandbox check");
      await deliver("charge.refunded", (o) => o.payment_intent === mine[0]!.id);
      expect(await row(id, "CHARGE")).toMatchObject({ status: "REFUNDED", refundedCents: 55_000 });
      expect(await row(id, "PAYOUT")).toMatchObject({ status: "REFUNDED" });
      expect((await api.transfers.retrieve(payout.stripeTransferId!)).amount_reversed).toBe(48_000);
      expect(await rewards(id)).toBe(0);
    }, 180_000);

    it("a declined card pays nobody, and works after the card is replaced", async () => {
      const { org, id } = await confirmedShift("pm_card_chargeCustomerFail");
      const failed = (await row(id, "CHARGE"))!;
      expect(failed.status).toBe("FAILED");
      expect(failed.failureReason).toMatch(/declined/i);
      expect(await row(id, "PAYOUT")).toBeNull();
      expect(await rewards(id)).toBe(0);

      await saveCard(org, "pm_card_visa");
      await retryCharge(org.organizationId, failed.id);
      await processCharge(failed.id); // A second run must not charge again.
      await deliver("payment_intent.succeeded", ours(failed.id));
      expect(await row(id, "CHARGE")).toMatchObject({ status: "SUCCEEDED" });
      const payout = (await row(id, "PAYOUT"))!;
      expect(payout, payout.failureReason ?? "").toMatchObject({ status: "SUCCEEDED" });
    }, 180_000);

    it("a card dispute puts the payment on hold", async () => {
      const { id } = await confirmedShift("pm_card_createDispute");
      const charge = (await row(id, "CHARGE"))!;
      await deliver("payment_intent.succeeded", ours(charge.id));
      const { stripePaymentIntentId } = (await row(id, "CHARGE"))!;
      await deliver("charge.dispute.created", (o) => o.payment_intent === stripePaymentIntentId);
      expect((await row(id, "CHARGE"))!.disputedAt).not.toBeNull();
    }, 180_000);
  });
});
