/**
 * Hand-written response types for the marketplace API (shifts, applications,
 * change requests, bookings, notifications) plus display and terms helpers.
 * Mirrors client/org/src/lib/marketplace.ts and the server serializers; keep
 * them in step. (client/shared is React-DOM code and is not imported here.)
 */

export type WorkerRole = "PHARMACIST" | "PHARMACY_TECHNICIAN" | "PHARMACY_ASSISTANT" | "PHARMACY_INTERN" | "PHARMACY_STUDENT";

export const WORKER_ROLE_LABELS: Record<WorkerRole, string> = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy Technician",
  PHARMACY_ASSISTANT: "Pharmacy Assistant",
  PHARMACY_INTERN: "Pharmacy Intern",
  PHARMACY_STUDENT: "Pharmacy Student",
};

export const ROLE_OPTIONS = (Object.keys(WORKER_ROLE_LABELS) as WorkerRole[]).map((value) => ({
  value,
  label: WORKER_ROLE_LABELS[value],
}));

export type ShiftStatus = "DRAFT" | "OPEN" | "FILLED" | "CANCELLED" | "COMPLETED";
export type ApplicationStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN" | "VOIDED";
export type ChangeRequestStatus =
  | "OPEN"
  | "ACCEPTED"
  | "DECLINED"
  | "COUNTERED"
  | "WITHDRAWN"
  | "VOIDED"
  | "EXPIRED";
export type BookingStatus = "CONFIRMED" | "CHECKED_IN" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type BookingAction = "CHECK_IN" | "COMPLETE" | "CANCEL";

export interface ChainBrand {
  id: string;
  name: string;
  logoUrl: string | null;
}

export interface PharmacyChain {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
}

/** The negotiable term set (ADR-017). Dates are ISO strings. */
export interface Terms {
  hourlyRate: number;
  startAt: string;
  endAt: string;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
}

export type TermChanges = Partial<Terms>;

