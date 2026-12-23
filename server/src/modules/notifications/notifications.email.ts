import { escapeHtml } from "../../lib/email/html.js";
import type { EmailMessage } from "../../lib/email/types.js";

/** Email version of an in-app notification (ADR-020). Account messages only: never offers or shift alerts. */

export interface NotificationEmailInput {
  to: string;
  title: string;
  body: string | null;
  button: string;
  url: string;
  shift: { startAt: Date; endAt: Date; locationName: string; city: string; province: string } | null;
}

const ZONES: Record<string, string> = {
  BC: "America/Vancouver",
  "BRITISH COLUMBIA": "America/Vancouver",
  YT: "America/Whitehorse",
  YUKON: "America/Whitehorse",
  AB: "America/Edmonton",
  ALBERTA: "America/Edmonton",
  NT: "America/Edmonton",
  "NORTHWEST TERRITORIES": "America/Edmonton",
  SK: "America/Regina",
  SASKATCHEWAN: "America/Regina",
  MB: "America/Winnipeg",
  MANITOBA: "America/Winnipeg",
  NB: "America/Halifax",
  "NEW BRUNSWICK": "America/Halifax",
  NS: "America/Halifax",
  "NOVA SCOTIA": "America/Halifax",
  PE: "America/Halifax",
  "PRINCE EDWARD ISLAND": "America/Halifax",
  NL: "America/St_Johns",
  "NEWFOUNDLAND AND LABRADOR": "America/St_Johns",
};

/** The province's main time zone. The zone is always printed, so an unknown province stays unambiguous. */
export function provinceTimeZone(province: string): string {
  return ZONES[province.trim().toUpperCase()] ?? "America/Toronto";
}

export function formatShiftTime(startAt: Date, endAt: Date, province: string): string {
  const timeZone = provinceTimeZone(province);
  const day: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric", timeZone };
  const time: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", timeZone };
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", o).format(d);
  const endDay = f(startAt, day) === f(endAt, day) ? "" : `${f(endAt, day)}, `;
  return `${f(startAt, day)}, ${f(startAt, time)} to ${endDay}${f(endAt, { ...time, timeZoneName: "short" })}`;
}

export function buildNotificationEmail(n: NotificationEmailInput): EmailMessage {
  const details = n.shift
    ? [formatShiftTime(n.shift.startAt, n.shift.endAt, n.shift.province), `${n.shift.locationName}, ${n.shift.city}`]
    : [];
  const text = [n.title, ...(n.body ? ["", n.body] : []), ...(details.length ? ["", ...details] : []), "", `${n.button}:`, n.url].join("\n");
  const url = escapeHtml(n.url);
  const p = "margin:0 0 16px;font-size:15px;line-height:1.6;";
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#F3F6FB;font-family:Arial,Helvetica,sans-serif;color:#0A1F3C;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6FB;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:12px;padding:32px;">
          <tr><td>
            <p style="margin:0 0 24px;font-size:20px;font-weight:bold;color:#0A2A5E;">Shift<span style="color:#1565E0;">Starter</span></p>
            <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0A2A5E;">${escapeHtml(n.title)}</h1>
            ${n.body ? `<p style="${p}">${escapeHtml(n.body)}</p>` : ""}
            ${details.length ? `<p style="${p}padding:12px 16px;background:#F3F6FB;border-radius:8px;">${details.map(escapeHtml).join("<br>")}</p>` : ""}
            <p style="margin:24px 0;"><a href="${url}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#FFFFFF;background:#1565E0;text-decoration:none;border-radius:8px;">${escapeHtml(n.button)}</a></p>
            <p style="margin:0;font-size:12px;line-height:1.6;color:#64748B;">You're receiving this because it's about your ShiftStarter account or a shift you're part of.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  // A shift title is user text: no line breaks in a subject.
  return { to: n.to, subject: n.title.replace(/\s+/g, " ").slice(0, 200), html, text };
}
