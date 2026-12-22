import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { DEFAULT_REWARD_POLICY, getRewardPolicy } from "../rewards/rewards.policy.js";
import { isAssignable, resolveChain, totalRewardCents } from "./shifts.rules.js";

/** Include needed to render a shift card / detail with chain branding. */
export const shiftListingInclude = {
  location: { include: { chain: true } },
  organization: { include: { chain: true } },
} satisfies Prisma.ShiftInclude;

export type ShiftWithListing = Prisma.ShiftGetPayload<{ include: typeof shiftListingInclude }>;

/** Fallback when no active platform RewardPolicy row exists (ADR-015: $5). */
export const DEFAULT_WORKER_BASE_REWARD_CENTS = DEFAULT_REWARD_POLICY.workerEarnCents;

/** Platform base worker reward per qualifying shift (RewardPolicy.workerEarnCents). */
export async function getWorkerBaseRewardCents(): Promise<number> {
  return (await getRewardPolicy(prisma)).workerEarnCents;
}

/**
 * Public shape of a shift. Never exposes `slots` (pinned to 1, Q-Z1).
 * `hourlyRate` is returned as a number (Decimal in the DB).
 */
export function serializeShift(
  shift: ShiftWithListing,
  opts: { baseRewardCents: number; now: Date; distanceKm?: number | null },
) {
  const { location, organization } = shift;
  return {
    id: shift.id,
    title: shift.title,
    description: shift.description,
    status: shift.status,
    roleRequired: shift.roleRequired,
    startAt: shift.startAt,
    endAt: shift.endAt,
    hourlyRate: Number(shift.hourlyRate),
    requiredCredentials: shift.requiredCredentials,
    requiredSkills: shift.requiredSkills,
    requiredSoftware: shift.requiredSoftware,
    preferredLanguages: shift.preferredLanguages,
    assistantOnSite: shift.assistantOnSite,
    technicianOnSite: shift.technicianOnSite,
    commuteReimbursementCents: shift.commuteReimbursementCents,
    accommodationReimbursementCents: shift.accommodationReimbursementCents,
    rewardBoostCents: shift.rewardBoostCents,
    baseRewardCents: opts.baseRewardCents,
    totalRewardCents: totalRewardCents(opts.baseRewardCents, shift.rewardBoostCents),
    assignable: isAssignable(shift, opts.now),
    distanceKm: opts.distanceKm === undefined || opts.distanceKm === null ? null : round1(opts.distanceKm),
    chain: resolveChain(location.chain, organization.chain),
    organization: { id: organization.id, name: organization.name },
    location: {
      id: location.id,
      name: location.name,
      addressLine1: location.addressLine1,
      addressLine2: location.addressLine2,
      city: location.city,
      state: location.state,
      postalCode: location.postalCode,
      country: location.country,
    },
    createdAt: shift.createdAt,
    updatedAt: shift.updatedAt,
  };
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}
