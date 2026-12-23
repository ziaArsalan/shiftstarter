import { paymentsConfig } from "../../lib/payments/config.js";
import type { TransferRequest, TransferResult } from "../../lib/payments/types.js";
import { prisma } from "../../lib/prisma.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { createNotification, NotificationType } from "../notifications/notifications.service.js";
import { lockPayment, money, paymentContext } from "./charges.service.js";
import { ATTEMPT_LEASE_MS, TRANSFER_MAX_ATTEMPTS, TRANSFER_RETRY_DELAY_MS } from "./payments.rules.js";

/**
 * Paying the worker (ADR-019): one PAYOUT row per booking, created when the
 * charge is confirmed. Same claim, send, record pattern as charges.
 */

const CONFLICT = "This payout was just updated. Refresh and try again.";

/** Inside the webhook transaction that settles the charge. */
export async function createPayout(tx: Tx, charge: { id: string; bookingId: string }, now: Date): Promise<string> {
  const c = await tx.payment.findUniqueOrThrow({ where: { id: charge.id } });
  const existing = await tx.payment.findFirst({ where: { bookingId: c.bookingId, type: "PAYOUT" }, select: { id: true } });
  if (existing) return existing.id;
  const row = await tx.payment.create({
    data: {
      bookingId: c.bookingId,
      payerUserId: c.payerUserId,
      payeeUserId: c.payeeUserId,
      type: "PAYOUT",
      amountCents: c.payCents + c.reimbursementCents,
      payCents: c.payCents,
      reimbursementCents: c.reimbursementCents,
      currency: c.currency,
      nextAttemptAt: now,
    },
  });
  return row.id;
}

export async function processPayout(paymentId: string): Promise<void> {
  const { gateway } = paymentsConfig();
  const now = new Date();

  const claim = await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    if (!p || p.type !== "PAYOUT" || !p.nextAttemptAt || p.nextAttemptAt > now) return null;
    if (p.status !== "PENDING" && p.status !== "FAILED") return null;

    const inDoubt = p.attemptStartedAt !== null;
    const charge = await tx.payment.findFirst({
      where: { bookingId: p.bookingId, type: "CHARGE", status: { in: ["SUCCEEDED", "REFUNDED"] } },
      orderBy: { createdAt: "desc" },
    });
    const blocked = !charge?.stripeChargeId || charge.status === "REFUNDED" || charge.disputedAt !== null;
    // An attempt in doubt is always looked up, even if the charge has since been refunded.
    if (blocked && !inDoubt) {
      // Refunded: never pay. Disputed: a won dispute schedules it again.
      await tx.payment.update({
        where: { id: p.id },
        data: {
          nextAttemptAt: null,
          ...(charge?.status === "REFUNDED"
            ? { status: "FAILED", failureReason: "The pharmacy's payment was refunded." }
            : { failureReason: "On hold while the pharmacy's payment is disputed." }),
        },
      });
      return null;
    }

    const { booking } = await tx.payment.findUniqueOrThrow({ where: { id: p.id }, include: paymentContext });
    const { worker } = booking;
    if (!inDoubt && (!worker.stripeAccountId || !worker.payoutsReady)) {
      // Held, not failed. Finishing payout setup schedules it again.
      await tx.payment.update({
        where: { id: p.id },
        data: { nextAttemptAt: null, failureReason: "Waiting for payout setup." },
      });
      await createNotification(tx, {
        userId: worker.profileId,
        type: NotificationType.PAYOUT_SETUP_NEEDED,
        title: `Set up payouts to receive ${money(p.amountCents)}`,
        body: `Your pay for ${booking.shift.title} is ready. Add your bank details to receive it.`,
        data: { paymentId: p.id, bookingId: booking.id },
        email: { path: "/worker/payouts", button: "Set up payouts" },
      });
      return null;
    }
    await tx.payment.update({
      where: { id: p.id },
      data: {
        status: "PENDING",
        attemptStartedAt: p.attemptStartedAt ?? now,
        nextAttemptAt: new Date(now.getTime() + ATTEMPT_LEASE_MS),
      },
    });
    const request: TransferRequest = {
      paymentId: p.id,
      bookingId: p.bookingId,
      attempt: p.attemptCount,
      amountCents: p.amountCents,
      currency: p.currency,
      accountId: worker.stripeAccountId ?? "",
      sourceChargeId: charge?.stripeChargeId ?? "",
    };
    return { request, inDoubt, blocked };
  }, CONFLICT);
  if (!claim) return;

  let result: TransferResult;
  try {
    const earlier = claim.inDoubt ? await gateway.findTransfer(claim.request) : null;
    if (earlier) result = { status: "sent", transferId: earlier };
    else if (claim.blocked) result = { status: "failed", reason: "The pharmacy's payment was refunded or disputed." };
    else result = await gateway.transfer(claim.request);
  } catch (err) {
    console.error("[payments] transfer outcome unknown, will check again", { paymentId, err });
    return;
  }

  await runTx(async (tx) => {
    const p = await lockPayment(tx, paymentId);
    if (!p || p.status !== "PENDING" || p.attemptCount !== claim.request.attempt) return;
    const { booking } = await tx.payment.findUniqueOrThrow({ where: { id: p.id }, include: paymentContext });
    if (result.status === "sent") {
      await tx.payment.update({
        where: { id: p.id },
        data: {
          status: "SUCCEEDED",
          stripeTransferId: result.transferId,
          attemptStartedAt: null,
          nextAttemptAt: null,
          failureReason: null,
        },
      });
      await createNotification(tx, {
        userId: booking.worker.profileId,
        type: NotificationType.PAYOUT_SENT,
        title: `Your pay of ${money(p.amountCents)} is on its way`,
        body: `For ${booking.shift.title}. Your bank sets the arrival date, and a first payout can take longer.`,
        data: { paymentId: p.id, bookingId: booking.id },
        email: { path: "/worker/payouts", button: "View pay" },
      });
      return;
    }
    const failures = p.attemptCount + 1;
    console.error("[payments] transfer refused", { paymentId, reason: result.reason });
    await tx.payment.update({
      where: { id: p.id },
      data: {
        status: "FAILED",
        attemptCount: failures,
        attemptStartedAt: null,
        failureReason: result.reason.slice(0, 500),
        // Blocked payouts go through the refund/dispute checks again on the next run.
        nextAttemptAt: claim.blocked
          ? new Date()
          : failures < TRANSFER_MAX_ATTEMPTS
            ? new Date(Date.now() + TRANSFER_RETRY_DELAY_MS)
            : null,
      },
    });
  }, CONFLICT);
}

