import "dotenv/config";
import { z } from "zod";

/**
 * CLIENT_ORIGIN is a comma-separated allow-list of browser origins (client/org on
 * :5173, client/super-admin on :5174 in dev). Each entry is trimmed and must be a
 * URL; empty entries (e.g. a trailing comma) are rejected. Parsed to string[].
 */
const originList = z
  .string()
  .default("http://localhost:5173,http://localhost:5174")
  .transform((raw) => raw.split(",").map((s) => s.trim()))
  .pipe(
    z
      .array(
        z
          .string()
          .min(1, "CLIENT_ORIGIN contains an empty entry (check for stray commas)")
          .url("each CLIENT_ORIGIN entry must be a valid URL, e.g. http://localhost:5173")
          // Browsers send Origin without a trailing slash or path; compare on that form.
          .transform((v) => new URL(v).origin),
      )
      .min(1, "CLIENT_ORIGIN must list at least one origin"),
  );

/** Optional variable where an empty value (`FOO=`) means "not set". */
function optionalEnv<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());
}

/**
 * Environment configuration, validated once at startup (fail fast).
 * Supabase powers Auth + Storage + managed Postgres (see docs/ARCHITECTURE.md §2).
 * Secrets never have defaults.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: originList,

  // Database (Supabase-managed Postgres)
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"), // pooled (pgbouncer)
  DIRECT_URL: z.string().min(1).optional(), // direct connection for migrations

  // Supabase Auth + Storage + Admin API
  SUPABASE_URL: z.string().url("SUPABASE_URL must be a valid URL"),
  SUPABASE_ANON_KEY: z.string().min(1, "SUPABASE_ANON_KEY is required"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, "SUPABASE_SERVICE_ROLE_KEY is required"),
  SUPABASE_JWKS_URL: z.string().url("SUPABASE_JWKS_URL must be a valid URL"),

  // Storage
  STORAGE_PROVIDER: z.enum(["supabase", "local"]).default("supabase"),
  CREDENTIALS_BUCKET: z.string().default("credentials"),
  BRAND_ASSETS_BUCKET: z.string().default("brand-assets"),
  UPLOAD_DIR: z.string().default("uploads"), // only used by the local provider
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(10),

  // Transactional email sent by the API itself (organization invitations, ADR-018).
  // "console" sends NOTHING — it is the development fallback, and the API then
  // reports the email as not sent. Production needs a real provider.
  EMAIL_PROVIDER: z.enum(["console", "resend"]).default("console"),
  // Sender, e.g. "ShiftStarter <no-reply@shiftstarter.ca>" — must be on a domain verified with the provider.
  EMAIL_FROM: optionalEnv(z.string().min(3)),
  EMAIL_REPLY_TO: optionalEnv(z.string().email()),
  RESEND_API_KEY: optionalEnv(z.string().min(1)),
  // Origin of the organization web app; links in emails are built on it.
  // Defaults to the first CLIENT_ORIGIN entry.
  APP_BASE_URL: optionalEnv(
    z
      .string()
      .url("APP_BASE_URL must be a valid URL, e.g. https://app.shiftstarter.ca")
      .transform((v) => new URL(v).origin),
  ),

  // Google Places API (address autocomplete in registration + org locations)
  GOOGLE_PLACES_API_KEY: optionalEnv(z.string().min(1)),

  // Stripe (ADR-019). Payments stay off until both of the first two are set.
  STRIPE_SECRET_KEY: optionalEnv(z.string().min(1)),
  STRIPE_WEBHOOK_SECRET: optionalEnv(z.string().min(1)),
  // Only when connected-account events use their own Stripe endpoint.
  STRIPE_CONNECT_WEBHOOK_SECRET: optionalEnv(z.string().min(1)),
  // Safety catch: live keys are refused until tax treatment is settled (Q-B1).
  STRIPE_LIVE_APPROVED: optionalEnv(z.enum(["true", "false"])),
  HOURS_AUTO_CONFIRM_HOURS: z.coerce.number().positive().max(168).default(24),

  // Super-admin seed (only required by prisma/seed.ts)
  SUPER_ADMIN_EMAIL: z.string().email().optional(),
  SUPER_ADMIN_PASSWORD: z.string().min(8).optional(),
})
  .superRefine((value, ctx) => {
    if (Boolean(value.STRIPE_SECRET_KEY) !== Boolean(value.STRIPE_WEBHOOK_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["STRIPE_WEBHOOK_SECRET"],
        message: "STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must be set together",
      });
    }
    if (/^(sk|rk)_live_/.test(value.STRIPE_SECRET_KEY ?? "")) {
      if (value.NODE_ENV !== "production" || value.STRIPE_LIVE_APPROVED !== "true") {
        ctx.addIssue({
          code: "custom",
          path: ["STRIPE_SECRET_KEY"],
          message: "live keys need NODE_ENV=production and STRIPE_LIVE_APPROVED=true",
        });
      }
    }
  })
  .superRefine((value, ctx) => {
    if (value.EMAIL_PROVIDER !== "resend") return;
    if (!value.RESEND_API_KEY) {
      ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "required when EMAIL_PROVIDER=resend" });
    }
    if (!value.EMAIL_FROM) {
      ctx.addIssue({ code: "custom", path: ["EMAIL_FROM"], message: "required when EMAIL_PROVIDER=resend" });
    }
  });

// Backward-compatible aliases used by the existing server deployment.
// RESEND_API_KEY + RESEND_EMAIL_FROM should automatically enable Resend without
// requiring a second set of duplicate environment variables.
const normalizedEnv = { ...process.env };
if (!normalizedEnv.EMAIL_PROVIDER && normalizedEnv.RESEND_API_KEY) {
  normalizedEnv.EMAIL_PROVIDER = "resend";
}
if (!normalizedEnv.EMAIL_FROM && normalizedEnv.RESEND_EMAIL_FROM) {
  normalizedEnv.EMAIL_FROM = normalizedEnv.RESEND_EMAIL_FROM;
}

const parsed = schema.safeParse(normalizedEnv);

if (!parsed.success) {
  console.error("[env] Invalid environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
