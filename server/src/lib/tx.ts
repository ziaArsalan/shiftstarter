import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { AppError } from "./errors.js";
import { isTransactionConflict, isUniqueViolation } from "./prismaErrors.js";

export type Tx = Prisma.TransactionClient;

/** Interactive-transaction limits: lock waits on a busy shift row stay well inside these. */
export const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

/**
 * Run an interactive transaction and map DB-level races (unique / partial
 * unique index violations, write conflicts) to a 409 with `conflictMessage`.
 */
export async function runTx<T>(fn: (tx: Tx) => Promise<T>, conflictMessage: string): Promise<T> {
  try {
    return await prisma.$transaction(fn, TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err) || isTransactionConflict(err)) throw AppError.conflict(conflictMessage);
    throw err;
  }
}
