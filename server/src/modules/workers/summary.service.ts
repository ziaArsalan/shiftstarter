import { prisma } from "../../lib/prisma.js";
import { paymentsEnabled } from "../../lib/payments/config.js";
import { getRating } from "../reviews/reviews.service.js";
import { chargeBreakdown, workerPayStage } from "../payments/payments.rules.js";

/**
 * GET /workers/me/summary: the worker's own totals from completed shifts, by
 * the day each shift was worked. Pay and RxRewards are never added together.
 * Shifts whose pay doesn't go through ShiftStarter count as worked, not as earnings.
 */
export async function getWorkerSummary(workerId: string, profileId: string, from?: Date) {
  const [completed, bookedAhead, rewards, rating] = await Promise.all([
    prisma.booking.findMany({
      where: { workerId, status: "COMPLETED", ...(from ? { agreedStartAt: { gte: from } } : {}) },
      include: { payments: { where: { type: { in: ["CHARGE", "PAYOUT"] } } } },
    }),
    prisma.booking.count({ where: { workerId, status: "CONFIRMED", agreedStartAt: { gt: new Date() } } }),
    prisma.rewardTransaction.aggregate({
      where: {
        account: { workerId },
        type: { in: ["EARN", "BOOST", "SIGNUP_BONUS", "REVERSAL"] },
        ...(from ? { createdAt: { gte: from } } : {}),
      },
      _sum: { amountCents: true },
    }),
    getRating({ targetUserId: profileId }),
  ]);

  const totals = { minutes: 0, rateCents: 0, waitingCents: 0, processingCents: 0, paidCents: 0 };
  for (const b of completed) {
    const { payCents, workerCents } = chargeBreakdown(b);
    totals.minutes += Math.round((b.agreedEndAt.getTime() - b.agreedStartAt.getTime()) / 60_000);
    totals.rateCents += payCents;
    const stage = workerPayStage(b, b.payments);
    if (stage === "WAITING_HOURS" || stage === "IN_REVIEW") totals.waitingCents += workerCents;
    else if (stage === "PROCESSING" || stage === "RECEIVED") totals.processingCents += workerCents;
    else if (stage === "PAID") totals.paidCents += workerCents;
  }
  return {
    paymentsEnabled: paymentsEnabled(),
    completedShifts: completed.length,
    minutes: totals.minutes,
    averageRateCents: totals.minutes > 0 ? Math.round((totals.rateCents * 60) / totals.minutes) : null,
    /** The pharmacy hasn't confirmed the hours yet, or they are being reviewed. */
    waitingCents: totals.waitingCents,
    /** Hours confirmed; the money is on its way. */
    processingCents: totals.processingCents,
    paidCents: totals.paidCents,
    earnedCents: totals.waitingCents + totals.processingCents + totals.paidCents,
    bookedAhead,
    /** All time, whatever period is asked for. */
    rating,
    rewardsEarnedCents: rewards._sum.amountCents ?? 0,
  };
}
