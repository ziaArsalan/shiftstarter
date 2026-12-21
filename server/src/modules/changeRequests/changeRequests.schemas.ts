import { z } from "zod";
import { optionalText } from "../../lib/validation.js";
import { MAX_CENTS, MAX_HOURLY_RATE } from "../shifts/shifts.rules.js";

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const cents = z.number().int().min(0).max(MAX_CENTS);

/**
 * Proposed term changes (ADR-017). Every key optional; a present key is a
 * change. Strict: unknown keys (e.g. `rewardBoostCents`, which is not
 * negotiable) are rejected rather than silently dropped. "At least one change"
 * and "not equal to the baseline" need the baseline, so they run in the service.
 */
export const termChangesSchema = z.strictObject({
  hourlyRate: z.number().positive().max(MAX_HOURLY_RATE).optional(),
  startAt: isoDate.optional(),
  endAt: isoDate.optional(),
  assistantOnSite: z.boolean().optional(),
  technicianOnSite: z.boolean().optional(),
  commuteReimbursementCents: cents.optional(),
  accommodationReimbursementCents: cents.optional(),
});

const note = optionalText(z.string().trim().max(1000));

export const createChangeRequestSchema = z.object({ changes: termChangesSchema, note });
export const counterChangeRequestSchema = z.object({ changes: termChangesSchema, note });

export const respondChangeRequestSchema = z.object({
  action: z.enum(["ACCEPT", "DECLINE", "WITHDRAW"]),
  note,
});

export const idParams = z.object({ id: z.string().min(1).max(60) });

export const listChangeRequestsQuery = z.object({
  status: z.enum(["OPEN", "ACCEPTED", "DECLINED", "COUNTERED", "WITHDRAWN", "VOIDED", "EXPIRED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type TermChangesInput = z.infer<typeof termChangesSchema>;
export type CreateChangeRequestInput = z.infer<typeof createChangeRequestSchema>;
export type CounterChangeRequestInput = z.infer<typeof counterChangeRequestSchema>;
export type RespondChangeRequestInput = z.infer<typeof respondChangeRequestSchema>;
export type ListChangeRequestsQuery = z.infer<typeof listChangeRequestsQuery>;