export interface Shift extends Terms {
  id: string;
  title: string;
  description: string | null;
  status: ShiftStatus;
  roleRequired: WorkerRole;
  requiredCredentials: string[];
  requiredSkills?: string[];
  requiredSoftware?: string[];
  preferredLanguages?: string[];
  rewardBoostCents: number;
  baseRewardCents: number;
  totalRewardCents: number;
  assignable: boolean;
  distanceKm: number | null;
  chain: ChainBrand | null;
  organization: { id: string; name: string };
  location: {
    id: string;
    name: string;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ShiftSearchResponse {
  shifts: Shift[];
  page: number;
  pageSize: number;
  total: number;
  filters: { role: WorkerRole | "ALL"; radiusKm: number | null; hasOrigin: boolean };
}

export interface ChangeRequest {
  id: string;
  shiftId: string;
  shiftTitle: string;
  direction: "WORKER_TO_OWNER" | "OWNER_TO_WORKER";
  proposedBy: "WORKER" | "ORGANIZATION";
  status: ChangeRequestStatus;
  applicationId: string | null;
  bookingId: string | null;
  note: string | null;
  responseNote: string | null;
  parentRequestId: string | null;
  expiresAt: string | null;
  createdAt: string;
  respondedAt: string | null;
  changedFields: Array<keyof Terms>;
  changes: TermChanges;
  baseline: Terms;
  proposedTerms: Terms;
}

export interface BookingSnapshot {
  id: string;
  shiftId: string;
  applicationId: string;
  workerId: string;
  status: BookingStatus;
  confirmedAt: string;
  agreedHourlyRate: number;
  agreedStartAt: string;
  agreedEndAt: string;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commuteReimbursementCents: number;
  accommodationReimbursementCents: number;
  rewardBoostCents: number;
}

/** Where a completed shift's pay stands (server: payments.rules.ts, workerPayStage). */
export type PayStage =
  | "NOT_TRACKED"
  | "WAITING_HOURS"
  | "IN_REVIEW"
  | "PROCESSING"
  | "RECEIVED"
  | "PAID"
  | "NO_PAYMENT"
  | "REVERSED";

export interface BookingPayment {
  confirmBy: string;
  confirmedAt: string | null;
  autoConfirmed: boolean;
  queriedAt: string | null;
  waivedAt: string | null;
  /** Pay plus reimbursements. */
  workerCents: number;
  /** When the pharmacy's payment arrived, and when the worker's pay was sent. */
  receivedAt: string | null;
  sentAt: string | null;
}

export interface Rating {
  average: number | null;
  count: number;
}

export interface ReviewList extends Rating {
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    createdAt: string;
    bookingId: string;
    shiftTitle: string;
    shiftDate: string;
    from: string;
  }>;
}

/** Ratings of one booking, seen from the viewer's side. */
export interface BookingReview {
  canReview: boolean;
  given: { rating: number; comment: string | null } | null;
  received: { rating: number; comment: string | null } | null;
}

export interface ConversationMessages {
  bookingId: string;
  title: string;
  shiftTitle: string;
  shiftDate: string;
  canSend: boolean;
  messages: Array<{
    id: string;
    body: string;
    mine: boolean;
    senderName: string | null;
    createdAt: string;
    readAt: string | null;
  }>;
}

export interface ConversationSummary {
  bookingId: string;
  title: string;
  shiftTitle: string;
  shiftDate: string;
  lastMessage: { body: string; mine: boolean; createdAt: string };
  unread: number;
}

export interface Booking extends BookingSnapshot {
  /** Missing on a booking saved by an older version of the app. */
  review?: BookingReview;
  unreadMessages?: number;
  /** Null until the shift is completed, or when it was completed with payments off. */
  payment: BookingPayment | null;
  /** Both null until the shift is completed. */
  payStage: PayStage | null;
  reward: { status: "PENDING" | "AVAILABLE" | "REVERSED" | "NONE"; cents: number } | null;
  checkedInAt: string | null;
  /** Null when the worker didn't share it. */
  checkInLocation: { latitude: number; longitude: number; accuracyM: number | null } | null;
  completedAt: string | null;
  cancelledAt: string | null;
  baseRewardCents: number;
  totalRewardCents: number;
  shift: Shift;
  openChangeRequest: ChangeRequest | null;
  latestChangeRequest: ChangeRequest | null;
  allowedActions: BookingAction[];
  canRequestChange: boolean;
}

export interface WorkerApplication {
  id: string;
  shiftId: string;
  status: ApplicationStatus;
  coverNote: string | null;
  appliedAt: string;
  decidedAt: string | null;
  shift: Shift;
  booking: BookingSnapshot | null;
  hasOpenChangeRequest: boolean;
  latestChangeRequest: ChangeRequest | null;
  /** Counter offers still allowed, both sides together. */
  countersLeft: number;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  notifications: AppNotification[];
  unreadCount: number;
  total: number;
  page: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

export function formatCents(cents: number): string {
  return money.format(cents / 100);
}

export function formatRate(rate: number): string {
  return `${money.format(rate)}/h`;
}

const dateFmt = new Intl.DateTimeFormat("en-CA", { weekday: "short", month: "short", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-CA", { hour: "numeric", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("en-CA", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** Ends a sentence with one full stop: times like "5:00 p.m." already have it. */
export function endSentence(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

export function formatDateTime(iso: string): string {
  return dateTimeFmt.format(new Date(iso));
}

/** "Mon, Jan 5 · 9:00 a.m. – 5:00 p.m." (end date shown when it differs). */
export function formatShiftWindow(startIso: string, endIso: string): string {
  const sameDay = new Date(startIso).toDateString() === new Date(endIso).toDateString();
  return sameDay
    ? `${formatDate(startIso)} · ${formatTime(startIso)} – ${formatTime(endIso)}`
    : `${formatDate(startIso)} ${formatTime(startIso)} – ${formatDate(endIso)} ${formatTime(endIso)}`;
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return formatDate(iso);
}

export function credentialLabel(c: string): string {
  return c.replace(/_/g, " ").toLowerCase();
}

/** Labels for each negotiable term, in display order. */
export const TERM_LABELS: Record<keyof Terms, string> = {
  hourlyRate: "Hourly rate",
  startAt: "Start",
  endAt: "End",
  assistantOnSite: "Assistant on site",
  technicianOnSite: "Technician on site",
  commuteReimbursementCents: "Commute reimbursement (round trip)",
  accommodationReimbursementCents: "Accommodation reimbursement",
};

export const TERM_KEYS = Object.keys(TERM_LABELS) as Array<keyof Terms>;

export function formatTermValue(key: keyof Terms, terms: Terms): string {
  switch (key) {
    case "hourlyRate":
      return formatRate(terms.hourlyRate);
    case "startAt":
    case "endAt":
      return formatDateTime(terms[key]);
    case "assistantOnSite":
    case "technicianOnSite":
      return terms[key] ? "Yes" : "No";
    case "commuteReimbursementCents":
    case "accommodationReimbursementCents":
      return terms[key] > 0 ? formatCents(terms[key]) : "Not offered";
  }
}

export function shiftTerms(s: Terms): Terms {
  return {
    hourlyRate: s.hourlyRate,
    startAt: s.startAt,
    endAt: s.endAt,
    assistantOnSite: s.assistantOnSite,
    technicianOnSite: s.technicianOnSite,
    commuteReimbursementCents: s.commuteReimbursementCents,
    accommodationReimbursementCents: s.accommodationReimbursementCents,
  };
}

export function bookingTerms(b: BookingSnapshot): Terms {
  return {
    hourlyRate: b.agreedHourlyRate,
    startAt: b.agreedStartAt,
    endAt: b.agreedEndAt,
    assistantOnSite: b.assistantOnSite,
    technicianOnSite: b.technicianOnSite,
    commuteReimbursementCents: b.commuteReimbursementCents,
    accommodationReimbursementCents: b.accommodationReimbursementCents,
  };
}

/** Human wording for a request's state from the worker's side (matches the web). */
export function requestStatusLabel(r: ChangeRequest): string {
  if (r.status === "OPEN") {
    return r.proposedBy === "WORKER" ? "Waiting for a response" : "Needs your response";
  }
  const words: Record<ChangeRequestStatus, string> = {
    OPEN: "Open",
    ACCEPTED: "Accepted",
    DECLINED: "Declined",
    COUNTERED: "Countered",
    WITHDRAWN: "Withdrawn",
    VOIDED: "Closed (shift filled or changed)",
    EXPIRED: "Expired",
  };
  return words[r.status];
}

// ---------------------------------------------------------------------------
// Local date/time text inputs (no native picker dependency in M3)
// ---------------------------------------------------------------------------

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** ISO -> "YYYY-MM-DD HH:MM" in device local time. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Date -> "YYYY-MM-DD" in device local time. */
export function toLocalDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildLocalDate(y: number, mo: number, d: number, h: number, mi: number): Date | null {
  const date = new Date(y, mo - 1, d, h, mi);
  const valid =
    date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d &&
    date.getHours() === h &&
    date.getMinutes() === mi;
  return valid ? date : null;
}

/** "YYYY-MM-DD HH:MM" (local) -> ISO string; blank or invalid -> null. Parsed by hand, not by Date(). */
export function fromLocalInput(value: string): string | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const date = buildLocalDate(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
  return date ? date.toISOString() : null;
}

/** "YYYY-MM-DD" (local) at the given time of day -> Date; blank or invalid -> null. */
export function parseLocalDate(value: string, endOfDay = false): Date | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim());
  if (!m) return null;
  const date = buildLocalDate(Number(m[1]), Number(m[2]), Number(m[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0);
  if (date && endOfDay) date.setSeconds(59);
  return date;
}

/** "12.50" -> 1250; "" -> 0; invalid -> null. */
export function dollarsToCents(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function centsToDollarsInput(cents: number): string {
  return cents > 0 ? (cents / 100).toFixed(2) : "";
}

// ---------------------------------------------------------------------------
// Terms form + diff (same rule as client/org/src/features/changeRequests/terms.ts)
// ---------------------------------------------------------------------------

export interface TermsForm {
  hourlyRate: string;
  startAt: string; // "YYYY-MM-DD HH:MM"
  endAt: string;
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

export interface TermsDiffResult {
  /** Only the terms that differ from the baseline (what the API receives as `changes`). */
  changes: TermChanges;
  /** Field -> problem, for inputs that can't be parsed or break a basic rule. */
  errors: Partial<Record<keyof TermsForm, string>>;
}

/**
 * Compare the form to the baseline. Times compare at minute precision in local
 * time, so an untouched (or re-typed "9:00" vs "09:00") time never counts as a
 * change. A key is sent only when it differs — the server rejects an empty or
 * no-op change set, and Submit stays disabled until something differs.
 */
export function diffTerms(against: Terms, form: TermsForm): TermsDiffResult {
  const changes: TermChanges = {};
  const errors: TermsDiffResult["errors"] = {};

  const rate = Number(form.hourlyRate);
  if (form.hourlyRate.trim() === "" || !Number.isFinite(rate) || rate <= 0) {
    errors.hourlyRate = "Enter a rate above $0";
  } else if (Math.round(rate * 100) !== Math.round(against.hourlyRate * 100)) {
    changes.hourlyRate = Math.round(rate * 100) / 100;
  }

  const startIso = fromLocalInput(form.startAt);
  const endIso = fromLocalInput(form.endAt);
  if (!startIso) errors.startAt = "Use the format YYYY-MM-DD HH:MM";
  if (!endIso) errors.endAt = "Use the format YYYY-MM-DD HH:MM";
  if (startIso && toLocalInput(startIso) !== toLocalInput(against.startAt)) changes.startAt = startIso;
  if (endIso && toLocalInput(endIso) !== toLocalInput(against.endAt)) changes.endAt = endIso;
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

// ---------------------------------------------------------------------------
// Notifications -> where to go in the app
// ---------------------------------------------------------------------------

export type NotificationTarget =
  | { kind: "booking"; bookingId: string }
  | { kind: "messages"; bookingId: string }
  | { kind: "support" }
  | { kind: "wallet" }
  | { kind: "earnings" }
  | { kind: "applications" }
  | { kind: "shift"; shiftId: string }
  | { kind: "registration" }
  | { kind: "none" };

/** Where a worker's notification opens. */
export function notificationTarget(n: AppNotification): NotificationTarget {
  if (n.type.startsWith("REGISTRATION_")) return { kind: "registration" };
  const d = n.data ?? {};
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  if (n.type.startsWith("DISPUTE_")) return { kind: "support" };
  if (n.type.startsWith("REDEMPTION_") || n.type.startsWith("REWARD_")) return { kind: "wallet" };
  if (n.type === "PAYOUT_SETUP_NEEDED") return { kind: "earnings" };
  const bookingId = str("bookingId");
  if (bookingId && n.type === "MESSAGE_RECEIVED") return { kind: "messages", bookingId };
  if (bookingId) return { kind: "booking", bookingId };
  if (str("applicationId") || str("changeRequestId")) return { kind: "applications" };
  const shiftId = str("shiftId");
  if (shiftId) return { kind: "shift", shiftId };
  return { kind: "none" };
}

export type ShiftSort = "SOONEST" | "RATE" | "PAY" | "REWARD" | "NEAREST" | "NEWEST";

export const SORT_OPTIONS: Array<{ value: ShiftSort; label: string }> = [
  { value: "SOONEST", label: "Soonest first" },
  { value: "RATE", label: "Highest rate" },
  { value: "PAY", label: "Highest total pay" },
  { value: "REWARD", label: "Biggest reward" },
  { value: "NEAREST", label: "Nearest" },
  { value: "NEWEST", label: "Newest" },
];