/** Take back a transfer whose charge was fully refunded or lost to a chargeback. */
export async function reversePayout(paymentId: string): Promise<void> {
  const { gateway } = paymentsConfig();
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentContext });
  if (!p || p.type !== "PAYOUT" || p.status !== "SUCCEEDED" || !p.stripeTransferId) return;
  const reversalId = await gateway.reverseTransfer(p.stripeTransferId);
  await runTx(async (tx) => {
    const { count } = await tx.payment.updateMany({
      where: { id: p.id, status: "SUCCEEDED" },
      data: { status: "REFUNDED", stripeReversalId: reversalId, refundedCents: p.amountCents },
    });
    if (count === 0) return;
    await createNotification(tx, {
      userId: p.booking.worker.profileId,
      type: NotificationType.PAYOUT_REVERSED,
      title: `Your pay of ${money(p.amountCents)} was reversed`,
      body: `The pharmacy's payment for ${p.booking.shift.title} was returned. Contact support if this looks wrong.`,
      data: { paymentId: p.id, bookingId: p.booking.id },
    });
  }, CONFLICT);
}

/** Payouts already sent whose charge has since been returned. */
export async function payoutsToReverse(bookingId?: string): Promise<string[]> {
  const rows = await prisma.payment.findMany({
    where: {
      type: "PAYOUT",
      status: "SUCCEEDED",
      stripeTransferId: { not: null },
      ...(bookingId ? { bookingId } : {}),
      booking: {
        payments: {
          some: { type: "CHARGE", status: "REFUNDED", stripeChargeId: { not: null } },
          none: { type: "CHARGE", status: "SUCCEEDED" },
        },
      },
    },
    select: { id: true },
    take: 50,
  });
  return rows.map((r) => r.id);
}

/** Record whether a worker can be paid; when they can, release everything held for them. */
export async function setPayoutsReady(accountId: string, ready: boolean): Promise<void> {
  const worker = await prisma.workerProfile.findUnique({ where: { stripeAccountId: accountId }, select: { id: true } });
  if (!worker) return;
  await prisma.$transaction([
    prisma.workerProfile.update({ where: { id: worker.id }, data: { payoutsReady: ready } }),
    ...(ready
      ? [
          prisma.payment.updateMany({
            where: {
              type: "PAYOUT",
              status: "PENDING",
              nextAttemptAt: null,
              attemptStartedAt: null,
              booking: { workerId: worker.id },
            },
            data: { nextAttemptAt: new Date() },
          }),
        ]
      : []),
  ]);
}
