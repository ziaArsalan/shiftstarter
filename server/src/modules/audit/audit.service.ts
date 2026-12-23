import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

/** Append-only log of admin decisions and document views (ADR-021). Admin-only data. */

export type AuditAction =
  | "REGISTRATION_APPROVED"
  | "REGISTRATION_REJECTED"
  | "REGISTRATION_REVOKED"
  | "CREDENTIAL_APPROVED"
  | "CREDENTIAL_REJECTED"
  | "DOCUMENT_VIEWED";

/** Pass the decision's own transaction, so a decision and its entry are saved together. */
export async function writeAudit(
  tx: Prisma.TransactionClient,
  entry: { adminId: string; action: AuditAction; workerId: string; credentialId?: string; detail?: Prisma.InputJsonValue },
): Promise<void> {
  await tx.adminAuditLog.create({ data: entry });
}

/** The latest entries about one worker, with the admin's name. */
export async function listWorkerAudit(workerId: string) {
  const entries = await prisma.adminAuditLog.findMany({
    where: { workerId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const admins = await prisma.profile.findMany({
    where: { id: { in: [...new Set(entries.map((e) => e.adminId))] } },
    select: { id: true, fullName: true, email: true },
  });
  const names = new Map(admins.map((a) => [a.id, a.fullName ?? a.email]));
  return entries.map(({ id, adminId, action, detail, createdAt }) => ({
    id,
    action,
    detail,
    createdAt,
    adminName: names.get(adminId) ?? "Deleted admin",
  }));
}
