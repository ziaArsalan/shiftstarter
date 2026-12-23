import type { Profile, WorkerProfile } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { fsaCentroid } from "../../lib/geo.js";
import { recordConsent, type RequestMeta } from "../consent/consent.service.js";
import { lockWorker } from "../registration/registration.lock.js";
import { canEditIdentity, VERIFIED_IDENTITY_FIELDS } from "../registration/registration.rules.js";
import type { UpdateWorkerProfileInput } from "./workers.schemas.js";

function serialize(worker: WorkerProfile, profile: Pick<Profile, "fullName" | "phone" | "email">) {
  return {
    ...worker,
    fullName: profile.fullName,
    phone: profile.phone,
    email: profile.email,
  };
}

/** Resolve the WorkerProfile (+ owning profile) for a Supabase user id. */
export async function getProfileByUserId(userId: string) {
  const worker = await prisma.workerProfile.findUnique({
    where: { profileId: userId },
    include: { profile: { select: { fullName: true, phone: true, email: true } } },
  });
  if (!worker) throw AppError.notFound("Worker profile not found");
  const { profile, ...rest } = worker;
  return serialize(rest as WorkerProfile, profile);
}

/**
 * An admin verified the worker's role, licence and school, so those can't be
 * swapped afterwards. Sending back the current value is fine.
 */
function assertIdentityUnchanged(existing: WorkerProfile, input: UpdateWorkerProfileInput) {
  if (canEditIdentity(existing.registrationStatus)) return;
  const comparable = (v: unknown) => (v instanceof Date ? v.getTime() : v || null);
  const changed = VERIFIED_IDENTITY_FIELDS.some(
    (field) => input[field] !== undefined && comparable(input[field]) !== comparable(existing[field]),
  );
  if (changed) {
    throw AppError.conflict("Your role, licence and school can't be changed after you register. Contact support for help.");
  }
}

export async function updateProfile(userId: string, input: UpdateWorkerProfileInput, meta: RequestMeta = {}) {
  const existing = await prisma.workerProfile.findUnique({ where: { profileId: userId } });
  if (!existing) throw AppError.notFound("Worker profile not found");

  assertIdentityUnchanged(existing, input);

  const { fullName, phone, smsConsent, emailConsent, consentVersion, ...fields } = input;
  // Q-D3: a postal-code change without explicit lat/lng re-derives the
  // coordinates from the FSA centroid (null if unknown — never stale).
  const workerFields =
    fields.postalCode !== undefined && fields.latitude === undefined && fields.longitude === undefined
      ? (() => {
          const c = fsaCentroid(fields.postalCode);
          return { ...fields, latitude: c?.lat ?? null, longitude: c?.lng ?? null };
        })()
      : fields;

  const worker = await prisma.$transaction(async (tx) => {
    const current = await lockWorker(tx, existing.id);
    assertIdentityUnchanged(current, input);
    await tx.profile.update({
      where: { id: userId },
      data: {
        ...(fullName !== undefined ? { fullName } : {}),
        ...(phone !== undefined ? { phone } : {}),
      },
    });
    const consent = await recordConsent(tx, current, { smsConsent, emailConsent, consentVersion }, "SETTINGS", meta);
    return tx.workerProfile.update({ where: { id: existing.id }, data: { ...workerFields, ...consent } });
  });

  const profile = await prisma.profile.findUniqueOrThrow({
    where: { id: userId },
    select: { fullName: true, phone: true, email: true },
  });
  return serialize(worker, profile);
}

/** Internal: get the WorkerProfile id for a Supabase user. */
export async function requireProfileId(userId: string): Promise<string> {
  const worker = await prisma.workerProfile.findUnique({
    where: { profileId: userId },
    select: { id: true },
  });
  if (!worker) throw AppError.notFound("Worker profile not found");
  return worker.id;
}
