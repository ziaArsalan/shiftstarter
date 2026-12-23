import crypto from "node:crypto";
import type { ConsentChannel, ConsentSource, Prisma, WorkerProfile } from "@prisma/client";
import { appUrl } from "../../lib/email/mailer.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { CONSENT_VERSION, shownText } from "./consent.wording.js";

/**
 * Consent for shift alerts and offers by text or email (CASL, ADR-021). The
 * WorkerProfile fields say what applies now; ConsentRecord keeps every change.
 * Account messages (codes, bookings, payments) don't need this consent.
 */

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export interface ConsentInput {
  smsConsent?: boolean;
  emailConsent?: boolean;
  /** The wording version on screen. Needed for a new yes. */
  consentVersion?: string;
}

/**
 * Record the changes in `input` and return the WorkerProfile fields to save
 * with them, in the same transaction. Saving the current choice again changes
 * nothing. Call it after saving a new name or phone, which the record copies.
 */
export async function recordConsent(
  tx: Prisma.TransactionClient,
  worker: Pick<WorkerProfile, "profileId" | "smsConsent" | "emailConsent">,
  input: ConsentInput,
  source: ConsentSource,
  meta: RequestMeta = {},
): Promise<Prisma.WorkerProfileUpdateInput> {
  const data: Prisma.WorkerProfileUpdateInput = {};
  const changes: { channel: ConsentChannel; granted: boolean }[] = [];
  if (input.smsConsent !== undefined && input.smsConsent !== worker.smsConsent) {
    changes.push({ channel: "SMS", granted: input.smsConsent });
  }
  if (input.emailConsent !== undefined && input.emailConsent !== worker.emailConsent) {
    changes.push({ channel: "EMAIL", granted: input.emailConsent });
  }
  if (changes.length === 0) return data;
  if (changes.some((c) => c.granted) && input.consentVersion !== CONSENT_VERSION) {
    throw AppError.conflict("The message wording has changed. Reload the page and choose again.");
  }

  const person = await tx.profile.findUniqueOrThrow({
    where: { id: worker.profileId },
    select: { fullName: true, phone: true, email: true },
  });
  const now = new Date();
  await tx.consentRecord.createMany({
    data: changes.map(({ channel, granted }) => ({
      profileId: worker.profileId,
      channel,
      granted,
      source,
      wordingVersion: granted ? CONSENT_VERSION : null,
      wordingText: granted ? shownText(channel) : null,
      name: person.fullName,
      phone: person.phone,
      email: person.email,
      ipAddress: meta.ip,
      userAgent: meta.userAgent?.slice(0, 500),
      unsubscribeToken: granted && channel === "EMAIL" ? crypto.randomBytes(32).toString("base64url") : null,
      createdAt: now,
    })),
  });
  for (const { channel, granted } of changes) {
    const stamp = granted ? { at: now, version: CONSENT_VERSION } : null;
    if (channel === "SMS") {
      data.smsConsent = granted;
      if (stamp) Object.assign(data, { smsConsentAt: stamp.at, smsConsentVersion: stamp.version });
    } else {
      data.emailConsent = granted;
      if (stamp) Object.assign(data, { emailConsentAt: stamp.at, emailConsentVersion: stamp.version });
    }
  }
  return data;
}

/**
 * The link every shift-alert email must carry. Null when the person has not
 * agreed to emails under recorded wording, so no alert may be sent to them.
 */
export async function emailUnsubscribeUrl(profileId: string): Promise<string | null> {
  const [worker, latest] = await Promise.all([
    prisma.workerProfile.findUnique({ where: { profileId }, select: { emailConsent: true } }),
    prisma.consentRecord.findFirst({ where: { profileId, channel: "EMAIL" }, orderBy: { createdAt: "desc" } }),
  ]);
  if (!worker?.emailConsent || !latest?.granted || !latest.unsubscribeToken) return null;
  return appUrl(`/unsubscribe?token=${latest.unsubscribeToken}`);
}

/** Stop alert emails without signing in. Works from any past email, and repeating it is harmless. */
export async function unsubscribeEmail(token: string, meta: RequestMeta = {}): Promise<void> {
  const record = await prisma.consentRecord.findUnique({ where: { unsubscribeToken: token } });
  if (!record) throw AppError.notFound("This unsubscribe link isn't valid. Turn emails off in your profile instead.");
  await prisma.$transaction(async (tx) => {
    // The conditional update takes the row lock, so two clicks leave one record.
    const { count } = await tx.workerProfile.updateMany({
      where: { profileId: record.profileId, emailConsent: true },
      data: { emailConsent: false },
    });
    if (count === 0) return;
    await recordConsent(
      tx,
      { profileId: record.profileId, smsConsent: false, emailConsent: true },
      { emailConsent: false },
      "UNSUBSCRIBE_LINK",
      meta,
    );
  });
}
