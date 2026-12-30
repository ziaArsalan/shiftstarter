import type { NextFunction, Request, Response } from "express";
import type { Payment } from "@prisma/client";
import { AppError } from "../../lib/errors.js";
import { paymentsConfig, paymentsEnabled } from "../../lib/payments/config.js";
import type { PaymentEvent } from "../../lib/payments/types.js";
import { prisma } from "../../lib/prisma.js";
import { isUniqueViolation } from "../../lib/prismaErrors.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { createNotifications, NotificationType, orgOwnerIds, toEach } from "../notifications/notifications.service.js";
import { handlePaymentSettled, reverseBookingRewards } from "../rewards/rewards.service.js";
import { failCharge, lockPayment, money, paymentContext } from "./charges.service.js";
import { createPayout, payoutsToReverse, processPayout, reversePayout, setPayoutsReady } from "./payouts.service.js";

/**
 * POST /webhooks/stripe (ADR-019). Mounted BEFORE express.json(), because the
 * signature covers the raw body. An error answers 5xx so Stripe sends the event
 * again; every handler can run twice, at once, or out of order.
 */
export async function stripeWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    if (!paymentsEnabled()) throw AppError.notFound("Route not found");
    const signature = req.header("stripe-signature");
    if (!signature || !Buffer.isBuffer(req.body)) throw AppError.validation("Missing Stripe signature");
    let event: PaymentEvent;
    try {
      event = paymentsConfig().gateway.parseEvent(req.body, signature);
    } catch {
      console.warn("[payments] rejected a webhook with a bad signature");
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid Stripe signature" } });
    }
    await receiveEvent(event);
    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}

export async function receiveEvent(event: PaymentEvent): Promise<void> {
  if (event.kind === "IGNORED") return;
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const seen = await prisma.stripeEvent.findUnique({ where: { id: event.id } });
    if (seen?.processedAt) return;
  }
  try {
    await handle(event);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.stripeEvent.update({ where: { id: event.id }, data: { error: message.slice(0, 500) } });
    throw err;
  }
  await prisma.stripeEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), error: null } });
}

async function handle(event: PaymentEvent): Promise<void> {
  switch (event.kind) {
    case "CARD_SAVED":
      return cardSaved(event.setupIntentId);
    case "CHARGE_SUCCEEDED":
      return chargeSucceeded(event);
    case "CHARGE_FAILED":
      return chargeFailed(event);
    case "REFUNDED":
      return refunded(event.paymentIntentId, event.refundedCents);
    case "DISPUTE":
      return disputeChanged(event.paymentIntentId, event.disputeId);
    case "ACCOUNT_UPDATED":
      // Ask Stripe for the current state: events can arrive out of order.
      return setPayoutsReady(event.accountId, (await paymentsConfig().gateway.getAccountState(event.accountId)) === "READY");
    case "IGNORED":
      return;
  }
}

async function cardSaved(setupIntentId: string) {
  const card = await paymentsConfig().gateway.getSavedCard(setupIntentId);
  if (!card.customerId) return;
  await prisma.organization.updateMany({
    where: { stripeCustomerId: card.customerId },
    data: { stripePaymentMethodId: card.paymentMethodId, cardBrand: card.brand, cardLast4: card.last4 },
  });
}

async function chargeSucceeded(e: Extract<PaymentEvent, { kind: "CHARGE_SUCCEEDED" }>) {
  if (!e.paymentId) return; // Not one of ours.
  const paymentId = e.paymentId;
  const now = new Date();
  const settled = await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    if (!p || p.type !== "CHARGE") throw new Error(`Paid intent ${e.paymentIntentId} has no matching payment`);
    if (p.status === "SUCCEEDED" || p.status === "REFUNDED") {
      if (p.stripePaymentIntentId !== e.paymentIntentId) {
        throw new Error(`Payment ${p.id} was charged twice: refund ${e.paymentIntentId} in Stripe`);
      }
      return { bookingId: p.bookingId, payoutId: null };
    }
    if (e.amountCents !== p.amountCents || e.currency !== p.currency) {
      throw new Error(`Payment ${p.id} amount does not match Stripe`);
    }
    await tx.payment.update({
      where: { id: p.id },
      data: {
        status: "SUCCEEDED",
        stripePaymentIntentId: e.paymentIntentId,
        stripeChargeId: e.chargeId,
        webhookConfirmedAt: now,
        attemptStartedAt: null,
        nextAttemptAt: null,
        failureReason: null,
      },
    });
    return { bookingId: p.bookingId, payoutId: await createPayout(tx, p, now) };
  }, "This payment was just updated.");

  // Idempotent, and re-run on every replay in case an earlier run died here.
  await handlePaymentSettled(settled.bookingId);
  if (settled.payoutId) {
    try {
      await processPayout(settled.payoutId);
    } catch (err) {
      console.error("[payments] payout will be retried by the job runner", { paymentId: settled.payoutId, err });
    }
  }
}

