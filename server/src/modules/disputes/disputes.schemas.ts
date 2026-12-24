import { z } from "zod";

/** What a worker can report about one of their shifts. The stored `Dispute.reason`. */
export const DISPUTE_REASONS = ["REWARDS_MISSING", "PAY", "HOURS", "STORE", "OTHER"] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];

export const REASON_LABELS: Record<DisputeReason, string> = {
  REWARDS_MISSING: "RxRewards missing",
  PAY: "Pay wrong or late",
  HOURS: "Hours wrong",
  STORE: "Problem at the store",
  OTHER: "Something else",
};

export const raiseDisputeSchema = z.object({
  bookingId: z.string().min(1).max(60),
  reason: z.enum(DISPUTE_REASONS),
  description: z.string().trim().min(10, "Tell us a little more about what happened").max(2000),
});

export const listDisputesQuery = z.object({
  filter: z.enum(["OPEN", "CLOSED", "ALL"]).default("OPEN"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const disputeIdParams = z.object({ id: z.string().min(1).max(60) });

export const updateDisputeSchema = z
  .object({
    status: z.enum(["UNDER_REVIEW", "RESOLVED", "REJECTED"]),
    note: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.status === "UNDER_REVIEW" || (v.note?.length ?? 0) >= 3, {
    path: ["note"],
    message: "Tell the worker what you found",
  });

export type RaiseDisputeInput = z.infer<typeof raiseDisputeSchema>;
export type ListDisputesQuery = z.infer<typeof listDisputesQuery>;
export type UpdateDisputeInput = z.infer<typeof updateDisputeSchema>;
