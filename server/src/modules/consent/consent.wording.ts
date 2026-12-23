/**
 * The marketing-message wording shown to workers, from Bobby's "Text message
 * consent wording" (Dec 2026). The server owns it, so what is stored as proof
 * is what we published. Change CONSENT_VERSION whenever any text changes.
 *
 * DRAFT: his document leaves the legal name, mailing address, phone number and
 * weekly cap blank, and asks for a lawyer's check. Fill in `sender` before
 * sending any shift alert, and send only to people who agreed to that version.
 */
export const CONSENT_VERSION = "v2-dec2026-draft";

export const CONSENT_WORDING = {
  version: CONSENT_VERSION,
  smsTitle: "Get shift alerts by text?",
  smsIntro: "We can text you when a shift near you opens up, so you hear about it fast.",
  sms:
    "Yes, text me. Shift Starter can send me text messages about open shifts, shift offers, and updates about my account. " +
    "I understand message and data rates from my phone company may apply. I can reply STOP at any time to stop these texts, " +
    "or HELP for help. Saying yes is my choice. I do not have to say yes to register or to use Shift Starter.",
  smsFrequency:
    "How often? Only when a shift that fits you opens up. For most people that is a few texts a week. Busy weeks may mean more. " +
    "You can turn alerts off any time in Settings.",
  emailTitle: "Get shift alerts by email?",
  email:
    "Yes, email me. Shift Starter can email me about open shifts, shift offers, and news. I can unsubscribe at any time using " +
    "the link in any email, or in Settings. Saying yes is my choice. I do not have to say yes to register or to use Shift Starter.",
  sender: "Messages come from Shift Starter. Questions? support@shiftstarter.ca",
} as const;

/** Everything the worker saw for one box, stored with their yes. */
export function shownText(channel: "SMS" | "EMAIL"): string {
  const w = CONSENT_WORDING;
  return channel === "SMS"
    ? [w.smsTitle, w.smsIntro, w.sms, w.smsFrequency, w.sender].join("\n")
    : [w.emailTitle, w.email, w.sender].join("\n");
}
