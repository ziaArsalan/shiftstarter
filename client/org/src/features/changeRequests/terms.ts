import {
  centsToDollarsInput,
  dollarsToCents,
  fromLocalInput,
  TERM_KEYS,
  toLocalInput,
  type TermChanges,
  type Terms,
} from "../../lib/marketplace";

/** Form state for the terms editor (inputs are strings; toggles are booleans). */
export interface TermsForm {
  hourlyRate: string;
  startAt: string; // datetime-local
  endAt: string; // datetime-local
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commute: string; // dollars
  accommodation: string; // dollars
}

export function termsToForm(t: Terms): TermsForm {
  return {
    hourlyRate: String(t.hourlyRate),
    startAt: toLocalInput(t.startAt),
    endAt: toLocalInput(t.endAt),
    assistantOnSite: t.assistantOnSite,
    technicianOnSite: t.technicianOnSite,
    commute: centsToDollarsInput(t.commuteReimbursementCents),
    accommodation: centsToDollarsInput(t.accommodationReimbursementCents),
  };
}

export interface TermsDiff {
  /** Only the terms that differ from `against` (what the API receives as `changes`). */
  changes: TermChanges;
  /** Field -> problem, for inputs that can't be parsed or break a basic rule. */
  errors: Partial<Record<keyof TermsForm, string>>;
}

/**
 * Compare the form to `against` (the baseline / posted terms). Dates compare at
 * minute precision in local time (what the input can express), so re-saving an
 * untouched time never counts as a change. Mirrors the server rule: a key is
 * sent only when it differs.
 */
export function diffTerms(against: Terms, form: TermsForm): TermsDiff {
  const changes: TermChanges = {};
  const errors: TermsDiff["errors"] = {};

  const rate = Number(form.hourlyRate);
  if (form.hourlyRate.trim() === "" || !Number.isFinite(rate) || rate <= 0) {
    errors.hourlyRate = "Enter a rate above $0";
  } else if (Math.round(rate * 100) !== Math.round(against.hourlyRate * 100)) {
    changes.hourlyRate = Math.round(rate * 100) / 100;
  }

  const startIso = fromLocalInput(form.startAt);
  const endIso = fromLocalInput(form.endAt);
  if (!startIso) errors.startAt = "Pick a start time";
  if (!endIso) errors.endAt = "Pick an end time";
  if (startIso && form.startAt !== toLocalInput(against.startAt)) changes.startAt = startIso;
  if (endIso && form.endAt !== toLocalInput(against.endAt)) changes.endAt = endIso;
  if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
    errors.endAt = "End must be after start";
  }

  if (form.assistantOnSite !== against.assistantOnSite) changes.assistantOnSite = form.assistantOnSite;
  if (form.technicianOnSite !== against.technicianOnSite) changes.technicianOnSite = form.technicianOnSite;

  const commute = dollarsToCents(form.commute);
  if (commute === null) errors.commute = "Enter an amount of $0 or more";
  else if (commute !== against.commuteReimbursementCents) changes.commuteReimbursementCents = commute;

  const accommodation = dollarsToCents(form.accommodation);
  if (accommodation === null) errors.accommodation = "Enter an amount of $0 or more";
  else if (accommodation !== against.accommodationReimbursementCents) {
    changes.accommodationReimbursementCents = accommodation;
  }

  return { changes, errors };
}

export function changeCount(changes: TermChanges): number {
  return TERM_KEYS.filter((k) => changes[k] !== undefined).length;
}

/** Overlay `changes` on `base` (what the terms would be if accepted). */
export function applyChanges(base: Terms, changes: TermChanges): Terms {
  return { ...base, ...Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined)) };
}
