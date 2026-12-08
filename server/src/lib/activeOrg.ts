import type { Membership } from "@prisma/client";

/** Header a client sends to choose which of the caller's organizations a request acts on. */
export const ACTIVE_ORG_HEADER = "x-organization-id";

export interface ActiveOrgSelection {
  /** The membership org-scoped routes act on; null if none applies. */
  activeMembership: Membership | null;
  /** True when an organization was requested but the caller is not an active member of it. */
  orgSelectionRejected: boolean;
}

/**
 * Pick the active membership from the caller's ACTIVE memberships (oldest
 * first) and the organization id requested via X-Organization-Id.
 *  - no header  -> the oldest membership (single-org accounts need no header);
 *  - header set -> that organization, or NOTHING if the caller is not a member.
 *    A rejected selection never falls back to another organization, so a stale
 *    or forged id can not silently act on the wrong tenant.
 */
export function selectActiveMembership(
  memberships: Membership[],
  requestedOrganizationId: string | undefined,
): ActiveOrgSelection {
  const requested = requestedOrganizationId?.trim();
  if (!requested) return { activeMembership: memberships[0] ?? null, orgSelectionRejected: false };
  const match = memberships.find((m) => m.organizationId === requested) ?? null;
  return { activeMembership: match, orgSelectionRejected: !match };
}
