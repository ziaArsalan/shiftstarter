import { z } from "zod";
import { optionalText } from "../../lib/validation.js";

export const createInvitationSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .email("Enter a valid email address")
    .transform((v) => v.toLowerCase()),
  role: z.enum(["OWNER", "MANAGER"]).default("MANAGER"),
});

export const invitationIdParams = z.object({ id: z.string().min(1).max(60) });

/** The raw acceptance token from the emailed link (base64url of 32 random bytes). */
const token = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{20,200}$/, "Invalid invitation link");

// The token travels in the request BODY (never the URL) so it stays out of access logs.
export const lookupInvitationSchema = z.object({ token });

export const acceptInvitationSchema = z.object({
  token,
  // Used only when the accepting account has no name yet (a brand-new sign-up).
  fullName: optionalText(z.string().trim().min(1).max(200)),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
