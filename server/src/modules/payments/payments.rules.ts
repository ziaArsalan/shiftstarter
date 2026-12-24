/** Pure payment rules (ADR-019), shared by charging, receipts, screens and tests. */

export interface ChargeTerms {
  agreedStartAt: Date;
  agreedEndAt: Date;
  agreedHourlyRate: { toString(): string };
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
  rewardBoostCents: number;
}

export interface ChargeBreakdown {
  payCents: number;
  reimbursementCents: number;
  boostCents: number;
  /** Employer fee: one hour of the agreed rate. */
  platformFeeCents: number;
  /** Always 0 until the tax question (Q-B1) is answered. */
  taxCents: number;
  /** What the pharmacy pays. */
  totalCents: number;
  /** What the worker receives: pay plus reimbursements. The boost reaches them as rewards. */
  workerCents: number;
}

/** From the BOOKING snapshot, never the Shift (ADR-017). */
export function chargeBreakdown(b: ChargeTerms): ChargeBreakdown {
  const rateCents = Math.round(Number(b.agreedHourlyRate.toString()) * 100);
  const payCents = Math.round(((b.agreedEndAt.getTime() - b.agreedStartAt.getTime()) * rateCents) / 3_600_000);
  const reimbursementCents = b.commuteReimbursementCents + b.accommodationReimbursementCents;
  const boostCents = b.rewardBoostCents;
  const platformFeeCents = rateCents;
  const taxCents = 0;
  return {
    payCents,
    reimbursementCents,
    boostCents,
    platformFeeCents,
    taxCents,
    totalCents: payCents + reimbursementCents + boostCents + platformFeeCents + taxCents,
    workerCents: payCents + reimbursementCents,
  };
}

const HOUR = 3_600_000;

/** Automatic retries after a failed charge: a day later, then three days after that. Then the owner must act. */
export const CHARGE_RETRY_DELAYS_MS = [24 * HOUR, 72 * HOUR];
/** Transfers fail for reasons a person fixes, so they are retried daily for a week. */
export const TRANSFER_MAX_ATTEMPTS = 7;
export const TRANSFER_RETRY_DELAY_MS = 24 * HOUR;
/** How long one attempt may run before another process may look into it. */
export const ATTEMPT_LEASE_MS = 5 * 60_000;

/** When to try a charge again after `failures` failures, or null to stop. */
export function nextChargeRetry(failures: number, now: Date): Date | null {
  const delay = CHARGE_RETRY_DELAYS_MS[failures - 1];
  return delay === undefined ? null : new Date(now.getTime() + delay);
}

export interface HoursState {
  status: string;
  hoursConfirmBy: Date | null;
  hoursConfirmedAt: Date | null;
  hoursQueriedAt: Date | null;
  hoursWaivedAt: Date | null;
}

/** The pharmacy can still confirm or question these hours. A questioned booking can still be confirmed. */
export function hoursOpen(b: HoursState): boolean {
  return b.status === "COMPLETED" && b.hoursConfirmBy !== null && b.hoursConfirmedAt === null && b.hoursWaivedAt === null;
}

export type HoursAction = "CONFIRM_HOURS" | "QUERY_HOURS";

export function allowedHoursActions(isOrg: boolean, b: HoursState): HoursAction[] {
  if (!isOrg || !hoursOpen(b)) return [];
  return b.hoursQueriedAt ? ["CONFIRM_HOURS"] : ["CONFIRM_HOURS", "QUERY_HOURS"];
}

/** Where a completed shift's pay stands, in the worker's terms. Never says why a pharmacy's card failed. */
export type WorkerPayStage =
  | "NOT_TRACKED" // completed while payments were off: not paid through ShiftStarter
  | "WAITING_HOURS"
  | "IN_REVIEW"
  | "PROCESSING" // hours confirmed, pharmacy's payment not in yet
  | "RECEIVED" // pharmacy paid, payout not sent yet
  | "PAID"
  | "NO_PAYMENT" // an admin decided not to charge
  | "REVERSED";

export function workerPayStage(
  b: HoursState,
  payments: ReadonlyArray<{ type: string; status: string }>,
): WorkerPayStage {
  const statusOf = (type: string) => payments.find((p) => p.type === type)?.status;
  const charge = statusOf("CHARGE");
  const payout = statusOf("PAYOUT");
  if (b.hoursConfirmBy === null) return "NOT_TRACKED";
  if (b.hoursWaivedAt) return "NO_PAYMENT";
  if (charge === "REFUNDED" || payout === "REFUNDED") return "REVERSED";
  if (payout === "SUCCEEDED") return "PAID";
  if (!b.hoursConfirmedAt) return b.hoursQueriedAt ? "IN_REVIEW" : "WAITING_HOURS";
  return charge === "SUCCEEDED" ? "RECEIVED" : "PROCESSING";
}

/** Rewards can still arrive for this shift. */
export const PENDING_REWARD_STAGES: readonly WorkerPayStage[] = ["WAITING_HOURS", "IN_REVIEW", "PROCESSING", "RECEIVED"];
