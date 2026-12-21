import type { OrgRole } from "@prisma/client";
import type { EmailMessage } from "../../lib/email/types.js";

const ROLE_LABEL: Record<OrgRole, string> = { OWNER: "an owner", MANAGER: "a manager" };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface InvitationEmailInput {
  to: string;
  organizationName: string;
  /** Inviter's display name, or their email when they have no name. */
  invitedByName: string;
  role: OrgRole;
  acceptUrl: string;
  expiresAt: Date;
}

/** Invitation email with an "Accept invitation" button (brand colours from docs/BRAND.md). */
export function buildInvitationEmail(input: InvitationEmailInput): EmailMessage {
  const org = input.organizationName;
  const role = ROLE_LABEL[input.role];
  const expires = input.expiresAt.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Toronto",
  });
  const subject = `You're invited to join ${org} on ShiftStarter`;

  const text = [
    `${input.invitedByName} invited you to join ${org} on ShiftStarter as ${role}.`,
    "",
    "Accept the invitation:",
    input.acceptUrl,
    "",
    `Sign in — or create an account — with this email address (${input.to}) to accept.`,
    `This invitation expires on ${expires}. If you weren't expecting it, you can ignore this email.`,
  ].join("\n");

  const url = escapeHtml(input.acceptUrl);
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#F3F6FB;font-family:Arial,Helvetica,sans-serif;color:#0A1F3C;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6FB;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:12px;padding:32px;">
            <tr>
              <td>
                <p style="margin:0 0 24px;font-size:20px;font-weight:bold;color:#0A2A5E;">Shift<span style="color:#1565E0;">Starter</span></p>
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0A2A5E;">Join ${escapeHtml(org)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">
                  ${escapeHtml(input.invitedByName)} invited you to join <strong>${escapeHtml(org)}</strong> on ShiftStarter as ${role}.
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:8px;background:#1565E0;">
                      <a href="${url}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:8px;">Accept invitation</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#475569;">
                  Sign in — or create an account — with this email address (${escapeHtml(input.to)}) to accept.
                  This invitation expires on ${escapeHtml(expires)}.
                </p>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#475569;">If the button doesn't work, copy this link into your browser:</p>
                <p style="margin:0 0 24px;font-size:13px;line-height:1.6;word-break:break-all;"><a href="${url}" style="color:#1565E0;">${url}</a></p>
                <p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">If you weren't expecting this invitation, you can ignore this email.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { to: input.to, subject, html, text };
}
