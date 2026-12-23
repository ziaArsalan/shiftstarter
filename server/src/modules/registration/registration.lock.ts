import type { Tx } from "../../lib/tx.js";
import { AppError } from "../../lib/errors.js";

/**
 * Lock a worker's row for the rest of the transaction and return it fresh, so
 * uploads, submitting and admin decisions happen one after the other.
 */
export async function lockWorker(tx: Tx, workerId: string) {
  await tx.$queryRaw`SELECT 1 FROM "WorkerProfile" WHERE "id" = ${workerId} FOR UPDATE`;
  const worker = await tx.workerProfile.findUnique({ where: { id: workerId } });
  if (!worker) throw AppError.notFound("Worker not found");
  return worker;
}
