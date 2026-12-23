import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { runTx } from "../../lib/tx.js";
import { chargeBreakdown } from "../payments/payments.rules.js";
import { handlePaymentSettled, reverseBookingRewards } from "../rewards/rewards.service.js";

/**
 * SIMULATED Stripe settlement (plan Q-D4) — NON-PRODUCTION ONLY. The router is
 * never mounted when NODE_ENV = production (routes/index.ts) and also requires
 * SUPER_ADMIN. Real payments go through the signed `POST /webhooks/stripe`
 * (modules/payments), which records the CHARGE the same way.
 */

const SETTLE_CONFLICT = "This booking's payment was just updated. Try again.";

/**
 * Find-or-create the booking's SUCCEEDED, webhook-confirmed CHARGE in one
 * transaction that holds the "Booking" row lock (the same lock
 * `grantShiftRewards` takes). Concurrent or replayed settlements queue on that
 * lock, and the lookup runs after it is granted, so a later caller sees the
 * first caller's committed row and exactly one CHARGE is ever recorded.
 */
async function recordConfirmedCharge(bookingId: string) {
  return runTx(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    if (locked.length === 0) throw AppError.notFound("Booking not found");

    const existing = await tx.payment.findFirst({
      where: { bookingId, type: "CHARGE", status: "SUCCEEDED", webhookConfirmedAt: { not: null } },
      orderBy: { createdAt: "asc" },
    });
    if (existing) return existing;

    const real = await tx.payment.count({ where: { bookingId, type: "CHARGE", status: { in: ["PENDING", "FAILED"] } } });
    if (real > 0) throw AppError.conflict("This booking already has a real Stripe payment in progress");

    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { worker: { select: { profileId: true } }, shift: { select: { organizationId: true } } },
    });
    const owner = await tx.membership.findFirst({
      where: { organizationId: booking.shift.organizationId, role: "OWNER", status: "ACTIVE" },
      select: { profileId: true },
      orderBy: { createdAt: "asc" },
    });
    if (!owner) throw AppError.conflict("This pharmacy has no active owner to bill");
    const b = chargeBreakdown(booking);
    return tx.payment.create({
      data: {
        bookingId,
        payerUserId: owner.profileId,
        payeeUserId: booking.worker.profileId,
        type: "CHARGE",
        status: "SUCCEEDED",
        amountCents: b.totalCents,
        payCents: b.payCents,
        reimbursementCents: b.reimbursementCents,
        boostCents: b.boostCents,
        platformFeeCents: b.platformFeeCents,
        taxCents: b.taxCents,
        stripePaymentIntentId: `pi_simulated_${bookingId}`,
        webhookConfirmedAt: new Date(),
      },
    });
  }, SETTLE_CONFLICT);
}

/** Record a SUCCEEDED, webhook-confirmed CHARGE for the booking (once), then settle. Safe to replay or race. */
export async function simulateSettlement(bookingId: string) {
  const payment = await recordConfirmedCharge(bookingId);
  const result = await handlePaymentSettled(bookingId);
  return { simulated: true, paymentId: payment.id, rewards: result };
}

/** Mark the booking's CHARGE refunded and reverse its reward lines. */
export async function simulateRefund(bookingId: string, reason = "Payment refunded") {
  const exists = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true } });
  if (!exists) throw AppError.notFound("Booking not found");
  const { count } = await prisma.payment.updateMany({
    where: { bookingId, type: "CHARGE", status: "SUCCEEDED", stripeChargeId: null },
    data: { status: "REFUNDED" },
  });
  const result = await reverseBookingRewards(bookingId, reason);
  return { simulated: true, refundedPayments: count, ...result };
}
