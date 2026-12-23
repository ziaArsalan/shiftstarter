import { z } from "zod";
import { httpUrl, optionalText } from "../../lib/validation.js";

export const createChainSchema = z.object({
  name: z.string().trim().min(1).max(160),
  // "" = not provided; on create the slug is then derived from the name.
  slug: optionalText(
    z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9-]+$/, "Slug may contain only lowercase letters, numbers, and hyphens"),
  ),
  website: httpUrl(200).optional().or(z.literal("")),
  logoUrl: httpUrl(500).optional().or(z.literal("")),
});

export const updateChainSchema = createChainSchema.partial();

export const chainIdParams = z.object({ id: z.string().min(1) });

/** What an admin does with a chain name a pharmacy typed under "Other". */
export const resolveChainRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ADD") }),
  z.object({ action: z.literal("LINK"), chainId: z.string().trim().min(1).max(60) }),
  z.object({ action: z.literal("DISMISS") }),
]);

export const chainRequestParams = z.object({ organizationId: z.string().min(1) });

export type ResolveChainRequestInput = z.infer<typeof resolveChainRequestSchema>;
export type CreateChainInput = z.infer<typeof createChainSchema>;
export type UpdateChainInput = z.infer<typeof updateChainSchema>;
