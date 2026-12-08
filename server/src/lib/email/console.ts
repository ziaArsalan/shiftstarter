import type { EmailMessage, EmailProvider } from "./types.js";

/**
 * Fallback used when no real email provider is configured. It delivers nothing
 * (`deliversMail: false`), so callers report the message as not sent.
 *
 * With `logBody` (development only) the plain-text body — which contains
 * secrets such as invitation links — is printed to the server console so a
 * developer can follow the link. Without it (production, tests) only the fact
 * that a message was dropped is logged: never the recipient, never the body.
 */
export function createConsoleProvider(opts: { logBody: boolean }): EmailProvider {
  return {
    name: "console",
    deliversMail: false,
    async send(message: EmailMessage) {
      if (opts.logBody) {
        console.info(
          [
            "[email:console] No email provider configured — this message was NOT sent.",
            `  To:      ${message.to}`,
            `  Subject: ${message.subject}`,
            "  ----",
            ...message.text.split("\n").map((line) => `  ${line}`),
            "  ----",
          ].join("\n"),
        );
      } else {
        console.warn(
          `[email:console] Email provider not configured — dropped "${message.subject}". Set EMAIL_PROVIDER (see docs/DEVELOPMENT.md).`,
        );
      }
      return {};
    },
  };
}
