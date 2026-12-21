import type { BookingStatus } from "@prisma/client";

/**
 * Pure booking-lifecycle rules (no DB), shared by the service and unit tests.
 *
 *   CONFIRMED --CHECK_IN--> CHECKED_IN --COMPLETE--> COMPLETED
 *   CONFIRMED --CANCEL----> CANCELLED
 *
 * Who may do what (ARCHITECTURE §4.5 "Manage bookings (org side)" = OWNER/MANAGER):
 *   CHECK_IN  — the booked worker only (they are the one on site);
 *   COMPLETE  — the booked worker (ADR-015: "COMPLETED by the pharmacist") or
 *               an org OWNER/MANAGER;
 *   CANCEL    — the booked worker or an org OWNER/MANAGER, before the shift starts.
 * The service maps a wrong party to 403 and a wrong state/time to 409.
 */

export type BookingAction = "CHECK_IN" | "COMPLETE" | "CANCEL";
export type BookingParty = "WORKER" | "ORGANIZATION";

/** Check-in opens this many minutes before the agreed start. */
export const CHECK_IN_OPENS_MINUTES_BEFORE_START = 60;

export const ACTION_PARTIES: Record<BookingAction, readonly BookingParty[]> = {
  CHECK_IN: ["WORKER"],
  COMPLETE: ["WORKER", "ORGANIZATION"],
  CANCEL: ["WORKER", "ORGANIZATION"],
};

export const ACTION_TARGET: Record<BookingAction, BookingStatus> = {
  CHECK_IN: "CHECKED_IN",
  COMPLETE: "COMPLETED",
  CANCEL: "CANCELLED",
};

/** Status a booking must be in for `action`. */
export const ACTION_FROM: Record<BookingAction, BookingStatus> = {
  CHECK_IN: "CONFIRMED",
  COMPLETE: "CHECKED_IN",
  CANCEL: "CONFIRMED",
};

export interface BookingState {
  status: BookingStatus;
  agreedStartAt: Date;
}

const STATUS_WORDS: Record<BookingStatus, string> = {
  CONFIRMED: "confirmed",
  CHECKED_IN: "checked in",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
  NO_SHOW: "marked as a no-show",
};

/** Plain-words reason `action` can't happen now, or null when it can. Party is checked separately. */
export function transitionProblem(action: BookingAction, b: BookingState, now: Date): string | null {
  if (b.status !== ACTION_FROM[action]) {
    if (action === "COMPLETE" && b.status === "CONFIRMED") {
      return "The worker has not checked in yet. Check in before completing the shift.";
    }
    if (action === "CANCEL" && b.status === "CHECKED_IN") {
      return "The worker has already checked in, so this booking can no longer be cancelled.";
    }
    return `This booking is ${STATUS_WORDS[b.status]}.`;
  }
  const start = b.agreedStartAt.getTime();
  switch (action) {
    case "CHECK_IN":
      if (now.getTime() < start - CHECK_IN_OPENS_MINUTES_BEFORE_START * 60_000) {
        return `Check-in opens ${CHECK_IN_OPENS_MINUTES_BEFORE_START} minutes before the shift starts.`;
      }
      return null;
    case "COMPLETE":
      if (now.getTime() < start) return "The shift has not started yet, so it can't be completed.";
      return null;
    case "CANCEL":
      if (now.getTime() >= start) return "The shift has already started, so the booking can no longer be cancelled.";
      return null;
  }
}

/** Actions `parties` may take right now (drives the UI buttons; the API re-checks). */
export function allowedActions(parties: ReadonlySet<BookingParty>, b: BookingState, now: Date): BookingAction[] {
  return (Object.keys(ACTION_PARTIES) as BookingAction[]).filter(
    (a) => ACTION_PARTIES[a].some((p) => parties.has(p)) && transitionProblem(a, b, now) === null,
  );
}

/** A change request can be raised on a booking that is CONFIRMED and not started (ADR-017). */
export function canRequestChange(b: BookingState, now: Date): boolean {
  return b.status === "CONFIRMED" && b.agreedStartAt.getTime() > now.getTime();
}
