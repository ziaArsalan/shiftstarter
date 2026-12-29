import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { CredentialType, RegistrationStatus, WorkerProfile, WorkerRole } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { runTx, TX_OPTIONS, type Tx } from "../../lib/tx.js";
import { ensureAccount, holderWhere, postLedgerLine, type Holder } from "../rewards/rewards.ledger.js";
import { isDisposableEmail } from "../../lib/disposable-emails.js";
import type { AuthContext } from "../../middleware/auth.js";
import type { SaveStepInput, SaveDeclarationsInput } from "./registration.schemas.js";
import { createNotifications, NotificationType } from "../notifications/notifications.service.js";
import { trackFunnelEvent, FunnelEvent } from "../../lib/analytics.js";
import { mailerConfig } from "../../lib/email/mailer.js";
import {
  declarationsNeedingReview,
  isLicensedRole,
  isRegistrationLocked,
  isUnderReview,
  LEGAL_QUESTION_TEXT,
  LEGAL_QUESTIONS_VERSION,
  legalQuestionsFor,
  missingDocuments,
  unansweredDeclarations,
  type DeclarationAnswer,
} from "./registration.rules.js";
import { lockWorker } from "./registration.lock.js";
import { listWorkerAudit, writeAudit } from "../audit/audit.service.js";
import { recordConsent, type RequestMeta } from "../consent/consent.service.js";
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
const ALMOST_THERE = "Almost there — a few things still need your attention.";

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
  // The database is far from the server, so ask everything at once.
  const [found, otpVerified] = await Promise.all([
    prisma.workerProfile.findUnique({
      where: { profileId: auth.userId },
      include: {
        legalDeclarations: true,
        // Oldest first: where a type has several files, the newest one wins on screen.
        credentials: {
          select: { id: true, type: true, status: true, fileName: true, rejectionReason: true },
          orderBy: { createdAt: "asc" },
        },
        profile: { select: { fullName: true, phone: true, email: true } },
      },
    }),
    prisma.emailOtp.findFirst({ where: { profileId: auth.userId, verified: true }, select: { id: true } }),
  ]);
  if (!found) throw AppError.notFound("Worker profile not found");
  const { profile, ...worker } = found;

  const completedSteps: number[] = [];
  if (otpVerified) completedSteps.push(1);
  if (worker.province) completedSteps.push(2);
  if (worker.workerRole) completedSteps.push(3);
  if (unansweredDeclarations(worker.workerRole, worker.legalDeclarations).length === 0) completedSteps.push(4);

  // Step 5 depends on role
  const isLicensed = isLicensedRole(worker.workerRole);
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

  if (missingDocuments(worker.workerRole, worker.credentials).length === 0) completedSteps.push(13);

  const percentComplete = Math.round(
    completedSteps.reduce((sum, step) => sum + (STEP_WEIGHTS[step] ?? 0), 0) / TOTAL_WEIGHT * 100,
  );

  return {
    currentStep: worker.registrationStep,
    completedSteps,
    percentComplete: Math.min(percentComplete, 100),
    registrationStatus: worker.registrationStatus,
    legalQuestions: legalQuestionsFor(worker.workerRole),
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

export async function saveStep(auth: AuthContext, step: number, input: SaveStepInput, meta: RequestMeta = {}) {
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
    "school", "program", "graduationYear",
    "addressLine1", "city", "state", "postalCode", "country", "latitude", "longitude",
    "skills", "knownSoftware", "languages", "languageOther",
    "experiencePlaces", "yearsExperience", "monthsExperience", "workType",
    "availabilityDays", "availabilityTimes", "travelDistanceKm",
  ] as const;

  for (const field of wpFields) {
    if (input[field] !== undefined) data[field] = input[field];
  }

  // Advance registrationStep to the NEXT step (step + 1) so resume goes forward
  if (step >= worker.registrationStep) {
    data.registrationStep = step + 1;
  }
  if (worker.registrationStatus === "STARTED") {
    data.registrationStatus = "IN_PROGRESS";
  }

  await prisma.$transaction(async (tx) => {
    const current = await lockWorker(tx, worker.id);
    assertNotLocked(current.registrationStatus);
    if (Object.keys(profileData).length > 0) {
      await tx.profile.update({ where: { id: auth.userId }, data: profileData });
    }
    // After the phone number is saved: the consent record copies it.
    Object.assign(data, await recordConsent(tx, current, input, "REGISTRATION", meta));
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
  meta: RequestMeta,
) {
  const worker = await prisma.workerProfile.findUnique({ where: { profileId: auth.userId } });
  if (!worker) throw AppError.notFound("Worker profile not found");
  assertNotLocked(worker.registrationStatus);
  if (input.declarations.some((d) => d.questionVersion !== LEGAL_QUESTIONS_VERSION)) {
    throw AppError.conflict("These questions have been updated. Reload the page and answer them again.");
  }

  const now = new Date();

  await prisma.$transaction(
    input.declarations.map((d) =>
      prisma.legalDeclaration.upsert({
        where: { workerId_questionKey: { workerId: worker.id, questionKey: d.questionKey } },
        create: {
          workerId: worker.id,
          questionKey: d.questionKey,
          questionVersion: LEGAL_QUESTIONS_VERSION,
          questionText: LEGAL_QUESTION_TEXT[d.questionKey]!,
          answer: d.answer,
          attestedAt: now,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
        update: {
          questionVersion: LEGAL_QUESTIONS_VERSION,
          questionText: LEGAL_QUESTION_TEXT[d.questionKey]!,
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
  const [worker, otpVerified] = await Promise.all([
    prisma.workerProfile.findUnique({
      where: { profileId: auth.userId },
      include: {
        legalDeclarations: true,
        credentials: { select: { type: true, status: true } },
        profile: { select: { phone: true, email: true, fullName: true } },
      },
    }),
    prisma.emailOtp.findFirst({ where: { profileId: auth.userId, verified: true }, select: { id: true } }),
  ]);
  if (!worker) throw AppError.notFound("Worker profile not found");

  if (worker.registrationStatus === "SUBMITTED" || worker.registrationStatus === "PENDING_REVIEW") {
    throw AppError.conflict("Registration already submitted.");
  }
  if (worker.registrationStatus === "VERIFIED") {
    throw AppError.conflict("Registration already verified.");
  }

  // Require verified OTP
  if (!otpVerified) {
    throw AppError.validation("Verify your email first. Go back to Step 1 and enter the code we sent you.");
  }

  // Require phone
  if (!worker.profile.phone) {
    throw AppError.validation("Add your mobile number on the Contact step before submitting.");
  }

  // Validate required fields — Bobby's plain-language messages
  const errors: string[] = [];
  if (!worker.province) errors.push("Choose your province so we can match you with local shifts.");
  if (!worker.workerRole) errors.push("Choose your pharmacy role so we show you the right steps.");

  const isLicensed = isLicensedRole(worker.workerRole);
  const isStudent = worker.workerRole === "PHARMACY_STUDENT";

  if (isLicensed && !worker.licenseNumber) errors.push("Your licence number is required. Enter it exactly as it appears on your college registration.");
  if (isStudent && !worker.school) errors.push("Tap your school from the list so we can verify your enrolment.");
  if (isStudent && !worker.program) errors.push("Pick your program — PharmD, BScPhm, or Pharmacy Technician.");

  if (!worker.addressLine1 && !worker.city) errors.push("Add your city or postal code so we can show you nearby shifts.");

  const missing = missingDocuments(worker.workerRole, worker.credentials);
  if (missing.includes("ID_FRONT")) errors.push("Upload the front of your government photo ID.");
  if (missing.includes("ID_BACK")) errors.push("Upload the back of your government photo ID.");
  if (missing.includes("LICENSE")) errors.push("Upload your licence copy or college-register screenshot.");

  // Every legal question needs an answer; the admin reviews the answers themselves.
  if (unansweredDeclarations(worker.workerRole, worker.legalDeclarations).length > 0) {
    errors.push("Answer all the legal questions on Step 4 before submitting.");
  }

  if (errors.length > 0) {
    throw AppError.validation(ALMOST_THERE, errors);
  }

  await prisma.$transaction(async (tx) => {
    assertNotLocked((await lockWorker(tx, worker.id)).registrationStatus);
    if (missingDocuments(worker.workerRole, await tx.credential.findMany({ where: { workerId: worker.id } })).length > 0) {
      throw AppError.conflict("Your documents just changed. Check them and submit again.");
    }
    // Duplicate detection: another worker already registered this licence number
    if (isLicensed && worker.licenseNumber) {
      const dup = await tx.workerProfile.findFirst({
        where: {
          licenseNumber: worker.licenseNumber,
          id: { not: worker.id },
          registrationStatus: { in: ["VERIFIED", "PENDING_REVIEW", "SUBMITTED"] },
        },
        select: { id: true },
      });
      if (dup) {
        throw AppError.validation(ALMOST_THERE, [
          "A registration with this licence number already exists. Contact support if this is an error.",
        ]);
      }
    }
    if (fullName && fullName !== worker.profile.fullName) {
      await tx.profile.update({ where: { id: auth.userId }, data: { fullName }, select: { id: true } });
    }
    await tx.workerProfile.update({
      where: { id: worker.id },
      data: { registrationStatus: "PENDING_REVIEW", registrationStep: 14 },
      select: { id: true },
    });
    await createNotifications(tx, [
      {
        userId: auth.userId,
        type: NotificationType.REGISTRATION_SUBMITTED,
        title: "Registration submitted",
        body: "Your registration is under review. We'll notify you once it's been verified.",
      },
    ]);
  }, TX_OPTIONS);

  void trackFunnelEvent(auth.userId, FunnelEvent.REG_SUBMITTED, { role: worker.workerRole });

  // Fire-and-forget email
  if (worker.profile.email) {
    void sendRegistrationSubmittedEmail(worker.profile.email, fullName || worker.profile.fullName || "there");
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
      credentials: { orderBy: { createdAt: "desc" } },
      legalDeclarations: true,
    },
  });
  if (!worker) throw AppError.notFound("Worker not found");
  return {
    ...withReviewFlags(worker),
    missingDocuments: missingDocuments(worker.workerRole, worker.credentials),
    activity: await listWorkerAudit(workerId),
  };
}

/** Adds the legal questions the admin should look at (`declarationsToReview`) and those still unanswered. */
function withReviewFlags<T extends { workerRole: WorkerRole; legalDeclarations: DeclarationAnswer[] }>(worker: T) {
  return {
    ...worker,
    declarationsToReview: declarationsNeedingReview(worker.workerRole, worker.legalDeclarations),
    unansweredDeclarations: unansweredDeclarations(worker.workerRole, worker.legalDeclarations),
  };
}

/** Admins often end a reason with a full stop; the messages below add their own. */
const withoutFullStop = (reason: string) => reason.trim().replace(/\.+$/, "");

export async function decideVerification(
  workerId: string,
  action: "approve" | "reject",
  adminId: string,
  reason?: string,
  rejectedCredentialIds: string[] = [],
) {
  if (action === "reject" && !reason) throw AppError.validation("A reason is required when rejecting.");

  const worker = await runTx(async (tx) => {
    // Everything is checked under the lock, so an upload or a second admin can't slip in between.
    const locked = await lockWorker(tx, workerId);
    if (!isUnderReview(locked.registrationStatus)) {
      throw AppError.conflict(`Cannot ${action} a registration with status ${locked.registrationStatus}.`);
    }
    if (action === "approve") await approve(tx, locked, adminId);
    else await reject(tx, locked, adminId, reason!, rejectedCredentialIds);
    return locked;
  }, "Verification was just updated. Try again.");

  // After commit, so a rolled-back decision never sends an email.
  void trackFunnelEvent(
    worker.profileId,
    action === "approve" ? FunnelEvent.REG_VERIFIED : FunnelEvent.REG_REJECTED,
  );
  const person = await prisma.profile.findUnique({
    where: { id: worker.profileId },
    select: { email: true, fullName: true },
  });
  if (person?.email) {
    const name = person.fullName ?? "there";
    if (action === "approve") void sendRegistrationApprovedEmail(person.email, name);
    else void sendRegistrationRejectedEmail(person.email, name, reason!);
  }
  return { decided: true, action, ...(action === "reject" ? { reason } : {}) };
}

const DOCUMENT_LABELS: Partial<Record<CredentialType, string>> = {
  ID_FRONT: "photo ID (front)",
  ID_BACK: "photo ID (back)",
  LICENSE: "licence",
};

async function approve(tx: Tx, worker: WorkerProfile, adminId: string) {
  const credentials = await tx.credential.findMany({ where: { workerId: worker.id } });
  const missing = missingDocuments(worker.workerRole, credentials);
  if (missing.length > 0) {
    throw AppError.validation(
      `Cannot approve: missing or rejected document: ${missing.map((t) => DOCUMENT_LABELS[t] ?? t).join(", ")}.`,
    );
  }
  const unanswered = unansweredDeclarations(
    worker.workerRole,
    await tx.legalDeclaration.findMany({ where: { workerId: worker.id } }),
  );
  if (unanswered.length > 0) {
    throw AppError.validation(`Cannot approve: unanswered legal questions: ${unanswered.join(", ")}.`);
  }

  await tx.workerProfile.update({ where: { id: worker.id }, data: { registrationStatus: "VERIFIED" } });
  await tx.credential.updateMany({
    where: { workerId: worker.id, status: "PENDING" },
    data: { status: "APPROVED", reviewedBy: adminId, reviewedAt: new Date() },
  });
  await creditSignupBonus(tx, worker.id, adminId); // One per worker.
  await writeAudit(tx, {
    adminId,
    action: "REGISTRATION_APPROVED",
    workerId: worker.id,
    detail: { documents: credentials.filter((c) => c.status !== "REJECTED").map((c) => c.type) },
  });
  await createNotifications(tx, [
    {
      userId: worker.profileId,
      type: NotificationType.REGISTRATION_VERIFIED,
      title: "Registration approved",
      body: "Your registration has been verified. You can now apply to shifts and your $5 signup bonus has been credited!",
    },
  ]);
}

/** Sends the registration back. Only the documents the admin picked are rejected; the worker keeps the rest. */
async function reject(tx: Tx, worker: WorkerProfile, adminId: string, reason: string, credentialIds: string[]) {
  const picked = await tx.credential.findMany({ where: { workerId: worker.id, id: { in: credentialIds } } });
  if (picked.length !== new Set(credentialIds).size) {
    throw AppError.conflict("One of these documents is gone. Reload the page and try again.");
  }
  await tx.workerProfile.update({ where: { id: worker.id }, data: { registrationStatus: "NEEDS_ATTENTION" } });
  await tx.credential.updateMany({
    where: { id: { in: picked.map((c) => c.id) } },
    data: { status: "REJECTED", reviewedBy: adminId, reviewedAt: new Date(), rejectionReason: reason },
  });
  await writeAudit(tx, {
    adminId,
    action: "REGISTRATION_REJECTED",
    workerId: worker.id,
    detail: { reason, documents: picked.map((c) => c.type) },
  });
  await createNotifications(tx, [
    {
      userId: worker.profileId,
      type: NotificationType.REGISTRATION_REJECTED,
      title: "Registration needs attention",
      body: `Your registration needs changes: ${withoutFullStop(reason)}. Please update your profile and re-submit.`,
    },
  ]);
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
    if ((await lockWorker(tx, workerId)).registrationStatus !== "VERIFIED") {
      throw AppError.conflict("Can only revoke a verified registration.");
    }
    await tx.workerProfile.update({
      where: { id: workerId },
      data: { registrationStatus: "REVOKED" },
    });
    await writeAudit(tx, { adminId, action: "REGISTRATION_REVOKED", workerId, detail: { reason } });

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
        body: `Your verification has been revoked: ${withoutFullStop(reason)}. Your signup bonus has been reversed. Contact support for details.`,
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
