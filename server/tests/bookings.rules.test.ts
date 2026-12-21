import { describe, expect, it } from "vitest";
import {
  allowedActions,
  canRequestChange,
  CHECK_IN_OPENS_MINUTES_BEFORE_START,
  transitionProblem,
  type BookingParty,
} from "../src/modules/bookings/bookings.rules.js";

const MIN = 60_000;
const now = new Date("2027-01-10T12:00:00Z");
const at = (minutesFromNow: number) => new Date(now.getTime() + minutesFromNow * MIN);
const parties = (...p: BookingParty[]) => new Set<BookingParty>(p);

describe("booking transition rules", () => {
  it("check-in opens a fixed window before the agreed start", () => {
    const early = { status: "CONFIRMED" as const, agreedStartAt: at(CHECK_IN_OPENS_MINUTES_BEFORE_START + 1) };
    const inWindow = { status: "CONFIRMED" as const, agreedStartAt: at(CHECK_IN_OPENS_MINUTES_BEFORE_START - 1) };
    expect(transitionProblem("CHECK_IN", early, now)).toMatch(/Check-in opens/);
    expect(transitionProblem("CHECK_IN", inWindow, now)).toBeNull();
    // Late check-in after the start is still allowed.
    expect(transitionProblem("CHECK_IN", { status: "CONFIRMED", agreedStartAt: at(-30) }, now)).toBeNull();
  });

  it("complete needs a check-in and a started shift", () => {
    expect(transitionProblem("COMPLETE", { status: "CONFIRMED", agreedStartAt: at(-60) }, now)).toMatch(
      /not checked in/,
    );
    expect(transitionProblem("COMPLETE", { status: "CHECKED_IN", agreedStartAt: at(30) }, now)).toMatch(
      /not started/,
    );
    expect(transitionProblem("COMPLETE", { status: "CHECKED_IN", agreedStartAt: at(-60) }, now)).toBeNull();
  });

  it("cancel only before start and before check-in", () => {
    expect(transitionProblem("CANCEL", { status: "CONFIRMED", agreedStartAt: at(120) }, now)).toBeNull();
    expect(transitionProblem("CANCEL", { status: "CONFIRMED", agreedStartAt: at(-1) }, now)).toMatch(
      /already started/,
    );
    expect(transitionProblem("CANCEL", { status: "CHECKED_IN", agreedStartAt: at(120) }, now)).toMatch(
      /checked in/,
    );
  });

  it("terminal states refuse everything", () => {
    for (const status of ["COMPLETED", "CANCELLED", "NO_SHOW"] as const) {
      const b = { status, agreedStartAt: at(-60) };
      expect(transitionProblem("CHECK_IN", b, now)).not.toBeNull();
      expect(transitionProblem("COMPLETE", b, now)).not.toBeNull();
      expect(transitionProblem("CANCEL", b, now)).not.toBeNull();
    }
  });

  it("allowed actions depend on the party", () => {
    const confirmedSoon = { status: "CONFIRMED" as const, agreedStartAt: at(30) };
    expect(allowedActions(parties("WORKER"), confirmedSoon, now)).toEqual(["CHECK_IN", "CANCEL"]);
    // The org can't check a worker in.
    expect(allowedActions(parties("ORGANIZATION"), confirmedSoon, now)).toEqual(["CANCEL"]);
    const checkedIn = { status: "CHECKED_IN" as const, agreedStartAt: at(-30) };
    expect(allowedActions(parties("ORGANIZATION"), checkedIn, now)).toEqual(["COMPLETE"]);
    expect(allowedActions(parties("WORKER"), checkedIn, now)).toEqual(["COMPLETE"]);
  });

  it("change requests only on a confirmed, not-started booking", () => {
    expect(canRequestChange({ status: "CONFIRMED", agreedStartAt: at(10) }, now)).toBe(true);
    expect(canRequestChange({ status: "CONFIRMED", agreedStartAt: at(-10) }, now)).toBe(false);
    expect(canRequestChange({ status: "CHECKED_IN", agreedStartAt: at(10) }, now)).toBe(false);
  });
});
