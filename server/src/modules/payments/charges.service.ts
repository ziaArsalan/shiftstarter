import type { Payment, Prisma } from "@prisma/client";
import { AppError } from "../../lib/errors.js";
import { paymentsConfig, paymentsEnabled } from "../../lib/payments/config.js";
import type { ChargeRequest, ChargeResult } from "../../lib/payments/types.js";
import { prisma } from "../../lib/prisma.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { createNotifications, NotificationType, orgOwnerIds, toEach } from "../notifications/notifications.service.js";
import { ATTEMPT_LEASE_MS, chargeBreakdown, nextChargeRetry } from "./payments.rules.js";

/**
 * Charging the pharmacy's saved card (ADR-019).
 *
 * One CHARGE row per booking for its whole life; retries reuse it. An attempt is
 * claimed under a row lock, sent to Stripe outside any transaction, then
 * recorded. If the process dies or Stripe times out in between, the outcome is
 * unknown: the next run looks the attempt up at Stripe before sending anything.
 * Only the signed webhook (payments.webhook.ts) marks a charge SUCCEEDED.
 */

const CONFLICT = "This payment was just updated. Refresh and try again.";
export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export async function lockPayment(tx: Tx, id: string): Promise<Payment | null> {
  await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id} FOR UPDATE`;
  return tx.payment.findUnique({ where: { id } });
}

export const paymentContext = {
  booking: {
    select: {
      id: true,
      shiftId: true,
      workerId: true,
      shift: { select: { title: true, organizationId: true, organization: true } },
      worker: { select: { id: true, profileId: true, stripeAccountId: true, payoutsReady: true } },
    },
  },
} satisfies Prisma.PaymentInclude;

/** Queue the booking's charge. Runs in the transaction that confirms the hours. */
export async function createCharge(tx: Tx, bookingId: string, now: Date): Promise<string> {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    include: { worker: { select: { profileId: true } }, shift: { select: { organizationId: true } } },
  });
  const [ownerId] = await orgOwnerIds(tx, booking.shift.organizationId);
  if (!ownerId) throw AppError.conflict("This pharmacy has no active owner to bill");
  const b = chargeBreakdown(booking);
  const row = await tx.payment.create({
    data: {
      bookingId,
      payerUserId: ownerId,
      payeeUserId: booking.worker.profileId,
      type: "CHARGE",
      amountCents: b.totalCents,
      payCents: b.payCents,
      reimbursementCents: b.reimbursementCents,
      boostCents: b.boostCents,
      platformFeeCents: b.platformFeeCents,
      taxCents: b.taxCents,
      nextAttemptAt: now,
    },
  });
  return row.id;
}

/**
 * Attempt a due charge. Safe to call at any time and from several processes:
 * the row lock plus the lease lets exactly one of them through.
 */
export async function processCharge(paymentId: string): Promise<void> {
  const { gateway } = paymentsConfig();
  const now = new Date();

  const claim = await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    if (!p || p.type !== "CHARGE" || !p.nextAttemptAt || p.nextAttemptAt > now) return null;
    if (p.status !== "PENDING" && p.status !== "FAILED") return null;
    const { booking } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: paymentContext });
    const org = booking.shift.organization;

    const unknownSince = p.attemptStartedAt;
    // An attempt in doubt must be repeated with the same card, or Stripe rejects the key.
    const paymentMethodId = unknownSince ? p.attemptPaymentMethodId : org.stripePaymentMethodId;
    if (!org.stripeCustomerId || !paymentMethodId) {
      await failCharge(tx, p, "No card is saved for this pharmacy.", now);
      return null;
    }
    await tx.payment.update({
      where: { id: p.id },
      data: {
        status: "PENDING",
        attemptStartedAt: unknownSince ?? now,
        attemptPaymentMethodId: paymentMethodId,
        nextAttemptAt: new Date(now.getTime() + ATTEMPT_LEASE_MS),
      },
    });
    const request: ChargeRequest = {
      paymentId: p.id,
      bookingId: p.bookingId,
      attempt: p.attemptCount,
      amountCents: p.amountCents,
      currency: p.currency,
      customerId: org.stripeCustomerId,
      paymentMethodId,
      description: `ShiftStarter: ${booking.shift.title}`,
    };
    return { request, unknownSince };
  }, CONFLICT);
  if (!claim) return;

  let result: ChargeResult;
  try {
    const earlier = claim.unknownSince ? await gateway.findCharge(claim.request, claim.unknownSince) : null;
    result = earlier ?? (await gateway.charge(claim.request));
  } catch (err) {
    // Unknown outcome: keep attemptStartedAt so the next run looks it up first.
    console.error("[payments] charge outcome unknown, will check again", { paymentId, err });
    return;
  }

  await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    // The webhook may already have settled this attempt.
    if (!p || p.status !== "PENDING" || p.attemptCount !== claim.request.attempt) return;
    if (result.status === "submitted") {
      await tx.payment.update({
        where: { id: p.id },
        data: {
          stripePaymentIntentId: result.paymentIntentId,
          attemptStartedAt: null,
          nextAttemptAt: null,
          failureReason: null,
        },
      });
    } else {
      await failCharge(tx, p, result.reason, new Date(), result.paymentIntentId);
    }
  }, CONFLICT);
}

/** Record one definite failure: nobody is paid, the owners are told, a retry may be scheduled. */
export async function failCharge(
  tx: Tx,
  p: Payment,
  reason: string,
  now: Date,
  paymentIntentId: string | null = null,
): Promise<void> {
  const failures = p.attemptCount + 1;
  const retryAt = nextChargeRetry(failures, now);
  await tx.payment.update({
    where: { id: p.id },
    data: {
      status: "FAILED",
      attemptCount: failures,
      attemptStartedAt: null,
      attemptPaymentMethodId: null,
      nextAttemptAt: retryAt,
      failureReason: reason.slice(0, 500),
      stripePaymentIntentId: paymentIntentId ?? p.stripePaymentIntentId,
    },
  });
  const { booking } = await tx.payment.findUniqueOrThrow({ where: { id: p.id }, include: paymentContext });
  await createNotifications(
    tx,
    toEach(await orgOwnerIds(tx, booking.shift.organizationId), {
      type: NotificationType.PAYMENT_FAILED,
      title: `Payment of ${money(p.amountCents)} failed: ${booking.shift.title}`,
      body: `${reason} You can't book new workers until it is paid.${retryAt ? " We will try again automatically, or you can retry from Billing." : " Update the card and retry from Billing."}`,
      data: { paymentId: p.id, bookingId: booking.id },
      email: { path: "/org/billing", button: "Open Billing" },
    }),
  );
}

