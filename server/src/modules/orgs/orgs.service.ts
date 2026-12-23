import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { fsaCentroid, resolveCoordinates } from "../../lib/geo.js";
import type {
  CreateLocationInput,
  UpdateLocationInput,
  UpdateOrgInput,
} from "./orgs.schemas.js";

/**
 * Every query here is scoped to a single organizationId resolved from the
 * caller's membership (see middleware/rbac.ts resolveMembership). RLS is the
 * authoritative guard on the client path; this is the API-path tenant scoping.
 */

export async function getOrg(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    include: { chain: true, _count: { select: { memberships: true, locations: true } } },
  });
  if (!org) throw AppError.notFound("Organization not found");
  return org;
}

export async function updateOrg(organizationId: string, input: UpdateOrgInput) {
  if (input.chainId) {
    const chain = await prisma.pharmacyChain.findUnique({ where: { id: input.chainId } });
    if (!chain) throw AppError.validation("Selected chain does not exist");
  }
  const data = { ...input };
  if (data.website === "") data.website = undefined;
  // One answer at a time: a catalog chain, a typed name, or independent.
  if (data.chainId) data.chainOther = null;
  else if (data.chainOther) data.chainId = null;
  else if (data.chainId === null) data.chainOther = null;
  return prisma.organization.update({
    where: { id: organizationId },
    data,
    include: { chain: true, _count: { select: { memberships: true, locations: true } } },
  });
}

export async function listMembers(organizationId: string) {
  const members = await prisma.membership.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" },
    include: { profile: { select: { id: true, email: true, fullName: true } } },
  });
  return members.map((m) => ({
    id: m.id,
    role: m.role,
    status: m.status,
    invitedEmail: m.invitedEmail,
    createdAt: m.createdAt,
    profile: m.profile,
  }));
}

// Adding a member is an invitation the recipient must accept — see
// modules/invitations/invitations.service.ts (ADR-018).

export async function removeMember(organizationId: string, membershipId: string) {
  const membership = await prisma.membership.findUnique({ where: { id: membershipId } });
  if (!membership || membership.organizationId !== organizationId) {
    throw AppError.notFound("Member not found");
  }
  if (membership.role === "OWNER") {
    const ownerCount = await prisma.membership.count({
      where: { organizationId, role: "OWNER", status: "ACTIVE" },
    });
    if (ownerCount <= 1) throw AppError.conflict("Cannot remove the last owner of the organization");
  }
  await prisma.membership.delete({ where: { id: membershipId } });
}

export async function listLocations(organizationId: string) {
  return prisma.pharmacyLocation.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" },
    include: { chain: true },
  });
}

export async function createLocation(organizationId: string, input: CreateLocationInput) {
  if (input.chainId) {
    const chain = await prisma.pharmacyChain.findUnique({ where: { id: input.chainId } });
    if (!chain) throw AppError.validation("Selected chain does not exist");
  }
  const coords = resolveCoordinates(input);
  return prisma.pharmacyLocation.create({
    data: { ...input, organizationId, latitude: coords?.lat ?? null, longitude: coords?.lng ?? null },
  });
}

/**
 * Q-D3: when the postal code changes without explicit lat/lng, re-derive the
 * coordinates from the FSA centroid (null if the FSA is unknown, so stale
 * coordinates are never kept).
 */
function coordinatePatch(input: { postalCode?: string; latitude?: number | null; longitude?: number | null }) {
  if (input.latitude !== undefined || input.longitude !== undefined) return {};
  if (input.postalCode === undefined) return {};
  const c = fsaCentroid(input.postalCode);
  return { latitude: c?.lat ?? null, longitude: c?.lng ?? null };
}

async function ownedLocationOrThrow(organizationId: string, locationId: string) {
  const location = await prisma.pharmacyLocation.findUnique({ where: { id: locationId } });
  if (!location || location.organizationId !== organizationId) {
    throw AppError.notFound("Location not found");
  }
  return location;
}

export async function updateLocation(
  organizationId: string,
  locationId: string,
  input: UpdateLocationInput,
) {
  await ownedLocationOrThrow(organizationId, locationId);
  if (input.chainId) {
    const chain = await prisma.pharmacyChain.findUnique({ where: { id: input.chainId } });
    if (!chain) throw AppError.validation("Selected chain does not exist");
  }
  return prisma.pharmacyLocation.update({
    where: { id: locationId },
    data: { ...input, ...coordinatePatch(input) },
  });
}

export async function deleteLocation(organizationId: string, locationId: string) {
  await ownedLocationOrThrow(organizationId, locationId);
  // M3: block deletion when the location has shifts (FK is RESTRICT; give a clear 409).
  const shiftCount = await prisma.shift.count({ where: { locationId, organizationId } });
  if (shiftCount > 0) {
    throw AppError.conflict("This location has shifts. Cancel or delete them before removing the location.");
  }
  await prisma.pharmacyLocation.delete({ where: { id: locationId } });
}
