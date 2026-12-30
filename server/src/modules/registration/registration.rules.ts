import type { CredentialType, RegistrationStatus, VerificationStatus, WorkerRole } from "@prisma/client";

/**
 * Pure registration rules (no DB), shared by the services and unit tests.
 *
 * Legal questions: a worker must ANSWER every question for their role. No
 * answer blocks submission or approval by itself; an answer other than the
 * expected one is flagged so the admin looks at it before deciding.
 */

/** Change the version whenever any wording changes. DRAFT wording from Bobby's mapping document, pending legal review. */
export const LEGAL_QUESTIONS_VERSION = "v1-dec2026";

/** The exact wording shown to workers and stored with each answer. The server owns it. */
export const LEGAL_QUESTION_TEXT: Record<string, string> = {
  eligible_to_work: "Are you legally eligible to work in Canada?",
  criminal_conviction:
    "Have you ever been convicted of a criminal offence for which you have not received a pardon / record suspension?",
  liability_insurance: "Do you carry professional liability insurance that covers relief / locum work?",
  licence_active:
    "Is your licence / registration currently active and in good standing with your provincial college or licensing body?",
  student_enrolled: "Are you currently enrolled in, or have you completed, a pharmacy program?",
  assistant_experience: "Have you worked in a pharmacy before?",
};

/** The answer that needs no extra review, per question. */
const EXPECTED_ANSWERS: Record<string, boolean> = {
  eligible_to_work: true,
  criminal_conviction: false,
  liability_insurance: true,
  licence_active: true,
  student_enrolled: true,
  assistant_experience: true,
};

export interface DeclarationAnswer {
  questionKey: string;
  answer: boolean;
}

/** Roles registered with a provincial college. Interns hold an intern licence; students don't. */
export function isLicensedRole(role: WorkerRole): boolean {
  return role === "PHARMACIST" || role === "PHARMACY_TECHNICIAN" || role === "PHARMACY_INTERN";
}

/** Questions a worker in `role` has to answer. */
export function requiredDeclarationKeys(role: WorkerRole): string[] {
  const common = ["eligible_to_work", "criminal_conviction", "liability_insurance"];
  if (isLicensedRole(role)) return [...common, "licence_active"];
  if (role === "PHARMACY_STUDENT") return [...common, "student_enrolled"];
  return [...common, "assistant_experience"];
}

/** What the worker in `role` is asked, as shown on screen. */
export function legalQuestionsFor(role: WorkerRole) {
  return requiredDeclarationKeys(role).map((key) => ({
    key,
    version: LEGAL_QUESTIONS_VERSION,
    text: LEGAL_QUESTION_TEXT[key]!,
  }));
}

/** Documents a worker in `role` must have on file. */
export function requiredDocuments(role: WorkerRole): CredentialType[] {
  return isLicensedRole(role) ? ["ID_FRONT", "ID_BACK", "LICENSE"] : ["ID_FRONT", "ID_BACK"];
}

/** Required documents with no usable file. A rejected file doesn't count. */
export function missingDocuments(
  role: WorkerRole,
  credentials: { type: CredentialType; status: VerificationStatus }[],
): CredentialType[] {
  const usable = new Set(credentials.filter((c) => c.status !== "REJECTED").map((c) => c.type));
  return requiredDocuments(role).filter((type) => !usable.has(type));
}

/** True while an admin is looking at the registration: its documents must not change under them. */
export function isUnderReview(status: RegistrationStatus): boolean {
  return status === "SUBMITTED" || status === "PENDING_REVIEW";
}

/** Required questions with no recorded answer (yes and no both count as answered). */
export function unansweredDeclarations(role: WorkerRole, declarations: DeclarationAnswer[]): string[] {
  const answered = new Set(declarations.map((d) => d.questionKey));
  return requiredDeclarationKeys(role).filter((key) => !answered.has(key));
}

/** Required questions whose answer an admin should look at. */
export function declarationsNeedingReview(role: WorkerRole, declarations: DeclarationAnswer[]): string[] {
  const required = new Set(requiredDeclarationKeys(role));
  return declarations
    .filter((d) => required.has(d.questionKey) && d.answer !== EXPECTED_ANSWERS[d.questionKey])
    .map((d) => d.questionKey);
}

/** Identity details an admin verifies. Fixed once a registration is submitted. */
export const VERIFIED_IDENTITY_FIELDS = [
  "workerRole",
  "licenseNumber",
  "licensingBody",
  "licensingBodyProvince",
  "licenceExpiry",
  "school",
  "program",
] as const;

const EDITABLE_STATUSES: readonly RegistrationStatus[] = ["STARTED", "IN_PROGRESS", "NEEDS_ATTENTION"];

/** True while the worker may still change their verified identity details. */
export function canEditIdentity(status: RegistrationStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

/** True once the registration is with the admins or approved: answers are frozen. */
export function isRegistrationLocked(status: RegistrationStatus): boolean {
  return isUnderReview(status) || status === "VERIFIED";
}