/** The owner pressed "Retry now" on a failed charge. */
export async function retryCharge(organizationId: string, paymentId: string): Promise<void> {
  paymentsConfig();
  const { count } = await prisma.payment.updateMany({
    where: { id: paymentId, type: "CHARGE", status: "FAILED", booking: { shift: { organizationId } } },
    data: { status: "PENDING", nextAttemptAt: new Date() },
  });
  if (count === 0) {
    const exists = await prisma.payment.count({
      where: { id: paymentId, type: "CHARGE", booking: { shift: { organizationId } } },
    });
    throw exists ? AppError.conflict("This payment is not waiting for a retry.") : AppError.notFound("Payment not found");
  }
  await processCharge(paymentId);
}

/**
 * A pharmacy needs a saved card and no failed payment before it can book
 * (Q-B5). Runs inside the assign transaction. Does nothing while payments are off.
 */
export async function assertCanBook(tx: Tx, organizationId: string, actor: "ORG_MEMBER" | "WORKER"): Promise<void> {
  if (!paymentsEnabled()) return;
  const [org, unpaid] = await Promise.all([
    tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { stripePaymentMethodId: true } }),
    tx.payment.count({ where: { type: "CHARGE", status: "FAILED", booking: { shift: { organizationId } } } }),
  ]);
  if (org.stripePaymentMethodId && unpaid === 0) return;
  // A worker accepting a counter offer must not learn about the pharmacy's billing.
  if (actor === "WORKER") {
    throw AppError.conflict("The pharmacy can't confirm bookings right now. Please try again later.");
  }
  throw AppError.conflict(
    unpaid > 0
      ? "A payment for an earlier shift failed. The owner must pay it in Billing before you can book a worker."
      : "Add a payment card before booking a worker. The owner can do this in Billing.",
  );
}