async function chargeFailed(e: Extract<PaymentEvent, { kind: "CHARGE_FAILED" }>) {
  if (!e.paymentId) return;
  const paymentId = e.paymentId;
  await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    // Only the attempt still in progress. An older or already recorded one changes nothing.
    if (!p || p.status !== "PENDING" || p.attemptCount !== e.attempt) return;
    await failCharge(tx, p, e.reason, new Date(), e.paymentIntentId);
  }, "This payment was just updated.");
}

/** The settled charge behind a refund or dispute, locked; null when it isn't one of ours. */
async function lockSettledCharge(tx: Tx, paymentIntentId: string): Promise<Payment | null> {
  const found = await tx.payment.findFirst({
    where: { stripePaymentIntentId: paymentIntentId, type: "CHARGE" },
    select: { id: true },
  });
  const p = found ? await lockPayment(tx, found.id) : null;
  if (p && p.status !== "SUCCEEDED" && p.status !== "REFUNDED") {
    // The success event has not arrived yet. Failing makes Stripe send this one again later.
    throw new Error(`Payment ${p.id} is not settled yet`);
  }
  return p;
}

async function refunded(paymentIntentId: string | null, refundedCents: number) {
  if (!paymentIntentId) return;
  const p = await runTx(async (tx) => {
    const row = await lockSettledCharge(tx, paymentIntentId);
    if (!row) return null;
    const total = Math.max(row.refundedCents, refundedCents);
    if (total < row.amountCents) {
      // Partial: shown to admins, reverses nothing by itself.
      await tx.payment.update({ where: { id: row.id }, data: { refundedCents: total } });
      return null;
    }
    await markReturned(tx, row, "refunded");
    return row;
  }, "This payment was just updated.");
  if (p) await undoSettlement(p.bookingId, "Payment refunded");
}

async function disputeChanged(paymentIntentId: string | null, disputeId: string) {
  if (!paymentIntentId) return;
  // Ask Stripe for the current state, so "created" arriving after "closed" is harmless.
  const state = await paymentsConfig().gateway.getDisputeState(disputeId);
  const lost = await runTx(async (tx) => {
    const p = await lockSettledCharge(tx, paymentIntentId);
    if (!p) return null;
    if (state === "lost") {
      await markReturned(tx, p, "returned after a card dispute");
      return p;
    }
    if (state === "open") {
      await tx.payment.update({ where: { id: p.id }, data: { disputedAt: p.disputedAt ?? new Date() } });
      return null;
    }
    await tx.payment.update({ where: { id: p.id }, data: { disputedAt: null } });
    // Release a payout that was on hold.
    await tx.payment.updateMany({
      where: { bookingId: p.bookingId, type: "PAYOUT", status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: null },
      data: { nextAttemptAt: new Date() },
    });
    return null;
  }, "This payment was just updated.");
  if (lost) await undoSettlement(lost.bookingId, "Payment disputed");
}

async function markReturned(tx: Tx, p: Payment, how: string) {
  if (p.status === "REFUNDED") return;
  await tx.payment.update({
    where: { id: p.id },
    data: { status: "REFUNDED", refundedCents: p.amountCents, disputedAt: null },
  });
  // An unsent payout must never go out now.
  await tx.payment.updateMany({
    where: { bookingId: p.bookingId, type: "PAYOUT", status: { in: ["PENDING", "FAILED"] }, attemptStartedAt: null },
    data: { status: "FAILED", nextAttemptAt: null, failureReason: "The pharmacy's payment was returned." },
  });
  const { booking } = await tx.payment.findUniqueOrThrow({ where: { id: p.id }, include: paymentContext });
  await createNotifications(
    tx,
    toEach(await orgOwnerIds(tx, booking.shift.organizationId), {
      type: NotificationType.PAYMENT_REFUNDED,
      title: `${money(p.amountCents)} was ${how}`,
      body: `For ${booking.shift.title}.`,
      data: { paymentId: p.id, bookingId: booking.id },
    }),
  );
}

async function undoSettlement(bookingId: string, reason: string) {
  await reverseBookingRewards(bookingId, reason);
  for (const id of await payoutsToReverse(bookingId)) await reversePayout(id);
}
