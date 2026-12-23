import type { RegistrationStatus, WorkerRole } from "@prisma/client";

/**
 * Pure registration rules (no DB), shared by the services and unit tests.
 *
 * Legal questions: a worker must ANSWER every question for their role. No
 * answer blocks submission or approval by itself; an answer other than the
 * expected one is flagged so the admin looks at it before deciding.
 */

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

export function isLicensedRole(role: WorkerRole): boolean {
  return role === "PHARMACIST" || role === "PHARMACY_TECHNICIAN";
}

/** Questions a worker in `role` has to answer. */
export function requiredDeclarationKeys(role: WorkerRole): string[] {
  const common = ["eligible_to_work", "criminal_conviction", "liability_insurance"];
  if (isLicensedRole(role)) return [...common, "licence_active"];
  if (role === "PHARMACY_STUDENT") return [...common, "student_enrolled"];
  return [...common, "assistant_experience"];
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
  return status === "SUBMITTED" || status === "PENDING_REVIEW" || status === "VERIFIED";
}
