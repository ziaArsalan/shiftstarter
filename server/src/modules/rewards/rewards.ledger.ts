import type { Prisma, RewardHolderType, RewardTransactionType } from "@prisma/client";
import type { Tx } from "../../lib/tx.js";

/**
 * Ledger primitives (ADR-015). The ledger is append-only: lines are inserted,
 * never updated or deleted. `RewardAccount.balanceCents` is a cached total that
 * moves in the SAME transaction as every line (atomic increment), so it always
 * equals the sum of the account's lines.
 */

export type Holder = { type: "WORKER"; workerId: string } | { type: "ORGANIZATION"; organizationId: string };

export function holderWhere(holder: Holder): Prisma.RewardAccountWhereUniqueInput {
  return holder.type === "WORKER" ? { workerId: holder.workerId } : { organizationId: holder.organizationId };
}

/**
 * Get-or-create the holder's account. INSERT … ON CONFLICT DO NOTHING (via
 * skipDuplicates) so concurrent first-earns never race into a unique error.
 */
export async function ensureAccount(tx: Tx, holder: Holder) {
  await tx.rewardAccount.createMany({
    data: [
      holder.type === "WORKER"
        ? { holderType: "WORKER" as RewardHolderType, workerId: holder.workerId }
        : { holderType: "ORGANIZATION" as RewardHolderType, organizationId: holder.organizationId },
    ],
    skipDuplicates: true,
  });
  return tx.rewardAccount.findUniqueOrThrow({ where: holderWhere(holder) });
}

/** Row-lock an account (serialises balance checks against concurrent lines). */
export async function lockAccount(tx: Tx, accountId: string) {
  await tx.$queryRaw`SELECT id FROM "RewardAccount" WHERE id = ${accountId} FOR UPDATE`;
  return tx.rewardAccount.findUniqueOrThrow({ where: { id: accountId } });
}

export interface LedgerLineInput {
  accountId: string;
  type: RewardTransactionType;
  amountCents: number; // signed
  bookingId?: string | null;
  redemptionId?: string | null;
  reversesTransactionId?: string | null;
  reason?: string | null;
  note?: string | null;
  createdBy?: string | null;
}

/** Insert one ledger line and move the cached balance by the same amount. */
export async function postLedgerLine(tx: Tx, line: LedgerLineInput) {
  const row = await tx.rewardTransaction.create({
    data: {
      accountId: line.accountId,
      type: line.type,
      amountCents: line.amountCents,
      bookingId: line.bookingId ?? null,
      redemptionId: line.redemptionId ?? null,
      reversesTransactionId: line.reversesTransactionId ?? null,
      reason: line.reason ?? null,
      note: line.note ?? null,
      createdBy: line.createdBy ?? null,
    },
  });
  await tx.rewardAccount.update({
    where: { id: line.accountId },
    data: { balanceCents: { increment: line.amountCents } },
  });
  return row;
}
