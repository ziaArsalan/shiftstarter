import { describe, expect, it } from "vitest";
import { withoutStripeIds } from "../src/lib/payments/redact.js";
import { allowedHoursActions, chargeBreakdown, nextChargeRetry } from "../src/modules/payments/payments.rules.js";

const start = new Date("2027-01-04T14:00:00Z");
const terms = (hours: number, rate: string, extra = {}) => ({
  agreedStartAt: start,
  agreedEndAt: new Date(start.getTime() + hours * 3_600_000),
  agreedHourlyRate: rate,
  commuteReimbursementCents: 0,
  accommodationReimbursementCents: 0,
  rewardBoostCents: 0,
  ...extra,
});

describe("chargeBreakdown", () => {
  it("matches the plan's example: 8 h at $65 with a $10 boost is $595, worker gets $520", () => {
    expect(chargeBreakdown(terms(8, "65.00", { rewardBoostCents: 1000 }))).toEqual({
      payCents: 52_000,
      reimbursementCents: 0,
      boostCents: 1000,
      platformFeeCents: 6500,
      taxCents: 0,
      totalCents: 59_500,
      workerCents: 52_000,
    });
  });

  it("passes reimbursements to the worker and rounds part hours to the cent", () => {
    const b = chargeBreakdown(
      terms(7 + 20 / 60, "61.55", { commuteReimbursementCents: 2500, accommodationReimbursementCents: 9900 }),
    );
    expect(b.payCents).toBe(45_137); // 7.3333 h x $61.55
    expect(b.workerCents).toBe(45_137 + 12_400);
    expect(b.totalCents).toBe(45_137 + 12_400 + 6155);
  });
});

it("retries a failed charge twice, then waits for the owner", () => {
  expect(nextChargeRetry(1, start)?.toISOString()).toBe("2027-01-05T14:00:00.000Z");
  expect(nextChargeRetry(2, start)?.toISOString()).toBe("2027-01-07T14:00:00.000Z");
  expect(nextChargeRetry(3, start)).toBeNull();
});

it("keeps Stripe ids out of API responses, at any depth", () => {
  const row = { name: "A", stripeCustomerId: "cus", list: [{ stripeAccountId: "acct", payoutsReady: true }] };
  expect(JSON.parse(JSON.stringify(row, withoutStripeIds))).toEqual({ name: "A", list: [{ payoutsReady: true }] });
});

it("offers hours actions only to the pharmacy, only while hours are open", () => {
  const open = { status: "COMPLETED", hoursConfirmBy: start, hoursConfirmedAt: null, hoursQueriedAt: null, hoursWaivedAt: null };
  expect(allowedHoursActions(true, open)).toEqual(["CONFIRM_HOURS", "QUERY_HOURS"]);
  expect(allowedHoursActions(false, open)).toEqual([]);
  expect(allowedHoursActions(true, { ...open, hoursQueriedAt: start })).toEqual(["CONFIRM_HOURS"]);
  expect(allowedHoursActions(true, { ...open, hoursConfirmedAt: start })).toEqual([]);
  // Completed before payments were switched on: never charged.
  expect(allowedHoursActions(true, { ...open, hoursConfirmBy: null })).toEqual([]);
});
