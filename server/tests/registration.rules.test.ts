import { describe, expect, it } from "vitest";
import {
  canEditIdentity,
  declarationsNeedingReview,
  isRegistrationLocked,
  requiredDeclarationKeys,
  requiredDocuments,
  unansweredDeclarations,
} from "../src/modules/registration/registration.rules.js";

const answers = (values: Record<string, boolean>) =>
  Object.entries(values).map(([questionKey, answer]) => ({ questionKey, answer }));

describe("legal questions", () => {
  it("asks one role-specific question on top of the common three", () => {
    expect(requiredDeclarationKeys("PHARMACIST")).toContain("licence_active");
    expect(requiredDeclarationKeys("PHARMACY_TECHNICIAN")).toContain("licence_active");
    expect(requiredDeclarationKeys("PHARMACY_INTERN")).toContain("licence_active");
    expect(requiredDocuments("PHARMACY_INTERN")).toContain("LICENSE");
    expect(requiredDocuments("PHARMACY_STUDENT")).not.toContain("LICENSE");
    expect(requiredDeclarationKeys("PHARMACY_STUDENT")).toContain("student_enrolled");
    expect(requiredDeclarationKeys("PHARMACY_ASSISTANT")).toContain("assistant_experience");
  });

  it("counts a No as answered", () => {
    const given = answers({ eligible_to_work: true, criminal_conviction: false, liability_insurance: false });
    expect(unansweredDeclarations("PHARMACIST", given)).toEqual(["licence_active"]);
  });

  it("flags a conviction, and never flags having none", () => {
    const base = { eligible_to_work: true, liability_insurance: true, licence_active: true };
    expect(declarationsNeedingReview("PHARMACIST", answers({ ...base, criminal_conviction: false }))).toEqual([]);
    expect(declarationsNeedingReview("PHARMACIST", answers({ ...base, criminal_conviction: true }))).toEqual([
      "criminal_conviction",
    ]);
  });

  it("ignores answers left over from another role", () => {
    expect(declarationsNeedingReview("PHARMACIST", answers({ assistant_experience: false }))).toEqual([]);
  });
});

describe("what can change, by status", () => {
  it("freezes identity details from submission onwards", () => {
    for (const s of ["STARTED", "IN_PROGRESS", "NEEDS_ATTENTION"] as const) expect(canEditIdentity(s)).toBe(true);
    for (const s of ["SUBMITTED", "PENDING_REVIEW", "VERIFIED", "REJECTED", "REVOKED"] as const) {
      expect(canEditIdentity(s)).toBe(false);
    }
  });

  it("locks the registration during review and after approval", () => {
    expect(isRegistrationLocked("PENDING_REVIEW")).toBe(true);
    expect(isRegistrationLocked("VERIFIED")).toBe(true);
    expect(isRegistrationLocked("NEEDS_ATTENTION")).toBe(false);
  });
});
