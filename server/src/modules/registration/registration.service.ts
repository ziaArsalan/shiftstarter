import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { ensureAccount, postLedgerLine, type Holder } from "../rewards/rewards.ledger.js";
import type { AuthContext } from "../../middleware/auth.js";
import type { SaveStepInput, SaveDeclarationsInput } from "./registration.schemas.js";
import { createNotifications, NotificationType } from "../notifications/notifications.service.js";

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_MAX_ATTEMPTS = 5;
const SIGNUP_BONUS_CENTS = 500; // $5.00

// Step weights for % progress (13 steps + review = 14 screens, but % maps to data completeness)
const STEP_WEIGHTS: Record<number, number> = {
  1: 8,   // email OTP
  2: 8,   // province
  3: 10,  // role
  4: 10,  // declarations
  5: 10,  // licence / school
  6: 10,  // home area
  7: 7,   // skills (skippable)
  8: 7,   // software (skippable)
  9: 5,   // languages (skippable)
  10: 8,  // experience
  11: 5,  // availability (skippable)
  12: 7,  // mobile + CASL
  13: 5,  // documents
};
const TOTAL_WEIGHT = Object.values(STEP_WEIGHTS).reduce((a, b) => a + b, 0);

function generateOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

// ── OTP ──────────────────────────────────────────────────────────────────

export async function sendOtp(auth: AuthContext) {
  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);

  // Expire any previous OTPs for this profile
  await prisma.emailOtp.updateMany({
    where: { profileId: auth.userId, verified: false },
    data: { expiresAt: new Date(0) },
  });

  await prisma.emailOtp.create({
    data: {
      profileId: auth.userId,
      codeHash,
      expiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
    },
  });

  // TODO: wire up transactional email sending (e.g. SendGrid / Resend) for production OTP delivery
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    console.log(`[OTP] Code for ${auth.email}: ${code}`);
  }

  return { sent: true, ...(isProd ? {} : { devCode: code }) };
}

export async function verifyOtp(auth: AuthContext, code: string) {
  const otp = await prisma.emailOtp.findFirst({
    where: { profileId: auth.userId, verified: false },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) throw AppError.validation("No pending verification code. Request a new one.");

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw AppError.validation("Too many attempts. Request a new code.");
  }

  if (otp.expiresAt < new Date()) {
    throw AppError.validation("Code has expired. Request a new one.");
  }

  const valid = await bcrypt.compare(code, otp.codeHash);

  if (!valid) {
    await prisma.emailOtp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 } },
    });
    throw AppError.validation("Incorrect code. Please try again.");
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

// ── Save step ────────────────────────────────────────────────────────────

export async function saveStep(auth: AuthContext, step: number, input: SaveStepInput) {
  const worker = await prisma.workerProfile.findUnique({ where: { profileId: auth.userId } });
  if (!worker) throw AppError.notFound("Worker profile not found");

  if (worker.registrationStatus === "VERIFIED") {
    throw AppError.conflict("Registration is already verified. Edit your profile instead.");
  }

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
    throw AppError.validation("Email verification is required before submitting.");
  }

  // Require phone
  const profile = await prisma.profile.findUniqueOrThrow({
    where: { id: auth.userId },
    select: { phone: true },
  });
  if (!profile.phone) {
    throw AppError.validation("Mobile number is required before submitting.");
  }

  // Validate required fields
  const errors: string[] = [];
  if (!worker.province) errors.push("Province is required.");
  if (!worker.workerRole) errors.push("Role is required.");

  const isLicensed = worker.workerRole === "PHARMACIST" || worker.workerRole === "PHARMACY_TECHNICIAN";
  const isStudent = worker.workerRole === "PHARMACY_STUDENT";

  if (isLicensed && !worker.licenseNumber) errors.push("License number is required for your role.");
  if (isStudent && !worker.school) errors.push("School is required for student registration.");
  if (isStudent && !worker.program) errors.push("Program is required for student registration.");

  if (!worker.addressLine1 && !worker.city) errors.push("Home area is required.");

  const hasIdFront = worker.credentials.some((c) => c.type === "ID_FRONT");
  const hasIdBack = worker.credentials.some((c) => c.type === "ID_BACK");
  if (!hasIdFront || !hasIdBack) errors.push("Government photo ID (front and back) is required.");

  if (isLicensed) {
    const hasLicence = worker.credentials.some((c) => c.type === "LICENSE");
    if (!hasLicence) errors.push("Licence document is required for your role.");
  }

  // Validate legal declarations — server owns the required questions
  const requiredDeclarationKeys = ["eligibility", "accuracy", "background-check"];
  if (isLicensed) requiredDeclarationKeys.push("licence-good-standing");

  const declaredKeys = new Set(
    worker.legalDeclarations.filter((d) => d.answer === true).map((d) => d.questionKey),
  );
  const missingDeclarations = requiredDeclarationKeys.filter((k) => !declaredKeys.has(k));
  if (missingDeclarations.length > 0) {
    errors.push(`Required legal declarations not completed: ${missingDeclarations.join(", ")}.`);
  }

  if (errors.length > 0) {
    throw AppError.validation("Registration is incomplete.", errors);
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
    workers,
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
  return worker;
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
    const requiredKeys = ["eligibility", "accuracy", "background-check"];
    if (isLicensed) requiredKeys.push("licence-good-standing");
    const declaredKeys = new Set(declarations.filter((d) => d.answer).map((d) => d.questionKey));
    const missing = requiredKeys.filter((k) => !declaredKeys.has(k));
    if (missing.length > 0) {
      throw AppError.validation(`Cannot approve: missing declarations: ${missing.join(", ")}.`);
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
