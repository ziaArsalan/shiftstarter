import type { WorkerRole } from "@shared/lib/types";

/**
 * Hand-written response types for the M3a marketplace API (shifts, applications,
 * change requests, bookings, events, notifications) plus display helpers.
 * Keep in step with server/src/modules/** serializers.
 */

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
  requiredSkills: string[];
  requiredSoftware: string[];
  preferredLanguages: string[];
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

export interface ChangeRequest {
  id: string;
  shiftId: string;
  shiftTitle: string;
  direction: "WORKER_TO_OWNER" | "OWNER_TO_WORKER";
  proposedBy: "WORKER" | "ORGANIZATION";
  status: ChangeRequestStatus;
  applicationId: string | null;
  bookingId: string | null;
  worker: { id: string; fullName: string | null; workerRole: WorkerRole };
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

export interface ChangeRequestDetail {
  request: ChangeRequest;
  chain: ChangeRequest[];
  /** Counter offers still allowed on this application, both sides together. */
  countersLeft: number;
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

export type HoursAction = "CONFIRM_HOURS" | "QUERY_HOURS";
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";

/** Money state of a completed booking. The last three fields are for the pharmacy only. */
export interface BookingPayment {
  confirmBy: string;
  confirmedAt: string | null;
  autoConfirmed: boolean;
  queriedAt: string | null;
  waivedAt: string | null;
  workerCents: number;
  payoutStatus: PaymentStatus | null;
  queryNote?: string | null;
  chargeStatus?: PaymentStatus | null;
  breakdown?: {
    payCents: number;
    reimbursementCents: number;
    boostCents: number;
    platformFeeCents: number;
    taxCents: number;
    totalCents: number;
  };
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
  review: BookingReview;
  unreadMessages: number;
  payment: BookingPayment | null;
  allowedHoursActions: HoursAction[];
  checkedInAt: string | null;
  /** Null when the worker didn't share it. */
  checkInLocation: { latitude: number; longitude: number; accuracyM: number | null } | null;
  completedAt: string | null;
  cancelledAt: string | null;
  baseRewardCents: number;
  totalRewardCents: number;
  shift: Shift;
  worker: {
    id: string;
    fullName: string | null;
    workerRole: WorkerRole;
    email?: string;
    phone?: string | null;
  };
  openChangeRequest: ChangeRequest | null;
  latestChangeRequest: ChangeRequest | null;
  allowedActions: BookingAction[];
  canRequestChange: boolean;
  viewerParties: Array<"WORKER" | "ORGANIZATION">;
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

export interface OrgApplication {
  id: string;
  shiftId: string;
  status: ApplicationStatus;
  coverNote: string | null;
  appliedAt: string;
  decidedAt: string | null;
  worker: {
    id: string;
    fullName: string | null;
    workerRole: WorkerRole;
    yearsExperience: number | null;
    city: string | null;
    state: string | null;
    rating: Rating;
  };
  booking: { id: string } | null;
  hasOpenChangeRequest: boolean;
  openChangeRequest: ChangeRequest | null;
  action: "ASSIGN" | "REVIEW" | null;
}

export interface ShiftEvent {
  id: string;
  type: string;
  actorKind: "WORKER" | "ORG_MEMBER" | "SUPER_ADMIN" | "SYSTEM";
  actor: { id: string; fullName: string | null } | null;
  applicationId: string | null;
  bookingId: string | null;
  changeRequestId: string | null;
  data: Record<string, unknown> | null;
  createdAt: string;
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

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

export function formatMoney(dollars: number): string {
  return money.format(dollars);
}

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

export function hoursBetween(startIso: string, endIso: string): number {
  return Math.round(((new Date(endIso).getTime() - new Date(startIso).getTime()) / 3_600_000) * 10) / 10;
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

/** Human wording for a request's state from the viewer's side. */
export function requestStatusLabel(r: ChangeRequest, viewer: "WORKER" | "ORGANIZATION"): string {
  if (r.status === "OPEN") {
    return r.proposedBy === viewer ? "Waiting for a response" : "Needs your response";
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

/** How often the bell and the open shift list look for news. React Query pauses this in a hidden tab. */
export const LIVE_REFRESH_MS = 15_000;

// ---------------------------------------------------------------------------
// datetime-local helpers (browser local time, minute precision)
// ---------------------------------------------------------------------------

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "" or an unparseable value -> null. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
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

export const ROLE_OPTIONS: Array<{ value: WorkerRole; label: string }> = [
  { value: "PHARMACIST", label: "Pharmacist" },
  { value: "PHARMACY_TECHNICIAN", label: "Pharmacy Technician" },
  { value: "PHARMACY_ASSISTANT", label: "Pharmacy Assistant" },
  { value: "PHARMACY_INTERN", label: "Pharmacy Intern" },
  { value: "PHARMACY_STUDENT", label: "Pharmacy Student" },
];

export type ShiftSort = "SOONEST" | "RATE" | "PAY" | "REWARD" | "NEAREST" | "NEWEST";

export const SORT_OPTIONS: Array<{ value: ShiftSort; label: string }> = [
  { value: "SOONEST", label: "Soonest first" },
  { value: "RATE", label: "Highest rate" },
  { value: "PAY", label: "Highest total pay" },
  { value: "REWARD", label: "Biggest reward" },
  { value: "NEAREST", label: "Nearest" },
  { value: "NEWEST", label: "Newest" },
];

/** Cover needed within 24 hours. Same rule as the server's EMERGENCY_HOURS. */
export function isEmergency(s: { startAt: string }, now = Date.now()): boolean {
  const ms = new Date(s.startAt).getTime() - now;
  return ms > 0 && ms <= 24 * 3_600_000;
}
