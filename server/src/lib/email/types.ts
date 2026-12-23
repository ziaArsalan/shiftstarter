/**
 * Transactional email (ADR-018). Supabase sends the auth emails (confirm,
 * reset); everything the API sends itself — organization invitations today —
 * goes through an EmailProvider selected by EMAIL_PROVIDER (see fromEnv.ts).
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  /** Plain-text alternative; also what the console provider prints in development. */
  text: string;
  /** The provider sends a message with the same key only once (Resend: for 24 hours). */
  idempotencyKey?: string;
}

export interface EmailProvider {
  /** Stable identifier reported back to callers ("console", "resend"). */
  readonly name: string;
  /**
   * False for a provider that cannot put mail in an inbox (the console
   * fallback). Callers must then report the message as NOT sent.
   */
  readonly deliversMail: boolean;
  /** Hand the message to the provider. Throws when the provider refuses it. */
  send(message: EmailMessage): Promise<{ messageId?: string }>;
}

/** What actually happened to a message. Never report `sent` unless a real provider accepted it. */
export type EmailDelivery =
  | { status: "sent"; provider: string; messageId?: string }
  | {
      status: "not_sent";
      provider: string;
      /** not_configured: no real provider is set up. provider_error: the provider rejected or was unreachable. */
      reason: "not_configured" | "provider_error";
    };
