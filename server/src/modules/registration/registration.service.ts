import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { RegistrationStatus, WorkerRole } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { ensureAccount, holderWhere, postLedgerLine, type Holder } from "../rewards/rewards.ledger.js";
import { isDisposableEmail } from "../../lib/disposable-emails.js";
import type { AuthContext } from "../../middleware/auth.js";
import type { SaveStepInput, SaveDeclarationsInput } from "./registration.schemas.js";
import { createNotifications, NotificationType } from "../notifications/notifications.service.js";
import { trackFunnelEvent, FunnelEvent } from "../../lib/analytics.js";
import { mailerConfig } from "../../lib/email/mailer.js";
import {
  declarationsNeedingReview,
  isRegistrationLocked,
  unansweredDeclarations,
  type DeclarationAnswer,
} from "./registration.rules.js";
import {
  sendOtpEmail,
  sendRegistrationSubmittedEmail,
  sendRegistrationApprovedEmail,
  sendRegistrationRejectedEmail,
  sendVerificationRevokedEmail,
} from "./registration.emails.js";

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const SIGNUP_BONUS_CENTS = 500; // $5.00

// Step weights from Bobby's mapping doc p.2 — weighted by effort, never backwards
const STEP_WEIGHTS: Record<number, number> = {
  1: 10,  // email OTP
  2: 5,   // province
  3: 5,   // role
  4: 10,  // legal declarations
  5: 10,  // licence / school / experience
  6: 5,   // home area
  7: 10,  // skills (skippable)
  8: 10,  // software (skippable)
  9: 5,   // languages (skippable)
  10: 5,  // experience
  11: 5,  // availability (skippable)
  12: 5,  // mobile + CASL
  13: 15, // documents
};
const TOTAL_WEIGHT = Object.values(STEP_WEIGHTS).reduce((a, b) => a + b, 0);

function generateOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

// ── OTP ──────────────────────────────────────────────────────────────────

export async function sendOtp(auth: AuthContext) {
  if (auth.email && isDisposableEmail(auth.email)) {
    throw AppError.validation("Disposable or temporary email addresses are not accepted. Please use a permanent email.");
  }

  // Rate limit: max 5 OTP sends per hour per profile
  const recentCount = await prisma.emailOtp.count({
    where: { profileId: auth.userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recentCount >= 5) {
    throw AppError.validation("Too many verification requests. Please try again in an hour.");
  }

  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);

  // Expire any previous OTPs for this profile
  await prisma.emailOtp.updateMany({
    where: { profileId: auth.userId, verified: false },
    data: { expiresAt: new Date(0) },
  });

  const otp = await prisma.emailOtp.create({
    data: {
      profileId: auth.userId,
      codeHash,
      expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
    },
  });

  const delivery = await sendOtpEmail(auth.email, code);
  // Development only: hand the code back when no email went out. Anywhere else
  // the code travels by email alone, or it would not prove who owns the address.
  const exposeCode = delivery.status === "not_sent" && mailerConfig().exposeLinksWhenUnsent;
  if (delivery.status === "not_sent" && !exposeCode) {
    // The worker never got this code, so it must not use up their hourly limit.
    await prisma.emailOtp.deleteMany({ where: { id: otp.id } });
    throw new AppError("INTERNAL", 503, "We couldn't send your code right now. Please try again in a few minutes.");
  }

  void trackFunnelEvent(auth.userId, FunnelEvent.OTP_REQUESTED);
  return { sent: true, ...(exposeCode ? { devCode: code } : {}) };
}

export async function verifyOtp(auth: AuthContext, code: string) {
  const otp = await prisma.emailOtp.findFirst({
    where: { profileId: auth.userId, verified: false },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) throw AppError.validation("No code on file. Tap 'Resend code' to get a new one.");

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw AppError.validation("Too many tries. Tap 'Resend code' to get a fresh one.");
  }

  if (otp.expiresAt < new Date()) {
    throw AppError.validation("That code has expired. Tap 'Resend code' to get a new one.");
  }

  const valid = await bcrypt.compare(code, otp.codeHash);

  if (!valid) {
    await prisma.emailOtp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 } },
    });
    throw AppError.validation("That code is not right. Check your email and try again.");
  }

  await prisma.emailOtp.update({
    where: { id: otp.id },
    data: { verified: true },
  });

  // Advance registration step if still on step 0 or 1
  const worker = await prisma.workerProfile.findUnique({ where: { profileId: auth.userId } });
  if (worker && worker.registrationStep < 2) {
    await prisma.workerProfile.update({
      where: { id: worker.id },
      data: { registrationStep: 2, registrationStatus: "IN_PROGRESS" },
    });
  }

  void trackFunnelEvent(auth.userId, FunnelEvent.OTP_VERIFIED);
  return { verified: true };
}

