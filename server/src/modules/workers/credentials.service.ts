import crypto from "node:crypto";
import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import type { CredentialType } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import type { Tx } from "../../lib/tx.js";
import { storage } from "../../lib/storage/index.js";
import { ALLOWED_MIME } from "../../middleware/upload.js";
import { writeAudit } from "../audit/audit.service.js";
import { lockWorker } from "../registration/registration.lock.js";
import { canEditIdentity, isUnderReview } from "../registration/registration.rules.js";
import { requireProfileId } from "./workers.service.js";

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

/** Keep only a safe basename, collapse unsafe characters, cap length. */
function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "");
  const trimmed = base.slice(0, 120);
  return trimmed || "upload";
}

export async function listCredentials(userId: string) {
  const workerId = await requireProfileId(userId);
  return prisma.credential.findMany({
    where: { workerId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      type: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      issuedAt: true,
      expiresAt: true,
      reviewedAt: true,
      notes: true,
      rejectionReason: true,
      createdAt: true,
    },
  });
}

/** The admin decides on the files they looked at, so those can't change meanwhile. */
async function lockForDocuments(tx: Tx, workerId: string) {
  const worker = await lockWorker(tx, workerId);
  if (isUnderReview(worker.registrationStatus)) {
    throw AppError.conflict("Your registration is being reviewed, so your documents can't be changed right now.");
  }
  return worker;
}

export async function createCredential(
  userId: string,
  input: { type: CredentialType; issuedAt?: Date; expiresAt?: Date; replace?: boolean },
  file: Express.Multer.File | undefined,
) {
  if (!file) throw AppError.validation("A file is required (field `file`)");

  // Verify true content type via magic bytes, not the client-declared header.
  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !ALLOWED_MIME.includes(detected.mime as (typeof ALLOWED_MIME)[number])) {
    throw new AppError(
      "UNSUPPORTED_MEDIA_TYPE",
      415,
      "File content is not a valid PDF, JPEG, or PNG",
    );
  }

  const workerId = await requireProfileId(userId);
  const ext = EXT_BY_MIME[detected.mime] ?? "";
  const key = `${workerId}/${crypto.randomUUID()}${ext}`;

  await storage.save(key, file.buffer, detected.mime);

  try {
    const { credential, replaced } = await prisma.$transaction(async (tx) => {
      const worker = await lockForDocuments(tx, workerId);
      const old =
        input.replace && canEditIdentity(worker.registrationStatus)
          ? await tx.credential.findMany({ where: { workerId, type: input.type }, select: { id: true, fileUrl: true } })
          : [];
      await tx.credential.deleteMany({ where: { id: { in: old.map((c) => c.id) } } });
      const credential = await tx.credential.create({
        data: {
          workerId,
          type: input.type,
          fileUrl: key,
          fileName: sanitizeFilename(file.originalname),
          mimeType: detected.mime,
          sizeBytes: file.size,
          issuedAt: input.issuedAt,
          expiresAt: input.expiresAt,
        },
        select: {
          id: true,
          type: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          status: true,
          issuedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      });
      return { credential, replaced: old };
    });
    // Only after commit: until then the old files are still the worker's documents.
    for (const { fileUrl } of replaced) await storage.delete(fileUrl).catch(() => undefined);
    return credential;
  } catch (err) {
    // Roll back the stored file if the DB insert fails.
    await storage.delete(key).catch(() => undefined);
    throw err;
  }
}

export async function deleteCredential(userId: string, credentialId: string) {
  const workerId = await requireProfileId(userId);
  const credential = await prisma.credential.findUnique({ where: { id: credentialId } });
  if (!credential || credential.workerId !== workerId) {
    throw AppError.notFound("Credential not found");
  }
  await prisma.$transaction(async (tx) => {
    await lockForDocuments(tx, workerId);
    await tx.credential.deleteMany({ where: { id: credentialId } });
  });
  await storage.delete(credential.fileUrl).catch(() => undefined);
}

/** Fetch a credential for download, enforcing owner-or-super-admin access. */
export async function getCredentialFile(
  requester: { userId: string; isSuperAdmin: boolean },
  credentialId: string,
) {
  const credential = await prisma.credential.findUnique({
    where: { id: credentialId },
    include: { worker: { select: { profileId: true } } },
  });
  if (!credential) throw AppError.notFound("Credential not found");

  const isOwner = credential.worker.profileId === requester.userId;
  if (!isOwner && !requester.isSuperAdmin) throw AppError.notFound("Credential not found");

  if (!(await storage.exists(credential.fileUrl))) {
    throw AppError.notFound("Stored file is missing");
  }

  // Logged before the file is sent. If the log can't be written, the file isn't shown.
  if (!isOwner) {
    await writeAudit(prisma, {
      adminId: requester.userId,
      action: "DOCUMENT_VIEWED",
      workerId: credential.workerId,
      credentialId,
      detail: { document: credential.type },
    });
  }

  return {
    stream: await storage.createReadStream(credential.fileUrl),
    mimeType: credential.mimeType,
    fileName: credential.fileName,
  };
}
