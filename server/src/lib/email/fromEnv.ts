import { env, isProd } from "../../config/env.js";
import { createConsoleProvider } from "./console.js";
import type { MailerConfig } from "./mailer.js";
import { createResendProvider } from "./resend.js";

/**
 * Build the mailer settings from the validated environment. `resend` needs
 * RESEND_API_KEY + EMAIL_FROM (enforced in config/env.ts). `console` (the
 * default) sends nothing: in development it prints the message, in production
 * it only warns — and the API reports the email as not sent either way.
 */
export function mailerConfigFromEnv(): MailerConfig {
  const provider =
    env.EMAIL_PROVIDER === "resend"
      ? createResendProvider({
          apiKey: env.RESEND_API_KEY!,
          from: env.EMAIL_FROM!,
          replyTo: env.EMAIL_REPLY_TO,
        })
      : createConsoleProvider({ logBody: !isProd });

  if (isProd && !provider.deliversMail) {
    console.warn(
      "[email] EMAIL_PROVIDER is not configured: organization invitation emails will NOT be sent. " +
        "Set EMAIL_PROVIDER=resend, RESEND_API_KEY, EMAIL_FROM and APP_BASE_URL (docs/DEVELOPMENT.md).",
    );
  }

  return {
    provider,
    // CLIENT_ORIGIN lists the org app first by convention; APP_BASE_URL makes it explicit.
    appBaseUrl: env.APP_BASE_URL ?? env.CLIENT_ORIGIN[0]!,
    exposeLinksWhenUnsent: !isProd,
  };
}
