import { z } from "zod";
import { optionalText } from "../../lib/validation.js";

export const holderParams = z.object({ holder: z.enum(["worker", "organization"]) });

export const historyQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

// ----- admin -----

const cents = (max: number) => z.coerce.number().int().min(0).max(max);

export const updatePolicySchema = z.object({
  workerEarnCents: cents(100_000),
  ownerEarnCents: cents(100_000),
  workerMinRedeemCents: cents(10_000_000),
  ownerMinRedeemCents: cents(10_000_000),
});

export const listRedemptionsQuery = z.object({
  status: z.enum(["REQUESTED", "SENT", "CANCELLED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const redemptionIdParams = z.object({ id: z.string().min(1).max(60) });

export const processRedemptionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MARK_SENT"),
    // The date the admin sent the card in the Tango portal (not in the future).
    sentAt: z.coerce
      .date()
      .refine((d) => d.getTime() <= Date.now() + 24 * 3_600_000, "The sent date can't be in the future"),
    externalRef: optionalText(z.string().trim().max(200)),
    adminNote: optionalText(z.string().trim().max(1000)),
  }),
  z.object({
    action: z.literal("CANCEL"),
    reason: z.string().trim().min(1, "A reason is required to cancel").max(500),
  }),
]);

export const listAccountsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const adjustSchema = z.object({
  accountId: z.string().min(1).max(60),
  amountCents: z.coerce
    .number()
    .int()
    .min(-10_000_000)
    .max(10_000_000)
    .refine((v) => v !== 0, "Amount can't be zero"),
  note: z.string().trim().min(1, "A note is required").max(500),
});

export const bookingIdParams = z.object({ bookingId: z.string().min(1).max(60) });

export const reverseSchema = z.object({
  reason: z.string().trim().min(1, "A reason is required").max(500),
});
