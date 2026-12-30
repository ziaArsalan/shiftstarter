import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  assertCounterDiffers,
  changeRequestIssues,
  countersLeft,
  deltasFromRow,
  deltasToColumns,
  effectiveStatus,
  fromBaselineJson,
  mergeTerms,
  providedKeys,
  toBaselineJson,
} from "../src/modules/changeRequests/changeRequests.rules.js";
import { termChangesSchema } from "../src/modules/changeRequests/changeRequests.schemas.js";
import type { NegotiableTerms } from "../src/modules/shifts/shifts.rules.js";

const NOW = new Date("2027-01-10T12:00:00Z");
const HOUR = 3_600_000;

const baseline: NegotiableTerms = {
  hourlyRate: 60,
  startAt: new Date(NOW.getTime() + 24 * HOUR),
  endAt: new Date(NOW.getTime() + 32 * HOUR),
  assistantOnSite: false,
  technicianOnSite: true,
  commuteReimbursementCents: 0,
  accommodationReimbursementCents: 0,
};

const paths = (d: Parameters<typeof changeRequestIssues>[1]) => changeRequestIssues(baseline, d, NOW).map((i) => i.path);

describe("changeRequestIssues", () => {
  it("requires at least one changed field", () => {
    expect(paths({})).toEqual(["changes"]);
  });

  it("rejects any proposed value equal to the baseline", () => {
    expect(paths({ hourlyRate: 60 })).toEqual(["changes.hourlyRate"]);
    expect(paths({ hourlyRate: 60.001 })).toEqual(["changes.hourlyRate"]); // same to the cent
    expect(paths({ technicianOnSite: true })).toEqual(["changes.technicianOnSite"]);
    expect(paths({ startAt: new Date(baseline.startAt.getTime()) })).toEqual(["changes.startAt"]);
    expect(paths({ hourlyRate: 70, commuteReimbursementCents: 0 })).toEqual(["changes.commuteReimbursementCents"]);
  });

  it("accepts real changes", () => {
    expect(paths({ hourlyRate: 65 })).toEqual([]);
    expect(paths({ assistantOnSite: true, accommodationReimbursementCents: 5000 })).toEqual([]);
  });

  it("validates the merged terms like a shift", () => {
    expect(paths({ endAt: new Date(baseline.startAt.getTime() - HOUR) })).toEqual(["changes.endAt"]);
    expect(paths({ startAt: new Date(NOW.getTime() - HOUR) })).toEqual(["changes.startAt"]);
  });
});

describe("deltas", () => {
  it("merges only provided keys", () => {
    const merged = mergeTerms(baseline, { hourlyRate: 70 });
    expect(merged).toEqual({ ...baseline, hourlyRate: 70 });
    expect(providedKeys({ hourlyRate: 70, assistantOnSite: false })).toEqual(["hourlyRate", "assistantOnSite"]);
  });

  it("round-trips through the typed columns", () => {
    const d = { hourlyRate: 72.5, assistantOnSite: true, commuteReimbursementCents: 1200 };
    const cols = deltasToColumns(d);
    expect(cols.proposedHourlyRate).toBeInstanceOf(Prisma.Decimal);
    expect(cols.proposedStartAt).toBeNull();
    expect(deltasFromRow(cols)).toEqual(d);
  });

  it("round-trips the baseline JSON", () => {
    expect(fromBaselineJson(toBaselineJson(baseline) as unknown as Prisma.JsonValue)).toEqual(baseline);
  });

  it("a counter must differ from the offer it answers", () => {
    expect(() => assertCounterDiffers(baseline, { hourlyRate: 70 }, { hourlyRate: 70 })).toThrow();
    expect(() => assertCounterDiffers(baseline, { hourlyRate: 70 }, { hourlyRate: 65 })).not.toThrow();
  });
});

describe("expiry and rounds", () => {
  it("an OPEN request past expiresAt reads as EXPIRED", () => {
    expect(effectiveStatus({ status: "OPEN", expiresAt: new Date(NOW.getTime() - 1) }, NOW)).toBe("EXPIRED");
    expect(effectiveStatus({ status: "OPEN", expiresAt: NOW }, NOW)).toBe("EXPIRED");
    expect(effectiveStatus({ status: "OPEN", expiresAt: new Date(NOW.getTime() + 1) }, NOW)).toBe("OPEN");
    expect(effectiveStatus({ status: "DECLINED", expiresAt: new Date(NOW.getTime() - 1) }, NOW)).toBe("DECLINED");
  });

  it("allows 3 counter offers per application, not counting the worker's own first requests", () => {
    const root = { parentRequestId: null };
    const counter = { parentRequestId: "x" };
    expect(countersLeft([])).toBe(3);
    expect(countersLeft([root, counter, root, counter])).toBe(1);
    expect(countersLeft([root, counter, counter, counter])).toBe(0);
  });
});

describe("termChangesSchema", () => {
  it("rejects non-negotiable keys such as the reward boost", () => {
    expect(termChangesSchema.safeParse({ rewardBoostCents: 100 }).success).toBe(false);
  });
  it("parses dates and accepts an empty object (the service rejects it with a field error)", () => {
    const parsed = termChangesSchema.parse({ startAt: "2027-01-11T12:00:00Z" });
    expect(parsed.startAt).toBeInstanceOf(Date);
    expect(termChangesSchema.safeParse({}).success).toBe(true);
  });
});
