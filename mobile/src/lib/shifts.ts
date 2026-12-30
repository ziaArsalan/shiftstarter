import { formatDate, formatTime, toLocalDateInput, type Shift, type Terms } from "./marketplace";

/** Worked hours of a shift, from its start and end. */
export function shiftHours(t: Pick<Terms, "startAt" | "endAt">): number {
  return Math.max(0, (new Date(t.endAt).getTime() - new Date(t.startAt).getTime()) / 3_600_000);
}

/** Pay before anything else: rate x hours. Boosts are RxRewards, never pay. */
export function shiftPay(t: Pick<Terms, "hourlyRate" | "startAt" | "endAt">): number {
  return Math.round(t.hourlyRate * shiftHours(t) * 100) / 100;
}

const whole = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

/** "$520" for whole dollars, "$517.50" otherwise. */
export function dollars(amount: number): string {
  return Number.isInteger(amount) ? whole.format(amount) : exact.format(amount);
}

export function dollarsFromCents(cents: number): string {
  return dollars(cents / 100);
}

export function rate(t: Pick<Terms, "hourlyRate">): string {
  // The word joiner keeps "/hr" on the same line as the amount.
  return `${dollars(t.hourlyRate)}/\u2060hr`;
}

export function hoursLabel(t: Pick<Terms, "startAt" | "endAt">): string {
  const h = Math.round(shiftHours(t) * 100) / 100;
  return `${h} ${h === 1 ? "hr" : "hrs"}`;
}

/** Cover needed within 24 hours. Same rule as the server's EMERGENCY_HOURS. */
export function isEmergency(s: Pick<Shift, "startAt">, now = new Date()): boolean {
  const ms = new Date(s.startAt).getTime() - now.getTime();
  return ms > 0 && ms <= 24 * 3_600_000;
}

export function dayLabel(iso: string, now = new Date()): string {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = toLocalDateInput(new Date(iso));
  if (day === toLocalDateInput(now)) return "Today";
  if (day === toLocalDateInput(tomorrow)) return "Tomorrow";
  return formatDate(iso);
}

export function timeRange(t: Pick<Terms, "startAt" | "endAt">): string {
  return `${formatTime(t.startAt)} – ${formatTime(t.endAt)}`;
}

/** "Starts in about 4 hours", or null once it is more than a day away or started. */
export function startsIn(iso: string, now = new Date()): string | null {
  const min = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  if (min <= 0 || min > 24 * 60) return null;
  if (min < 60) return `Starts in about ${min} minute${min === 1 ? "" : "s"}`;
  const h = Math.round(min / 60);
  return `Starts in about ${h} hour${h === 1 ? "" : "s"}`;
}

/** Store name for a card: the chain with its branch, or the pharmacy itself. */
export function storeName(s: Pick<Shift, "chain" | "organization" | "location">): string {
  return s.chain ? `${s.chain.name}, ${s.location.name}` : s.organization.name;
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/** Lowercase, no accents or punctuation, so "jean coutu" finds "Jean Coutu" and "ida" finds "I.D.A." */
export function searchKey(v: string): string {
  return v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDayIn(days: number): Date {
  const d = startOfToday();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 0);
  return d;
}

/** This weekend: Saturday to Sunday, or what is left of it when today is one. */
export function weekend(): { from: Date; to: Date } {
  const day = new Date().getDay(); // 0 = Sunday, 6 = Saturday
  const from = startOfToday();
  if (day !== 0 && day !== 6) from.setDate(from.getDate() + (6 - day));
  return { from, to: endOfDayIn(day === 0 ? 0 : 7 - day) };
}