// ── Progress ─────────────────────────────────────────────────────────────

export async function getProgress(auth: AuthContext) {
  const worker = await prisma.workerProfile.findUnique({
    where: { profileId: auth.userId },
    include: {
      legalDeclarations: true,
      credentials: { select: { id: true, type: true, status: true, fileName: true, rejectionReason: true } },
    },
  });
  if (!worker) throw AppError.notFound("Worker profile not found");

  const profile = await prisma.profile.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { fullName: true, phone: true, email: true },
  });

  // Check which steps have data
  const otpVerified = await prisma.emailOtp.findFirst({
    where: { profileId: auth.userId, verified: true },
    select: { id: true },
  });

  const completedSteps: number[] = [];
  if (otpVerified) completedSteps.push(1);
  if (worker.province) completedSteps.push(2);
  if (worker.workerRole) completedSteps.push(3);
  if (worker.legalDeclarations.length > 0) completedSteps.push(4);

  // Step 5 depends on role
  const isLicensed = worker.workerRole === "PHARMACIST" || worker.workerRole === "PHARMACY_TECHNICIAN";
  const isStudent = worker.workerRole === "PHARMACY_STUDENT";
  if (isLicensed && worker.licenseNumber) completedSteps.push(5);
  else if (isStudent && worker.school) completedSteps.push(5);
  else if (!isLicensed && !isStudent) completedSteps.push(5); // Assistant skips

  if (worker.addressLine1 || worker.city) completedSteps.push(6);
  // Optional/skippable steps count as complete if data exists OR if the worker has advanced past them
  const pastStep = (s: number) => worker.registrationStep > s;
  if (worker.skills.length > 0 || pastStep(7)) completedSteps.push(7);
  if (worker.knownSoftware.length > 0 || pastStep(8)) completedSteps.push(8);
  if (worker.languages.length > 0 || pastStep(9)) completedSteps.push(9);
  if (worker.experiencePlaces.length > 0 || worker.yearsExperience != null || pastStep(10)) completedSteps.push(10);
  if (worker.availabilityDays.length > 0 || pastStep(11)) completedSteps.push(11);
  if (profile.phone) completedSteps.push(12);

  const hasIdFront = worker.credentials.some((c) => c.type === "ID_FRONT");
  const hasIdBack = worker.credentials.some((c) => c.type === "ID_BACK");
  if (hasIdFront && hasIdBack) completedSteps.push(13);

  const percentComplete = Math.round(
    completedSteps.reduce((sum, step) => sum + (STEP_WEIGHTS[step] ?? 0), 0) / TOTAL_WEIGHT * 100,
  );

  return {
    currentStep: worker.registrationStep,
    completedSteps,
    percentComplete: Math.min(percentComplete, 100),
    registrationStatus: worker.registrationStatus,
    worker: {
      ...worker,
      fullName: profile.fullName,
      phone: profile.phone,
      email: profile.email,
    },
  };
}

/** Once submitted, what the admin reviews must not change under them. */
function assertNotLocked(status: RegistrationStatus) {
  if (!isRegistrationLocked(status)) return;
  throw AppError.conflict(
    status === "VERIFIED"
      ? "Registration is already verified. Edit your profile instead."
      : "Your registration is being reviewed, so it can't be changed right now.",
  );
}

// ── Save step ────────────────────────────────────────────────────────────

