import type { Prisma, RewardPolicy } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

/**
 * Platform reward policy (ADR-015) — one row, seeded by migration
 * 20261205120000_m3b_rewards_ledger (DB singleton index). If the row is ever
 * missing the ADR-015 defaults apply. Kept free of the ledger code so read-only
 * callers (shift cards) don't import the earn path.
 */

export const DEFAULT_REWARD_POLICY = {
  workerEarnCents: 500,
  ownerEarnCents: 1000,
  workerMinRedeemCents: 5000,
  ownerMinRedeemCents: 10000,
  currency: "cad",
} as const;

export type EffectivePolicy = Pick<
  RewardPolicy,
  "workerEarnCents" | "ownerEarnCents" | "workerMinRedeemCents" | "ownerMinRedeemCents" | "currency"
>;

type Db = Prisma.TransactionClient | typeof prisma;

export async function getRewardPolicy(db: Db = prisma): Promise<EffectivePolicy> {
  const row = await db.rewardPolicy.findFirst({ orderBy: { createdAt: "asc" } });
  if (!row || !row.active) return { ...DEFAULT_REWARD_POLICY };
  return row;
}

/** Raw row for the admin page (null when not seeded). */
export async function getRewardPolicyRow() {
  return prisma.rewardPolicy.findFirst({ orderBy: { createdAt: "asc" } });
}

export interface UpdatePolicyInput {
  workerEarnCents: number;
  ownerEarnCents: number;
  workerMinRedeemCents: number;
  ownerMinRedeemCents: number;
}

/** PUT /admin/rewards/policy — updates the singleton (creates it if missing). */
export async function updateRewardPolicy(input: UpdatePolicyInput) {
  const existing = await getRewardPolicyRow();
  const policy = existing
    ? await prisma.rewardPolicy.update({ where: { id: existing.id }, data: { ...input, active: true } })
    : await prisma.rewardPolicy.create({ data: { id: "platform", ...input, active: true } });
  return { policy };
}
