import { describe, expect, it } from "vitest";
import { AppError } from "../src/lib/errors.js";
import {
  assertValidShiftTerms,
  changedNegotiableTerms,
  isAssignable,
  isCancellable,
  isEditable,
  MAX_CENTS,
  resolveChain,
  shiftTermIssues,
  totalRewardCents,
  type ShiftTermsForValidation,
} from "../src/modules/shifts/shifts.rules.js";
import { createShiftSchema, searchShiftsQuery, updateShiftSchema } from "../src/modules/shifts/shifts.schemas.js";

const NOW = new Date("2027-01-10T12:00:00Z");
const HOUR = 3_600_000;

function terms(overrides: Partial<ShiftTermsForValidation> = {}): ShiftTermsForValidation {
  return {
    hourlyRate: 65,
    startAt: new Date(NOW.getTime() + 24 * HOUR),
    endAt: new Date(NOW.getTime() + 32 * HOUR),
    assistantOnSite: false,
    technicianOnSite: true,
    commuteReimbursementCents: 0,
    accommodationReimbursementCents: 0,
    rewardBoostCents: 0,
    ...overrides,
  };
}

const paths = (t: ShiftTermsForValidation, requireFutureStart = true) =>
  shiftTermIssues(t, NOW, { requireFutureStart }).map((i) => i.path);

describe("shiftTermIssues", () => {
  it("accepts valid terms", () => {
    expect(paths(terms())).toEqual([]);
  });

  it("requires endAt > startAt (equal is rejected)", () => {
    const start = new Date(NOW.getTime() + 24 * HOUR);
    expect(paths(terms({ startAt: start, endAt: start }))).toContain("endAt");
    expect(paths(terms({ startAt: start, endAt: new Date(start.getTime() - 1) }))).toContain("endAt");
  });

  it("requires a future start when asked", () => {
    const past = terms({ startAt: new Date(NOW.getTime() - HOUR), endAt: new Date(NOW.getTime() + HOUR) });
    expect(paths(past, true)).toEqual(["startAt"]);
    expect(paths(past, false)).toEqual([]);
    const exactlyNow = terms({ startAt: NOW, endAt: new Date(NOW.getTime() + HOUR) });
    expect(paths(exactlyNow, true)).toEqual(["startAt"]);
  });

  it("requires rate > 0", () => {
    expect(paths(terms({ hourlyRate: 0 }))).toEqual(["hourlyRate"]);
    expect(paths(terms({ hourlyRate: -5 }))).toEqual(["hourlyRate"]);
    expect(paths(terms({ hourlyRate: Number.NaN }))).toEqual(["hourlyRate"]);
    expect(paths(terms({ hourlyRate: 0.01 }))).toEqual([]);
  });

  it("requires whole, non-negative cents", () => {
    expect(paths(terms({ commuteReimbursementCents: -1 }))).toEqual(["commuteReimbursementCents"]);
    expect(paths(terms({ accommodationReimbursementCents: 1.5 }))).toEqual([
      "accommodationReimbursementCents",
    ]);
    expect(paths(terms({ rewardBoostCents: -100 }))).toEqual(["rewardBoostCents"]);
    expect(paths(terms({ rewardBoostCents: MAX_CENTS + 1 }))).toEqual(["rewardBoostCents"]);
    expect(paths(terms({ commuteReimbursementCents: 0, rewardBoostCents: 2500 }))).toEqual([]);
  });

  it("reports invalid dates without crashing", () => {
    expect(paths(terms({ startAt: new Date("nope") }))).toContain("startAt");
  });
});