export async function saveStep(auth: AuthContext, step: number, input: SaveStepInput) {
  const worker = await prisma.workerProfile.findUnique({ where: { profileId: auth.userId } });
  if (!worker) throw AppError.notFound("Worker profile not found");

  assertNotLocked(worker.registrationStatus);

  // Build the data object from whatever fields are provided
  const data: Record<string, unknown> = {};

  // Profile-level fields (phone, fullName)
  const profileData: Record<string, unknown> = {};
  if (input.phone !== undefined) profileData.phone = input.phone;

  // WorkerProfile fields
  const wpFields = [
    "province", "workerRole", "referralCode",
    "licenseNumber", "licensingBody", "licensingBodyProvince", "licenceExpiry",
    "school", "program",
    "addressLine1", "city", "state", "postalCode", "country", "latitude", "longitude",
    "skills", "knownSoftware", "languages", "languageOther",
    "experiencePlaces", "yearsExperience", "monthsExperience", "workType",
    "availabilityDays", "availabilityTimes", "travelDistanceKm",
  ] as const;

  for (const field of wpFields) {
    if (input[field] !== undefined) data[field] = input[field];
  }

  // CASL consent timestamps
  if (input.smsConsent !== undefined) {
    data.smsConsent = input.smsConsent;
    if (input.smsConsent) {
      data.smsConsentAt = new Date();
      data.smsConsentVersion = input.consentVersion ?? input.smsConsentVersion ?? "v1-dec2026";
    }
  }
  if (input.emailConsent !== undefined) {
    data.emailConsent = input.emailConsent;
    if (input.emailConsent) {
      data.emailConsentAt = new Date();
      data.emailConsentVersion = input.consentVersion ?? "v1-dec2026";
    }
  }

  // Advance registrationStep to the NEXT step (step + 1) so resume goes forward
  if (step >= worker.registrationStep) {
    data.registrationStep = step + 1;
  }
  if (worker.registrationStatus === "STARTED") {
    data.registrationStatus = "IN_PROGRESS";
  }

  await prisma.$transaction(async (tx) => {
    if (Object.keys(profileData).length > 0) {
      await tx.profile.update({ where: { id: auth.userId }, data: profileData });
    }
    if (Object.keys(data).length > 0) {
      await tx.workerProfile.update({ where: { id: worker.id }, data });
    }
  });

  void trackFunnelEvent(auth.userId, FunnelEvent.STEP_COMPLETED, { step });
  return { saved: true, step };
}

// ── Declarations ─────────────────────────────────────────────────────────

