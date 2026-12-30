import { z } from "zod";
import { formatPostalCode } from "./geo.js";

/**
 * Zod preprocess step: a blank string ("" or whitespace only) becomes `undefined`,
 * so an empty form field is treated as "not provided" instead of failing `.min(1)`,
 * `.url()`, an enum, etc. Non-string values pass through untouched.
 */
export function emptyToUndefined(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

/**
 * Optional string field where "" means absent. Wrap the base (non-optional) schema:
 *   fullName: optionalText(z.string().trim().min(1).max(200))
 *
 * Do NOT use this on PATCH fields where "" deliberately means "clear the stored value"
 * (e.g. worker bio/phone, org description/website) — there "" must reach the service.
 */
export function optionalText<T extends z.ZodType>(schema: T) {
  return z.preprocess(emptyToUndefined, schema.optional());
}

/** A URL restricted to http(s); rejects javascript:, data:, etc. */
export function httpUrl(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .url("Enter a valid URL")
    .refine((v) => /^https?:\/\//i.test(v), "URL must start with http:// or https://");
}

const POSTAL_CODE_MESSAGE = "Enter a valid Canadian postal code, like M5V 3L9.";

const postalCodeText = (blankAllowed: boolean) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const formatted = blankAllowed && value === "" ? "" : formatPostalCode(value);
      if (formatted !== null) return formatted;
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: POSTAL_CODE_MESSAGE });
      return z.NEVER;
    });

/** Saved as "M5V 3L9". Distances to shifts depend on it. */
export const postalCode = postalCodeText(false);

/** For workers, who may leave it out or clear it with "". */
export const optionalPostalCode = postalCodeText(true).optional();
