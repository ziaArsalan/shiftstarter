import { Prisma, type ChangeRequestParty, type ChangeRequestStatus } from "@prisma/client";
import { AppError, validationSummary, type ValidationDetail } from "../../lib/errors.js";
import {
  changedNegotiableTerms,
  NEGOTIABLE_TERM_KEYS,
  shiftTermIssues,
  type NegotiableTerms,
} from "../shifts/shifts.rules.js";

/**
 * Pure ADR-017 change-request rules (no DB): deltas, baseline JSON, validation,
 * lazy expiry. Covered by unit tests; the services call these inside their
 * transactions with the DB clock.
 */

/**
 * Counter offers allowed per application, from both sides together (Bobby,
 * Dec 21 2026). The worker's first request is not a counter. Counted across the
 * whole application, so declining and asking again doesn't restart the count.
 */
export const MAX_COUNTER_OFFERS = 3;

export type TermKey = (typeof NEGOTIABLE_TERM_KEYS)[number];

/** Proposed changes: a key present (non-null) = that term changes; absent = unchanged. */
export type TermDeltas = Partial<NegotiableTerms>;

/** Frozen baseline as stored in ShiftChangeRequest.baselineTerms. */
export interface BaselineTermsJson {
  hourlyRate: number;
  startAt: string;
  endAt: string;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}

export function shiftTerms(shift: {
  hourlyRate: Prisma.Decimal | number;
  startAt: Date;
  endAt: Date;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}): NegotiableTerms {
  return {
    hourlyRate: Number(shift.hourlyRate),
    startAt: shift.startAt,
    endAt: shift.endAt,
    assistantOnSite: shift.assistantOnSite,
    technicianOnSite: shift.technicianOnSite,
    commuteReimbursementCents: shift.commuteReimbursementCents,
    accommodationReimbursementCents: shift.accommodationReimbursementCents,
  };
}

export function bookingTerms(booking: {
  agreedHourlyRate: Prisma.Decimal | number;
  agreedStartAt: Date;
  agreedEndAt: Date;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}): NegotiableTerms {
  return {
    hourlyRate: Number(booking.agreedHourlyRate),
    startAt: booking.agreedStartAt,
    endAt: booking.agreedEndAt,
    assistantOnSite: booking.assistantOnSite,
    technicianOnSite: booking.technicianOnSite,
    commuteReimbursementCents: booking.commuteReimbursementCents,
    accommodationReimbursementCents: booking.accommodationReimbursementCents,
  };
}

export function toBaselineJson(t: NegotiableTerms): BaselineTermsJson {
  return {
    hourlyRate: t.hourlyRate,
    startAt: t.startAt.toISOString(),
    endAt: t.endAt.toISOString(),
    assistantOnSite: t.assistantOnSite,
    technicianOnSite: t.technicianOnSite,
    commuteReimbursementCents: t.commuteReimbursementCents,
    accommodationReimbursementCents: t.accommodationReimbursementCents,
  };
}

export function fromBaselineJson(json: Prisma.JsonValue): NegotiableTerms {
  const j = json as unknown as BaselineTermsJson;
  return {
    hourlyRate: Number(j.hourlyRate),
    startAt: new Date(j.startAt),
    endAt: new Date(j.endAt),
    assistantOnSite: Boolean(j.assistantOnSite),
    technicianOnSite: Boolean(j.technicianOnSite),
    commuteReimbursementCents: Number(j.commuteReimbursementCents),
    accommodationReimbursementCents: Number(j.accommodationReimbursementCents),
  };
}

/** Keys the delta set actually changes (present and non-null). */
export function providedKeys(deltas: TermDeltas): TermKey[] {
  return NEGOTIABLE_TERM_KEYS.filter((k) => deltas[k] !== undefined && deltas[k] !== null);
}

export function termValueEquals(key: TermKey, a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (key === "hourlyRate") return Math.round(Number(a) * 100) === Math.round(Number(b) * 100);
  return a === b;
}

/** Baseline overlaid with the deltas = the full proposed term set. */
export function mergeTerms(baseline: NegotiableTerms, deltas: TermDeltas): NegotiableTerms {
  const merged = { ...baseline };
  for (const k of providedKeys(deltas)) {
    (merged as Record<TermKey, unknown>)[k] = deltas[k];
  }
  return merged;
}

/**
 * Field-level problems with a proposal against its baseline:
 *  - at least one term must be proposed;
 *  - no proposed value may equal the baseline (an "unchanged change" is noise —
 *    ADR-017 "no empty requests");
 *  - the merged terms must pass the same rules as a shift (rate > 0, end > start,
 *    cents >= 0) and a moved start must still be in the future.
 * Paths are `changes.<term>` to match the request body.
 */
