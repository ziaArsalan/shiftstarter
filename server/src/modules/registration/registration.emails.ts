import { sendEmail } from "../../lib/email/mailer.js";
import { appUrl } from "../../lib/email/mailer.js";
import type { EmailMessage } from "../../lib/email/types.js";

const BRAND = "Shift Starter";
const SUPPORT = "support@shiftstarter.ca";

function wrap(title: string, body: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:32px 16px">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;border:1px solid #e2e8f0;padding:32px">
<tr><td>
<h1 style="margin:0 0 8px;font-size:20px;color:#0f172a">${title}</h1>
${body}
<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0">
<p style="margin:0;font-size:12px;color:#94a3b8">${BRAND} · <a href="https://shiftstarter.ca" style="color:#2563eb">shiftstarter.ca</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;
}

export async function sendOtpEmail(to: string, code: string) {
  const msg: EmailMessage = {
    to,
    // Subjects are written to the server log when sending fails, so never put the code here.
    subject: `Your ${BRAND} verification code`,
    html: wrap("Your verification code", `
      <p style="margin:16px 0;font-size:14px;color:#334155">Enter this code to verify your email address:</p>
      <div style="text-align:center;margin:24px 0">
        <span style="display:inline-block;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;background:#f1f5f9;padding:16px 32px;border-radius:8px">${code}</span>
      </div>
      <p style="margin:16px 0;font-size:14px;color:#334155">This code expires in 10 minutes. If you didn't request it, ignore this email.</p>
    `),
    text: `Your ${BRAND} verification code is: ${code}\n\nThis code expires in 10 minutes. If you didn't request it, ignore this email.`,
  };
  return sendEmail(msg);
}

export async function sendRegistrationSubmittedEmail(to: string, fullName: string) {
  const msg: EmailMessage = {
    to,
    subject: `${BRAND} — Registration received`,
    html: wrap("We got your registration", `
      <p style="margin:16px 0;font-size:14px;color:#334155">Hi ${fullName},</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">Your registration is now under review by our team. We'll verify your documents and get back to you shortly.</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">Once verified, your <strong>$5 welcome bonus</strong> will appear in your Shift Rewards wallet.</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">In the meantime, you can <a href="${appUrl("/worker")}" style="color:#2563eb">check your status</a> anytime.</p>
    `),
    text: `Hi ${fullName},\n\nYour registration is now under review by our team. We'll verify your documents and get back to you shortly.\n\nOnce verified, your $5 welcome bonus will appear in your Shift Rewards wallet.\n\nCheck your status: ${appUrl("/worker")}`,
  };
  return sendEmail(msg);
}

export async function sendRegistrationApprovedEmail(to: string, fullName: string) {
  const msg: EmailMessage = {
    to,
    subject: `${BRAND} — You're verified! $5 bonus credited`,
    html: wrap("You're verified!", `
      <p style="margin:16px 0;font-size:14px;color:#334155">Hi ${fullName},</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">Great news — your registration has been verified. You can now apply to shifts on ${BRAND}.</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px;margin:16px 0">
        <p style="margin:0;font-size:14px;color:#166534"><strong>$5.00 welcome bonus</strong> has been credited to your Shift Rewards wallet.</p>
        <p style="margin:4px 0 0;font-size:12px;color:#166534">The minimum redemption is $50. Keep completing shifts to build your balance!</p>
      </div>
      <p style="margin:16px 0"><a href="${appUrl("/worker/shifts")}" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Find shifts near you</a></p>
    `),
    text: `Hi ${fullName},\n\nGreat news — your registration has been verified. You can now apply to shifts on ${BRAND}.\n\n$5.00 welcome bonus has been credited to your Shift Rewards wallet. The minimum redemption is $50.\n\nFind shifts: ${appUrl("/worker/shifts")}`,
  };
  return sendEmail(msg);
}

export async function sendRegistrationRejectedEmail(to: string, fullName: string, reason: string) {
  const msg: EmailMessage = {
    to,
    subject: `${BRAND} — Registration needs attention`,
    html: wrap("Registration needs attention", `
      <p style="margin:16px 0;font-size:14px;color:#334155">Hi ${fullName},</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">We reviewed your registration and found something that needs updating:</p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin:16px 0">
        <p style="margin:0;font-size:14px;color:#991b1b">${reason}</p>
      </div>
      <p style="margin:16px 0;font-size:14px;color:#334155">Please update your profile and re-submit. Your $5 welcome bonus is still waiting once you're verified.</p>
      <p style="margin:16px 0"><a href="${appUrl("/register/wizard")}" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Update my registration</a></p>
    `),
    text: `Hi ${fullName},\n\nWe reviewed your registration and found something that needs updating:\n\n${reason}\n\nPlease update your profile and re-submit. Your $5 welcome bonus is still waiting once you're verified.\n\nUpdate: ${appUrl("/register/wizard")}`,
  };
  return sendEmail(msg);
}

export async function sendVerificationRevokedEmail(to: string, fullName: string, reason: string) {
  const msg: EmailMessage = {
    to,
    subject: `${BRAND} — Verification status changed`,
    html: wrap("Verification status update", `
      <p style="margin:16px 0;font-size:14px;color:#334155">Hi ${fullName},</p>
      <p style="margin:16px 0;font-size:14px;color:#334155">Your verified status has been updated. Here's what happened:</p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin:16px 0">
        <p style="margin:0;font-size:14px;color:#991b1b">${reason}</p>
      </div>
      <p style="margin:16px 0;font-size:14px;color:#334155">If you believe this is an error, please contact us at <a href="mailto:${SUPPORT}" style="color:#2563eb">${SUPPORT}</a>.</p>
    `),
    text: `Hi ${fullName},\n\nYour verified status has been updated:\n\n${reason}\n\nIf you believe this is an error, contact us at ${SUPPORT}.`,
  };
  return sendEmail(msg);
}
