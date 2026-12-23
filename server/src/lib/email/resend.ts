import type { EmailMessage, EmailProvider } from "./types.js";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

/**
 * Resend (https://resend.com) over its HTTPS API — no SDK dependency.
 * `from` must be an address on a domain verified in the Resend dashboard.
 */
export function createResendProvider(opts: {
  apiKey: string;
  from: string;
  replyTo?: string;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
}): EmailProvider {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    name: "resend",
    deliversMail: true,
    async send(message: EmailMessage) {
      const res = await doFetch(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
          ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: opts.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        // Resend error bodies describe the problem (e.g. unverified domain) and
        // do not echo the message content, so the name/message are safe to log.
        let reason = res.statusText;
        try {
          const body = (await res.json()) as { name?: string; message?: string };
          reason = [body.name, body.message].filter(Boolean).join(": ") || reason;
        } catch {
          /* non-JSON error body */
        }
        throw new Error(`Resend rejected the email (${res.status}): ${reason}`);
      }
      const body = (await res.json().catch(() => ({}))) as { id?: string };
      return { messageId: body.id };
    },
  };
}