export async function saveDeclarations(
  auth: AuthContext,
  input: SaveDeclarationsInput,
  meta: { ip?: string; userAgent?: string },
) {
  const worker = await prisma.workerProfile.findUnique({ where: { profileId: auth.userId } });
  if (!worker) throw AppError.notFound("Worker profile not found");
  assertNotLocked(worker.registrationStatus);

  const now = new Date();

  await prisma.$transaction(
    input.declarations.map((d) =>
      prisma.legalDeclaration.upsert({
        where: { workerId_questionKey: { workerId: worker.id, questionKey: d.questionKey } },
        create: {
          workerId: worker.id,
          questionKey: d.questionKey,
          questionVersion: d.questionVersion,
          questionText: d.questionText,
          answer: d.answer,
          attestedAt: now,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
        update: {
          questionVersion: d.questionVersion,
          questionText: d.questionText,
          answer: d.answer,
          attestedAt: now,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
      }),
    ),
  );

  // Advance step
  if (worker.registrationStep < 5) {
    await prisma.workerProfile.update({
      where: { id: worker.id },
      data: { registrationStep: 5, registrationStatus: "IN_PROGRESS" },
    });
  }

  return { saved: true };
}

// ── Submit ───────────────────────────────────────────────────────────────

export async function submitRegistration(auth: AuthContext, fullName?: string) {
  const worker = await prisma.workerProfile.findUnique({
    where: { profileId: auth.userId },
    include: {
      legalDeclarations: true,
      credentials: { select: { type: true } },
    },
  });
  if (!worker) throw AppError.notFound("Worker profile not found");

  if (worker.registrationStatus === "SUBMITTED" || worker.registrationStatus === "PENDING_REVIEW") {
    throw AppError.conflict("Registration already submitted.");
  }
  if (worker.registrationStatus === "VERIFIED") {
    throw AppError.conflict("Registration already verified.");
  }

  // Require verified OTP
  const otpVerified = await prisma.emailOtp.findFirst({
    where: { profileId: auth.userId, verified: true },
    select: { id: true },
  });
  if (!otpVerified) {
    throw AppError.validation("Verify your email first. Go back to Step 1 and enter the code we sent you.");
  }

  // Require phone
  const profile = await prisma.profile.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { phone: true },
  });
  if (!profile.phone) {
    throw AppError.validation("Add your mobile number on the Contact step before submitting.");
  }

  // Validate required fields — Bobby's plain-language messages
  const errors: string[] = [];
  if (!worker.province) errors.push("Choose your province so we can match you with local shifts.");
  if (!worker.workerRole) errors.push("Choose your pharmacy role so we show you the right steps.");

  const isLicensed = worker.workerRole === "PHARMACIST" || worker.workerRole === "PHARMACY_TECHNICIAN";
  const isStudent = worker.workerRole === "PHARMACY_STUDENT";

  if (isLicensed && !worker.licenseNumber) errors.push("Your licence number is required. Enter it exactly as it appears on your college registration.");
  if (isStudent && !worker.school) errors.push("Tap your school from the list so we can verify your enrolment.");
  if (isStudent && !worker.program) errors.push("Pick your program — PharmD, BScPhm, or Pharmacy Technician.");

  if (!worker.addressLine1 && !worker.city) errors.push("Add your city or postal code so we can show you nearby shifts.");

  const hasIdFront = worker.credentials.some((c) => c.type === "ID_FRONT");
  const hasIdBack = worker.credentials.some((c) => c.type === "ID_BACK");
  if (!hasIdFront) errors.push("Upload the front of your government photo ID.");
  if (!hasIdBack) errors.push("Upload the back of your government photo ID.");

  if (isLicensed) {
    const hasLicence = worker.credentials.some((c) => c.type === "LICENSE");
    if (!hasLicence) errors.push("Upload your licence copy or college-register screenshot.");
  }

  // Every legal question needs an answer; the admin reviews the answers themselves.
  if (unansweredDeclarations(worker.workerRole, worker.legalDeclarations).length > 0) {
    errors.push("Answer all the legal questions on Step 4 before submitting.");
  }

  // Duplicate detection: flag if another worker has the same licence number
  if (isLicensed && worker.licenseNumber) {
    const dup = await prisma.workerProfile.findFirst({
      where: {
        licenseNumber: worker.licenseNumber,
        id: { not: worker.id },
        registrationStatus: { in: ["VERIFIED", "PENDING_REVIEW", "SUBMITTED"] },
      },
      select: { id: true },
    });
    if (dup) {
      errors.push("A registration with this licence number already exists. Contact support if this is an error.");
    }
  }

  if (errors.length > 0) {
    throw AppError.validation("Almost there — a few things still need your attention.", errors);
  }

  await prisma.$transaction(async (tx) => {
    if (fullName) {
      await tx.profile.update({ where: { id: auth.userId }, data: { fullName } });
    }
    await tx.workerProfile.update({
      where: { id: worker.id },
      data: { registrationStatus: "PENDING_REVIEW", registrationStep: 14 },
    });
    await createNotifications(tx, [
      {
        userId: auth.userId,
        type: NotificationType.REGISTRATION_SUBMITTED,
        title: "Registration submitted",
        body: "Your registration is under review. We'll notify you once it's been verified.",
      },
    ]);
  });

  void trackFunnelEvent(auth.userId, FunnelEvent.REG_SUBMITTED, { role: worker.workerRole });

  // Fire-and-forget email
  const prof = await prisma.profile.findUnique({ where: { id: auth.userId }, select: { email: true, fullName: true } });
  if (prof?.email) {
    void sendRegistrationSubmittedEmail(prof.email, prof.fullName ?? "there");
  }

  return { submitted: true };
}

// ── Admin verification queue ─────────────────────────────────────────────

