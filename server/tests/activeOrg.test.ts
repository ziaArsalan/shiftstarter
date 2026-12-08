import { describe, expect, it } from "vitest";
import type { Membership } from "@prisma/client";
import { selectActiveMembership } from "../src/lib/activeOrg.js";

function membership(organizationId: string, role: "OWNER" | "MANAGER"): Membership {
  return {
    id: `m-${organizationId}`,
    organizationId,
    profileId: "00000000-0000-0000-0000-000000000001",
    role,
    status: "ACTIVE",
    invitedEmail: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

// Oldest first, as middleware/auth.ts loads them: owns org-a, manages org-b.
const memberships = [membership("org-a", "OWNER"), membership("org-b", "MANAGER")];

describe("selectActiveMembership", () => {
  it("defaults to the oldest membership when no organization is requested", () => {
    expect(selectActiveMembership(memberships, undefined)).toEqual({
      activeMembership: memberships[0],
      orgSelectionRejected: false,
    });
    expect(selectActiveMembership(memberships, "  ").activeMembership).toBe(memberships[0]);
  });

  it("uses the requested organization and its role", () => {
    const selected = selectActiveMembership(memberships, "org-b");
    expect(selected.orgSelectionRejected).toBe(false);
    expect(selected.activeMembership?.organizationId).toBe("org-b");
    expect(selected.activeMembership?.role).toBe("MANAGER");
  });

  it("rejects an organization the caller is not a member of, without falling back", () => {
    expect(selectActiveMembership(memberships, "org-other")).toEqual({
      activeMembership: null,
      orgSelectionRejected: true,
    });
  });

  it("has no active membership for a caller with none", () => {
    expect(selectActiveMembership([], undefined)).toEqual({
      activeMembership: null,
      orgSelectionRejected: false,
    });
  });
});
