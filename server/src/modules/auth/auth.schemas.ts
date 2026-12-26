import { z } from "zod";
import { optionalText } from "../../lib/validation.js";

export const workerRoleEnum = z.enum([
  "PHARMACIST",
  "PHARMACY_TECHNICIAN",
  "PHARMACY_ASSISTANT",
  "PHARMACY_INTERN",
  "PHARMACY_STUDENT",
]);

/**
 * First-login provisioning. The Supabase user already exists; this creates the
 * app-side Profile and, per sign-up intent, either a WorkerProfile or an
 * Organization + owner Membership. Idempotent (see auth.service.ts).
 */
export const bootstrapSchema = z
  .object({
    intent: z.enum(["worker", "pharmacy"]),
    // Blank strings (hidden/unused form fields) are treated as absent — see optionalText.
    fullName: optionalText(z.string().trim().min(1).max(200)),
    phone: optionalText(z.string().trim().max(40)),
    workerRole: optionalText(workerRoleEnum),
    organizationName: optionalText(z.string().trim().min(1).max(200)),
    chainId: optionalText(z.string().trim().min(1).max(60)),
  })
  .superRefine((data, ctx) => {
    if (data.intent === "worker" && !data.workerRole) {
      ctx.addIssue({ code: "custom", path: ["workerRole"], message: "Worker role is required" });
    }
    if (data.intent === "pharmacy" && !data.organizationName) {
      ctx.addIssue({
        code: "custom",
        path: ["organizationName"],
        message: "Organization name is required",
      });
    }
  });

export type BootstrapInput = z.infer<typeof bootstrapSchema>;
