import { createConsoleProvider } from "./console.js";
import type { EmailDelivery, EmailMessage, EmailProvider } from "./types.js";

/**
 * Process-wide mail settings. Deliberately free of `config/env.ts` so services
 * (and their tests) can import it without a full server environment: the
 * server calls `configureMailer(mailerConfigFromEnv())` once at startup, tests
 * call `configureMailer` with a capturing provider.
 */
export interface MailerConfig {
  provider: EmailProvider;
  /** Origin of the organization web app; links in emails are built on it. */
  appBaseUrl: string;
  /**
   * Development convenience: when a message could not be sent, let the API
   * hand the link back to the caller. MUST be false in production — there a
   * secret link only ever travels by email.
   */
  exposeLinksWhenUnsent: boolean;
}

// Safe default until configured: deliver nothing, log nothing secret, expose nothing.
let config: MailerConfig = {
  provider: createConsoleProvider({ logBody: false }),
  appBaseUrl: "http://localhost:5173",
  exposeLinksWhenUnsent: false,
};

export function configureMailer(next: MailerConfig) {
  config = { ...next, appBaseUrl: next.appBaseUrl.replace(/\/+$/, "") };
}

export function mailerConfig(): Readonly<MailerConfig> {
  return config;
}

/** Absolute URL in the organization web app. */
export function appUrl(path: string): string {
  return `${config.appBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Send one message and report honestly what happened. Never throws: a provider
 * failure is logged (without the message body) and returned as `not_sent` so
 * the caller can tell the user and offer a resend.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailDelivery> {
  const { provider } = config;
  try {
    const { messageId } = await provider.send(message);
    if (!provider.deliversMail) {
      return { status: "not_sent", provider: provider.name, reason: "not_configured" };
    }
    return { status: "sent", provider: provider.name, ...(messageId ? { messageId } : {}) };
  } catch (err) {
    console.error(
      `[email:${provider.name}] Failed to send "${message.subject}":`,
      err instanceof Error ? err.message : err,
    );
    return { status: "not_sent", provider: provider.name, reason: "provider_error" };
  }
}
