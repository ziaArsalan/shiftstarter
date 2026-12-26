import { AppError, validationSummary, type ValidationDetail } from "../../lib/errors.js";

/**
 * Pure shift rules (no DB) — shared by create / update / publish and covered by
 * unit tests. ADR-017 reuses the same rules for change-request values (A2).
 */

/** The ADR-017 negotiable term set. */
export interface NegotiableTerms {
  hourlyRate: number;
  startAt: Date;
  endAt: Date;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}

export const NEGOTIABLE_TERM_KEYS = [
  "hourlyRate",
  "startAt",
  "endAt",
  "assistantOnSite",
  "technicianOnSite",
  "commuteReimbursementCents",
  "accommodationReimbursementCents",
] as const satisfies readonly (keyof NegotiableTerms)[];

export type ShiftTermsForValidation = NegotiableTerms & { rewardBoostCents: number };

/** An emergency shift needs cover within this many hours (Bobby, Dec 21 2026). */
export const EMERGENCY_HOURS = 24;

export const MAX_HOURLY_RATE = 1000;
export const MAX_CENTS = 1_000_000; // $10,000 — sanity ceiling for reimbursements / boost

/**
 * Field-level issues with a shift's terms. `requireFutureStart` is true for
 * create, publish, and any edit that moves the times.
 */
export function shiftTermIssues(
  terms: ShiftTermsForValidation,
  now: Date,
  opts: { requireFutureStart: boolean },
): ValidationDetail[] {
  const issues: ValidationDetail[] = [];
  const { startAt, endAt } = terms;

  if (Number.isNaN(startAt.getTime())) issues.push({ path: "startAt", message: "Enter a valid start time" });
  if (Number.isNaN(endAt.getTime())) issues.push({ path: "endAt", message: "Enter a valid end time" });
  if (issues.length === 0) {
    if (endAt.getTime() <= startAt.getTime()) {
      issues.push({ path: "endAt", message: "End time must be after the start time" });
    }
    if (opts.requireFutureStart && startAt.getTime() <= now.getTime()) {
      issues.push({ path: "startAt", message: "Start time must be in the future" });
    }
  }

  if (!Number.isFinite(terms.hourlyRate) || terms.hourlyRate <= 0) {
    issues.push({ path: "hourlyRate", message: "Hourly rate must be greater than 0" });
  } else if (terms.hourlyRate > MAX_HOURLY_RATE) {
    issues.push({ path: "hourlyRate", message: `Hourly rate must be at most ${MAX_HOURLY_RATE}` });
  }

  const cents: Array<[keyof ShiftTermsForValidation, number]> = [
    ["commuteReimbursementCents", terms.commuteReimbursementCents],
    ["accommodationReimbursementCents", terms.accommodationReimbursementCents],
    ["rewardBoostCents", terms.rewardBoostCents],
  ];
  for (const [path, value] of cents) {
    if (!Number.isInteger(value) || value < 0) {
      issues.push({ path, message: "Must be a whole number of cents, 0 or more" });
    } else if (value > MAX_CENTS) {
      issues.push({ path, message: `Must be at most ${MAX_CENTS} cents` });
    }
  }

  return issues;
}

/** Throw the standard 422 when the terms are invalid. */
export function assertValidShiftTerms(
  terms: ShiftTermsForValidation,
  now: Date,
  opts: { requireFutureStart: boolean },
) {
  const issues = shiftTermIssues(terms, now, opts);
  if (issues.length > 0) throw AppError.validation(validationSummary(issues), issues);
}

/** Names of the negotiable terms that differ between two term sets. */
export function changedNegotiableTerms(before: NegotiableTerms, after: NegotiableTerms): string[] {
  return NEGOTIABLE_TERM_KEYS.filter((key) => {
    const a = before[key];
    const b = after[key];
    if (a instanceof Date && b instanceof Date) return a.getTime() !== b.getTime();
    if (key === "hourlyRate") return Math.round(Number(a) * 100) !== Math.round(Number(b) * 100);
    return a !== b;
  });
}

/**
 * ADR-017 "assignable" predicate: OPEN and not yet started. The API checks it
 * (with the DB clock inside transactions); the UI uses it to hide actions.
 */
export function isAssignable(shift: { status: string; startAt: Date }, now: Date): boolean {
  return shift.status === "OPEN" && shift.startAt.getTime() > now.getTime();
}

/** Shift statuses whose terms may still be edited. FILLED: the booking is the contract. */
export const EDITABLE_STATUSES = ["DRAFT", "OPEN"] as const;
export function isEditable(status: string): boolean {
  return (EDITABLE_STATUSES as readonly string[]).includes(status);
}

/** Shift statuses that may be cancelled in A1 (FILLED -> booking cancel, A3). */
export function isCancellable(status: string): boolean {
  return status === "DRAFT" || status === "OPEN";
}

/** Chain branding for a listing: location override -> org chain -> none. */
export interface ChainLike {
  id: string;
  name: string;
  logoUrl: string | null;
}
export function resolveChain(
  locationChain: ChainLike | null | undefined,
  orgChain: ChainLike | null | undefined,
): ChainLike | null {
  const chain = locationChain ?? orgChain ?? null;
  return chain ? { id: chain.id, name: chain.name, logoUrl: chain.logoUrl } : null;
}

/** Worker-visible total reward = platform base + owner boost (ADR-015). */
export function totalRewardCents(baseCents: number, boostCents: number): number {
  return Math.max(0, baseCents) + Math.max(0, boostCents);
}
