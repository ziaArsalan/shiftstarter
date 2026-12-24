import { z } from "zod";

/**
 * The words beside the landing page's email box. The server keeps its own copy, so
 * the stored proof is what we published. Change both together, with a new version
 * (client/org/src/features/landing/WaitlistForm.tsx).
 */
export const WAITLIST_CONSENT = {
  version: "waitlist-v1-dec2026",
  text:
    "Yes — email me about Shift Starter AI's launch, shifts and RxRewards. I can unsubscribe anytime. " +
    "(Optional; leave unchecked and we'll only use your details for your account.)",
} as const;

export const WAITLIST_ROLES = [
  "PHARMACIST",
  "PHARMACY_TECHNICIAN",
  "PHARMACY_ASSISTANT",
  "PHARMACY_INTERN",
  "PHARMACY_STUDENT",
  "PHARMACY_OWNER",
] as const;

export const joinWaitlistSchema = z
  .object({
    name: z.string().trim().min(1, "Add your name").max(120),
    email: z.string().trim().toLowerCase().email("Add a valid email").max(254),
    role: z.enum(WAITLIST_ROLES),
    city: z.string().trim().max(120).optional(),
    emailConsent: z.boolean().default(false),
    consentVersion: z.string().max(60).optional(),
  })
  .refine((v) => !v.emailConsent || v.consentVersion === WAITLIST_CONSENT.version, {
    path: ["emailConsent"],
    message: "The email wording has changed. Reload the page and choose again.",
  });

export const listWaitlistQuery = z.object({
  role: z.enum(WAITLIST_ROLES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;
export type ListWaitlistQuery = z.infer<typeof listWaitlistQuery>;
