import { z } from "zod";
import { optionalText } from "../../lib/validation.js";
import { workerRoleEnum } from "../workers/workers.schemas.js";
import { MAX_CENTS, MAX_HOURLY_RATE } from "./shifts.rules.js";

/**
 * NOTE (Q-Z1): `slots` is pinned to 1 and deliberately NOT part of any input
 * schema — Zod strips unknown keys, so a client-sent `slots` is ignored.
 * Cross-field rules (endAt > startAt, start in the future) run in the service
 * via shifts.rules.ts so create and partial update share one implementation.
 */

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const cents = z.number().int().min(0).max(MAX_CENTS);
const credentialType = z.enum(["LICENSE", "GOVERNMENT_ID", "CERTIFICATION", "INSURANCE", "OTHER"]);

export const createShiftSchema = z.object({
  locationId: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(200),
  description: optionalText(z.string().trim().max(4000)),
  roleRequired: workerRoleEnum,
  startAt: isoDate,
  endAt: isoDate,
  hourlyRate: z.number().positive().max(MAX_HOURLY_RATE),
  requiredCredentials: z.array(credentialType).max(5).default([]),
  requiredSkills: z.array(z.string().max(60)).max(30).default([]),
  requiredSoftware: z.array(z.string().max(60)).max(20).default([]),
  preferredLanguages: z.array(z.string().max(60)).max(10).default([]),
  assistantOnSite: z.boolean().default(false),
  technicianOnSite: z.boolean().default(false),
  commuteReimbursementCents: cents.default(0),
  accommodationReimbursementCents: cents.default(0),
  // OWNER only — enforced by the ownerOnlyFields RBAC middleware on the route.
  rewardBoostCents: cents.optional(),
  // true = create and publish (OPEN) in one step; default creates a DRAFT.
  publish: z.boolean().default(false),
});

export const updateShiftSchema = z.object({
  locationId: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  // "" clears the description.
  description: z.string().trim().max(4000).optional(),
  roleRequired: workerRoleEnum.optional(),
  startAt: isoDate.optional(),
  endAt: isoDate.optional(),
  hourlyRate: z.number().positive().max(MAX_HOURLY_RATE).optional(),
  requiredCredentials: z.array(credentialType).max(5).optional(),
  requiredSkills: z.array(z.string().max(60)).max(30).optional(),
  requiredSoftware: z.array(z.string().max(60)).max(20).optional(),
  preferredLanguages: z.array(z.string().max(60)).max(10).optional(),
  assistantOnSite: z.boolean().optional(),
  technicianOnSite: z.boolean().optional(),
  commuteReimbursementCents: cents.optional(),
  accommodationReimbursementCents: cents.optional(),
  rewardBoostCents: cents.optional(), // OWNER only (RBAC middleware)
});

export const cancelShiftSchema = z.object({
  reason: optionalText(z.string().trim().max(500)),
});

export const shiftIdParams = z.object({ id: z.string().min(1).max(60) });

export const listOrgShiftsQuery = z.object({
  status: z.enum(["DRAFT", "OPEN", "FILLED", "CANCELLED", "COMPLETED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const matchingWorkersQuery = z.object({
  limit: z.coerce.number().int().min(0).max(100).default(25),
});

/** NEAREST needs a postal code; without `sort` a distance search is nearest first, anything else soonest first. */
export const SHIFT_SORTS = ["SOONEST", "RATE", "PAY", "REWARD", "NEAREST", "NEWEST"] as const;

const queryBool = z.stringbool().optional();

export const searchShiftsQuery = z
  .object({
    // Defaults to the caller's workerRole; "ALL" disables the role filter.
    role: z.union([workerRoleEnum, z.literal("ALL")]).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    minRate: z.coerce.number().positive().max(MAX_HOURLY_RATE).optional(),
    city: optionalText(z.string().trim().min(1).max(120)),
    chainId: optionalText(z.string().trim().min(1).max(60)),
    radiusKm: z.coerce.number().positive().max(500).optional(),
    // Optional origin override for distance; default = the worker's profile.
    postalCode: optionalText(z.string().trim().min(3).max(10)),
    fitsMyAvailability: queryBool,
    /** Only shifts with an extra reward boost from the pharmacy. */
    boosted: queryBool,
    /** Only shifts that start within EMERGENCY_HOURS. */
    emergency: queryBool,
    sort: z.enum(SHIFT_SORTS).optional(),
    skills: optionalText(z.string().trim().max(500)),
    software: optionalText(z.string().trim().max(500)),
    languages: optionalText(z.string().trim().max(500)),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine((q) => !q.from || !q.to || q.from.getTime() <= q.to.getTime(), {
    path: ["to"],
    message: "'to' must be on or after 'from'",
  });

export type CreateShiftInput = z.infer<typeof createShiftSchema>;
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;
export type CancelShiftInput = z.infer<typeof cancelShiftSchema>;
export type ListOrgShiftsQuery = z.infer<typeof listOrgShiftsQuery>;
export type SearchShiftsQuery = z.infer<typeof searchShiftsQuery>;