describe("assertValidShiftTerms", () => {
  it("throws a 422 AppError with field details", () => {
    try {
      assertValidShiftTerms(terms({ hourlyRate: 0, commuteReimbursementCents: -1 }), NOW, {
        requireFutureStart: true,
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const e = err as AppError;
      expect(e.status).toBe(422);
      expect(e.message).toMatch(/^Validation failed: hourlyRate/);
      expect((e.details as Array<{ path: string }>).map((d) => d.path)).toEqual([
        "hourlyRate",
        "commuteReimbursementCents",
      ]);
    }
  });

  it("does not throw for valid terms", () => {
    expect(() => assertValidShiftTerms(terms(), NOW, { requireFutureStart: true })).not.toThrow();
  });
});

describe("changedNegotiableTerms", () => {
  it("is empty when nothing negotiable changed", () => {
    const t = terms();
    expect(changedNegotiableTerms(t, { ...t, startAt: new Date(t.startAt.getTime()) })).toEqual([]);
  });

  it("ignores the reward boost (not negotiable)", () => {
    const t = terms();
    expect(changedNegotiableTerms(t, { ...t, rewardBoostCents: 999 } as ShiftTermsForValidation)).toEqual([]);
  });

  it("lists each changed negotiable field", () => {
    const t = terms();
    const after = {
      ...t,
      hourlyRate: 70,
      endAt: new Date(t.endAt.getTime() + HOUR),
      assistantOnSite: true,
      accommodationReimbursementCents: 5000,
    };
    expect(changedNegotiableTerms(t, after)).toEqual([
      "hourlyRate",
      "endAt",
      "assistantOnSite",
      "accommodationReimbursementCents",
    ]);
  });

  it("compares rates at cent precision", () => {
    const t = terms({ hourlyRate: 65 });
    expect(changedNegotiableTerms(t, { ...t, hourlyRate: 65.0000001 })).toEqual([]);
    expect(changedNegotiableTerms(t, { ...t, hourlyRate: 65.01 })).toEqual(["hourlyRate"]);
  });
});

describe("status predicates", () => {
  const future = new Date(NOW.getTime() + HOUR);
  const past = new Date(NOW.getTime() - HOUR);

  it("assignable = OPEN and not started", () => {
    expect(isAssignable({ status: "OPEN", startAt: future }, NOW)).toBe(true);
    expect(isAssignable({ status: "OPEN", startAt: past }, NOW)).toBe(false);
    expect(isAssignable({ status: "OPEN", startAt: NOW }, NOW)).toBe(false);
    for (const status of ["DRAFT", "FILLED", "CANCELLED", "COMPLETED"]) {
      expect(isAssignable({ status, startAt: future }, NOW)).toBe(false);
    }
  });

  it("only DRAFT and OPEN are editable / cancellable", () => {
    for (const s of ["DRAFT", "OPEN"]) {
      expect(isEditable(s)).toBe(true);
      expect(isCancellable(s)).toBe(true);
    }
    for (const s of ["FILLED", "CANCELLED", "COMPLETED"]) {
      expect(isEditable(s)).toBe(false);
      expect(isCancellable(s)).toBe(false);
    }
  });
});

describe("branding + reward", () => {
  const orgChain = { id: "c1", name: "Org Chain", logoUrl: "https://x/org.png" };
  const locChain = { id: "c2", name: "Loc Chain", logoUrl: null };

  it("location chain overrides org chain, else org chain, else none", () => {
    expect(resolveChain(locChain, orgChain)).toEqual(locChain);
    expect(resolveChain(null, orgChain)).toEqual(orgChain);
    expect(resolveChain(null, null)).toBeNull();
  });

  it("total reward = base + boost", () => {
    expect(totalRewardCents(500, 0)).toBe(500);
    expect(totalRewardCents(500, 1500)).toBe(2000);
  });
});

describe("input schemas", () => {
  const valid = {
    locationId: "loc_1",
    title: "Weekend pharmacist",
    roleRequired: "PHARMACIST",
    startAt: "2027-02-01T13:00:00Z",
    endAt: "2027-02-01T21:00:00Z",
    hourlyRate: 65,
  };

  it("applies defaults and strips slots (Q-Z1)", () => {
    const parsed = createShiftSchema.parse({ ...valid, slots: 3 });
    expect(parsed).not.toHaveProperty("slots");
    expect(parsed.publish).toBe(false);
    expect(parsed.commuteReimbursementCents).toBe(0);
    expect(parsed.startAt).toBeInstanceOf(Date);
  });

  it("rejects rate <= 0 and negative cents", () => {
    expect(createShiftSchema.safeParse({ ...valid, hourlyRate: 0 }).success).toBe(false);
    expect(createShiftSchema.safeParse({ ...valid, rewardBoostCents: -1 }).success).toBe(false);
    expect(createShiftSchema.safeParse({ ...valid, commuteReimbursementCents: 10.5 }).success).toBe(false);
  });

  it("rejects dates without a timezone offset", () => {
    expect(createShiftSchema.safeParse({ ...valid, startAt: "2027-02-01T13:00:00" }).success).toBe(false);
  });

  it("update schema strips slots", () => {
    expect(updateShiftSchema.parse({ slots: 2 })).toEqual({});
  });

  it("search query coerces strings and checks the date range", () => {
    const q = searchShiftsQuery.parse({ minRate: "50", radiusKm: "25", fitsMyAvailability: "true" });
    expect(q).toMatchObject({ minRate: 50, radiusKm: 25, fitsMyAvailability: true, page: 1, pageSize: 20 });
    expect(
      searchShiftsQuery.safeParse({ from: "2027-02-02T00:00:00Z", to: "2027-02-01T00:00:00Z" }).success,
    ).toBe(false);
    expect(searchShiftsQuery.safeParse({ role: "ALL" }).success).toBe(true);
    expect(searchShiftsQuery.safeParse({ radiusKm: "0" }).success).toBe(false);
  });
});