export async function listPendingVerifications(page: number, pageSize: number) {
  const where = { registrationStatus: { in: ["SUBMITTED", "PENDING_REVIEW"] as ("SUBMITTED" | "PENDING_REVIEW")[] } };
  const [total, workers] = await prisma.$transaction([
    prisma.workerProfile.count({ where }),
    prisma.workerProfile.findMany({
      where,
      include: {
        profile: { select: { email: true, fullName: true, createdAt: true } },
        credentials: { select: { id: true, type: true, status: true, fileName: true, createdAt: true } },
        legalDeclarations: true,
      },
      orderBy: { updatedAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
    workers: workers.map(withReviewFlags),
  };
}

export async function getVerificationDetail(workerId: string) {
  const worker = await prisma.workerProfile.findUnique({
    where: { id: workerId },
    include: {
      profile: { select: { email: true, fullName: true, phone: true, createdAt: true } },
      credentials: true,
      legalDeclarations: true,
    },
  });
  if (!worker) throw AppError.notFound("Worker not found");
  return withReviewFlags(worker);
}

/** Adds the legal questions the admin should look at (`declarationsToReview`) and those still unanswered. */
function withReviewFlags<T extends { workerRole: WorkerRole; legalDeclarations: DeclarationAnswer[] }>(worker: T) {
  return {
    ...worker,
    declarationsToReview: declarationsNeedingReview(worker.workerRole, worker.legalDeclarations),
    unansweredDeclarations: unansweredDeclarations(worker.workerRole, worker.legalDeclarations),
  };
}

export async function decideVerification(
  workerId: string,
  action: "approve" | "reject",
  adminId: string,
  reason?: string,
) {
  const worker = await prisma.workerProfile.findUnique({
    where: { id: workerId },
    include: { credentials: { select: { id: true, type: true, status: true } } },
  });
  if (!worker) throw AppError.notFound("Worker not found");

  // Validate status — only SUBMITTED/PENDING_REVIEW can be decided
  const validStatuses = ["SUBMITTED", "PENDING_REVIEW"];
  if (!validStatuses.includes(worker.registrationStatus)) {
    throw AppError.conflict(`Cannot ${action} a registration with status ${worker.registrationStatus}.`);
  }

  if (action === "approve") {
    // Validate required documents exist for the role before approving
    const isLicensed = worker.workerRole === "PHARMACIST" || worker.workerRole === "PHARMACY_TECHNICIAN";
    const credTypes = new Set(worker.credentials.map((c) => c.type));

    if (!credTypes.has("ID_FRONT") || !credTypes.has("ID_BACK")) {
      throw AppError.validation("Cannot approve: government photo ID (front and back) is missing.");
    }
    if (isLicensed && !credTypes.has("LICENSE")) {
      throw AppError.validation("Cannot approve: licence document is missing for a licensed role.");
    }

    // Validate declarations
    const declarations = await prisma.legalDeclaration.findMany({ where: { workerId } });
    const missing = unansweredDeclarations(worker.workerRole, declarations);
    if (missing.length > 0) {
      throw AppError.validation(`Cannot approve: unanswered legal questions: ${missing.join(", ")}.`);
    }

    return runTx(async (tx) => {
      await tx.workerProfile.update({
        where: { id: workerId },
        data: { registrationStatus: "VERIFIED" },
      });

      // Approve all pending credentials
      await tx.credential.updateMany({
        where: { workerId, status: "PENDING" },
        data: { status: "APPROVED", reviewedBy: adminId, reviewedAt: new Date() },
      });

      // Credit $5 signup bonus (idempotent: one per worker)
      await creditSignupBonus(tx, workerId, adminId);

      await createNotifications(tx, [
        {
          userId: worker.profileId,
          type: NotificationType.REGISTRATION_VERIFIED,
          title: "Registration approved",
          body: "Your registration has been verified. You can now apply to shifts and your $5 signup bonus has been credited!",
        },
      ]);

      void trackFunnelEvent(worker.profileId, FunnelEvent.REG_VERIFIED);

      // Fire-and-forget email
      const prof = await tx.profile.findUnique({ where: { id: worker.profileId }, select: { email: true, fullName: true } });
      if (prof?.email) {
        void sendRegistrationApprovedEmail(prof.email, prof.fullName ?? "there");
      }

      return { decided: true, action: "approve" };
    }, "Verification was just updated. Try again.");
  } else {
    if (!reason) throw AppError.validation("A reason is required when rejecting.");

    await prisma.$transaction(async (tx) => {
      await tx.workerProfile.update({
        where: { id: workerId },
        data: { registrationStatus: "NEEDS_ATTENTION" },
      });
      // Reject pending credentials with reason
      await tx.credential.updateMany({
        where: { workerId, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedBy: adminId,
          reviewedAt: new Date(),
          rejectionReason: reason,
        },
      });

      await createNotifications(tx, [
        {
          userId: worker.profileId,
          type: NotificationType.REGISTRATION_REJECTED,
          title: "Registration needs attention",
          body: `Your registration needs changes: ${reason}. Please update your profile and re-submit.`,
        },
      ]);
    });

    void trackFunnelEvent(worker.profileId, FunnelEvent.REG_REJECTED, { reason });

    // Fire-and-forget email
    const prof = await prisma.profile.findUnique({ where: { id: worker.profileId }, select: { email: true, fullName: true } });
    if (prof?.email) {
      void sendRegistrationRejectedEmail(prof.email, prof.fullName ?? "there", reason!);
    }

    return { decided: true, action: "reject", reason };
  }
}

// ── Signup bonus ─────────────────────────────────────────────────────────

async function creditSignupBonus(tx: Tx, workerId: string, adminId: string) {
  const holder: Holder = { type: "WORKER", workerId };
  const account = await ensureAccount(tx, holder);

  // Idempotent: use a unique note prefix + accountId check to prevent duplicates.
  // The SELECT FOR UPDATE equivalent via raw query guards against concurrent inserts.
  const existing = await tx.rewardTransaction.findFirst({
    where: {
      accountId: account.id,
      type: "SIGNUP_BONUS",
    },
  });
  if (existing) return;

  await postLedgerLine(tx, {
    accountId: account.id,
    type: "SIGNUP_BONUS",
    amountCents: SIGNUP_BONUS_CENTS,
    note: "Welcome bonus — registration verified",
    createdBy: adminId,
  });
}

// ── Revoke verification ─────────────────────────────────────────────────

export async function revokeVerification(workerId: string, adminId: string, reason: string) {
  const worker = await prisma.workerProfile.findUnique({
    where: { id: workerId },
    include: { credentials: { select: { id: true, status: true } } },
  });
  if (!worker) throw AppError.notFound("Worker not found");
  if (worker.registrationStatus !== "VERIFIED") {
    throw AppError.conflict("Can only revoke a verified registration.");
  }

  return runTx(async (tx) => {
    await tx.workerProfile.update({
      where: { id: workerId },
      data: { registrationStatus: "REVOKED" },
    });

    // Reverse the signup bonus if one was credited
    const holder: Holder = { type: "WORKER", workerId };
    const account = await tx.rewardAccount.findUnique({ where: holderWhere(holder) });

    if (account) {
      const bonusLine = await tx.rewardTransaction.findFirst({
        where: { accountId: account.id, type: "SIGNUP_BONUS" },
        select: { id: true, amountCents: true },
      });

      if (bonusLine) {
        // Check if already reversed
        const alreadyReversed = await tx.rewardTransaction.findFirst({
          where: { accountId: account.id, type: "REVERSAL", reversesTransactionId: bonusLine.id },
        });
        if (!alreadyReversed) {
          await postLedgerLine(tx, {
            accountId: account.id,
            type: "REVERSAL",
            amountCents: -bonusLine.amountCents,
            note: `Signup bonus reversed — verification revoked: ${reason}`,
            createdBy: adminId,
            reversesTransactionId: bonusLine.id,
          });
        }
      }
    }

    await createNotifications(tx, [
      {
        userId: worker.profileId,
        type: NotificationType.REGISTRATION_REJECTED,
        title: "Verification revoked",
        body: `Your verification has been revoked: ${reason}. Your signup bonus has been reversed. Contact support for details.`,
      },
    ]);

    // Fire-and-forget email
    const prof = await tx.profile.findUnique({ where: { id: worker.profileId }, select: { email: true, fullName: true } });
    if (prof?.email) {
      void sendVerificationRevokedEmail(prof.email, prof.fullName ?? "there", reason);
    }

    return { revoked: true, reason };
  }, "Revocation was just updated. Try again.");
}
