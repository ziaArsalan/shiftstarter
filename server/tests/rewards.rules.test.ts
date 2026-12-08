import { describe, expect, it } from "vitest";
import {
  availableCents,
  minRedeemCents,
  plannedShiftRewardLines,
  redemptionProblem,
} from "../src/modules/rewards/rewards.rules.js";
import { DEFAULT_REWARD_POLICY } from "../src/modules/rewards/rewards.policy.js";

const policy = { ...DEFAULT_REWARD_POLICY };

describe("plannedShiftRewardLines", () => {
  it("worker EARN + BOOST (from the booking) + owner EARN to the organization", () => {
    expect(plannedShiftRewardLines(policy, { rewardBoostCents: 1500 })).toEqual([
      { holder: "WORKER", type: "EARN", amountCents: 500 },
      { holder: "WORKER", type: "BOOST", amountCents: 1500 },
      { holder: "ORGANIZATION", type: "EARN", amountCents: 1000 },
    ]);
  });

  it("no BOOST line when the booking has no boost", () => {
    expect(plannedShiftRewardLines(policy, { rewardBoostCents: 0 }).map((l) => l.type)).toEqual(["EARN", "EARN"]);
  });

  it("skips zero-amount policy lines", () => {
    expect(plannedShiftRewardLines({ workerEarnCents: 0, ownerEarnCents: 0 }, { rewardBoostCents: 0 })).toEqual([]);
  });
});

describe("redemption rules", () => {
  it("minimums: worker $50, organization $100", () => {
    expect(minRedeemCents(policy, "WORKER")).toBe(5000);
    expect(minRedeemCents(policy, "ORGANIZATION")).toBe(10000);
  });

  it("refuses below the minimum, at a negative balance, and while a request is open", () => {
    expect(redemptionProblem({ balanceCents: 4999, hasOpenRequest: false, minCents: 5000 })).toMatch(/at least \$50\.00/);
    expect(redemptionProblem({ balanceCents: -100, hasOpenRequest: false, minCents: 5000 })).not.toBeNull();
    expect(redemptionProblem({ balanceCents: 9000, hasOpenRequest: true, minCents: 5000 })).toMatch(/already have/);
    expect(redemptionProblem({ balanceCents: 5000, hasOpenRequest: false, minCents: 5000 })).toBeNull();
  });

  it("available = balance - held", () => {
    expect(availableCents(8000, 8000)).toBe(0);
    expect(availableCents(-1500, 0)).toBe(-1500);
  });
});
