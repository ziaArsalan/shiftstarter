import { z } from "zod";
import { optionalText } from "../../lib/validation.js";
import { termChangesSchema } from "../changeRequests/changeRequests.schemas.js";

/**
 * POST /shifts/:id/applications. `changes` is optional: when present the
 * application and a WORKER_TO_OWNER change request are created in one
 * transaction. A present-but-empty `changes` object is rejected in the service
 * ("change at least one term"), matching the disabled Submit in the UI.
 */
export const applySchema = z.object({
  coverNote: optionalText(z.string().trim().max(2000)),
  changes: termChangesSchema.optional(),
  changeNote: optionalText(z.string().trim().max(1000)),
});

export const updateApplicationSchema = z.object({
  action: z.enum(["ASSIGN", "REJECT", "WITHDRAW"]),
  note: optionalText(z.string().trim().max(1000)),
});

export const idParams = z.object({ id: z.string().min(1).max(60) });

const applicationStatus = z.enum(["PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN", "VOIDED"]);

export const listApplicationsQuery = z.object({
  status: applicationStatus.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ApplyInput = z.infer<typeof applySchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuery>;
