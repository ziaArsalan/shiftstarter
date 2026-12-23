import { paymentsEnabled } from "../../lib/payments/config.js";
import { prisma } from "../../lib/prisma.js";
import { processCharge } from "./charges.service.js";
import { autoConfirmDueHours } from "./hours.service.js";
import { payoutsToReverse, processPayout, reversePayout } from "./payouts.service.js";

/**
 * Background work inside the API process (Q-Z3). Every step claims its row under
 * a database lock, so several API processes can run this at the same time.
 */
export async function runPaymentJobs(now = new Date()): Promise<void> {
  if (!paymentsEnabled()) return;
  await autoConfirmDueHours(now);
  const due = await prisma.payment.findMany({
    where: { type: { in: ["CHARGE", "PAYOUT"] }, status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now } },
    select: { id: true, type: true },
    orderBy: { nextAttemptAt: "asc" },
    take: 50,
  });
  for (const p of due) await attempt(p.id, p.type === "CHARGE" ? processCharge : processPayout);
  for (const id of await payoutsToReverse()) await attempt(id, reversePayout);
}

async function attempt(id: string, fn: (id: string) => Promise<void>) {
  try {
    await fn(id);
  } catch (err) {
    console.error("[payments] job failed", { paymentId: id, err });
  }
}

const INTERVAL_MS = 60_000;

/** Start the loop. The next run is scheduled only after the previous one ends. */
export function startPaymentJobs(): () => void {
  let timer: NodeJS.Timeout;
  let stopped = false;
  const tick = async () => {
    try {
      await runPaymentJobs();
    } catch (err) {
      console.error("[payments] job run failed", err);
    }
    if (!stopped) timer = setTimeout(tick, INTERVAL_MS);
  };
  timer = setTimeout(tick, INTERVAL_MS);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
