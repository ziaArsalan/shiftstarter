import type { RewardHolderType } from "@prisma/client";
import type { EffectivePolicy } from "./rewards.policy.js";

/**
 * Pure reward rules (ADR-015) — no I/O, unit-tested.
 */

/** Ledger lines one qualifying booking produces, before idempotency filtering. */
export interface PlannedLine {
  holder: RewardHolderType;
  type: "EARN" | "BOOST";
  amountCents: number;
}

/**
 * Worker EARN (policy), worker BOOST (the BOOKING's snapshot, only when > 0) and
 * the owner EARN credited to the ORGANIZATION account. Never reads the Shift.
 */
export function plannedShiftRewardLines(
  policy: Pick<EffectivePolicy, "workerEarnCents" | "ownerEarnCents">,
  booking: { rewardBoostCents: number },
): PlannedLine[] {
  const lines: PlannedLine[] = [];
  if (policy.workerEarnCents > 0) lines.push({ holder: "WORKER", type: "EARN", amountCents: policy.workerEarnCents });
  if (booking.rewardBoostCents > 0) {
    lines.push({ holder: "WORKER", type: "BOOST", amountCents: booking.rewardBoostCents });
  }
  if (policy.ownerEarnCents > 0) {
    lines.push({ holder: "ORGANIZATION", type: "EARN", amountCents: policy.ownerEarnCents });
  }
  return lines;
}

export function minRedeemCents(policy: EffectivePolicy, holder: RewardHolderType): number {
  return holder === "WORKER" ? policy.workerMinRedeemCents : policy.ownerMinRedeemCents;
}

/** Available = balance - the amount held by the open request (never below the raw balance's sign). */
export function availableCents(balanceCents: number, heldCents: number): number {
  return balanceCents - heldCents;
}

/**
 * Why a new redemption request is refused, or null when it may be raised.
 * Pull-only: this only ever runs when the holder asks.
 */
export function redemptionProblem(args: {
  balanceCents: number;
  hasOpenRequest: boolean;
  minCents: number;
}): string | null {
  if (args.hasOpenRequest) {
    return "You already have a redemption request waiting. You can request again once it has been sent or cancelled.";
  }
  if (args.balanceCents < args.minCents) {
    const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
    return `You need at least ${fmt(args.minCents)} to redeem. Your balance is ${fmt(args.balanceCents)}.`;
  }
  return null;
}
