import { Prisma } from "@prisma/client";

/** Unique constraint violation (incl. the raw-SQL partial unique indexes). */
export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Write conflict / deadlock reported by Postgres inside a transaction. */
export function isTransactionConflict(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034";
}
