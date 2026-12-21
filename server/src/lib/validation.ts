import { z } from "zod";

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