export function changeRequestIssues(baseline: NegotiableTerms, deltas: TermDeltas, now: Date): ValidationDetail[] {
  const keys = providedKeys(deltas);
  if (keys.length === 0) {
    return [{ path: "changes", message: "Change at least one term to send a request" }];
  }
  const issues: ValidationDetail[] = [];
  for (const k of keys) {
    if (termValueEquals(k, deltas[k], baseline[k])) {
      issues.push({ path: `changes.${k}`, message: "Same as the current value. Change it or leave it out." });
    }
  }
  if (issues.length > 0) return issues;

  const merged = mergeTerms(baseline, deltas);
  const timesChanged = keys.includes("startAt") || keys.includes("endAt");
  return shiftTermIssues({ ...merged, rewardBoostCents: 0 }, now, { requireFutureStart: timesChanged })
    .filter((i) => i.path !== "rewardBoostCents")
    .map((i) => ({ path: `changes.${i.path}`, message: i.message }));
}

export function assertValidChangeRequest(baseline: NegotiableTerms, deltas: TermDeltas, now: Date) {
  const issues = changeRequestIssues(baseline, deltas, now);
  if (issues.length > 0) throw AppError.validation(validationSummary(issues), issues);
}

/** A counter must propose something different from the offer it answers. */
export function assertCounterDiffers(baseline: NegotiableTerms, parent: TermDeltas, counter: TermDeltas) {
  const same = changedNegotiableTerms(mergeTerms(baseline, parent), mergeTerms(baseline, counter)).length === 0;
  if (same) {
    throw AppError.validation("A counter offer must differ from the offer it answers. To agree, accept it instead.", [
      { path: "changes", message: "Same as the offer you are countering. Accept it instead." },
    ]);
  }
}

/** Typed nullable columns for a delta set (null = unchanged). */
export function deltasToColumns(deltas: TermDeltas) {
  return {
    proposedHourlyRate:
      deltas.hourlyRate !== undefined && deltas.hourlyRate !== null
        ? new Prisma.Decimal(deltas.hourlyRate.toFixed(2))
        : null,
    proposedStartAt: deltas.startAt ?? null,
    proposedEndAt: deltas.endAt ?? null,
    proposedAssistantOnSite: deltas.assistantOnSite ?? null,
    proposedTechnicianOnSite: deltas.technicianOnSite ?? null,
    proposedCommuteReimbursementCents: deltas.commuteReimbursementCents ?? null,
    proposedAccommodationReimbursementCents: deltas.accommodationReimbursementCents ?? null,
  };
}

export function deltasFromRow(row: {
  proposedHourlyRate: Prisma.Decimal | null;
  proposedStartAt: Date | null;
  proposedEndAt: Date | null;
  proposedAssistantOnSite: boolean | null;
  proposedTechnicianOnSite: boolean | null;
  proposedCommuteReimbursementCents: number | null;
  proposedAccommodationReimbursementCents: number | null;
}): TermDeltas {
  const d: TermDeltas = {};
  if (row.proposedHourlyRate !== null) d.hourlyRate = Number(row.proposedHourlyRate);
  if (row.proposedStartAt !== null) d.startAt = row.proposedStartAt;
  if (row.proposedEndAt !== null) d.endAt = row.proposedEndAt;
  if (row.proposedAssistantOnSite !== null) d.assistantOnSite = row.proposedAssistantOnSite;
  if (row.proposedTechnicianOnSite !== null) d.technicianOnSite = row.proposedTechnicianOnSite;
  if (row.proposedCommuteReimbursementCents !== null) {
    d.commuteReimbursementCents = row.proposedCommuteReimbursementCents;
  }
  if (row.proposedAccommodationReimbursementCents !== null) {
    d.accommodationReimbursementCents = row.proposedAccommodationReimbursementCents;
  }
  return d;
}

/** Lazy expiry (ADR-017): an OPEN row past expiresAt reads as EXPIRED. */
export function effectiveStatus(
  row: { status: ChangeRequestStatus; expiresAt: Date | null },
  now: Date,
): ChangeRequestStatus {
  if (row.status === "OPEN" && row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  return row.status;
}

export function isLiveOpen(row: { status: ChangeRequestStatus; expiresAt: Date | null }, now: Date): boolean {
  return effectiveStatus(row, now) === "OPEN";
}

export function otherParty(p: ChangeRequestParty): ChangeRequestParty {
  return p === "WORKER" ? "ORGANIZATION" : "WORKER";
}

/** Counter offers still allowed on an application, from all its WORKER_TO_OWNER requests. */
export function countersLeft(requests: { parentRequestId: string | null }[]): number {
  return Math.max(0, MAX_COUNTER_OFFERS - requests.filter((r) => r.parentRequestId !== null).length);
}
