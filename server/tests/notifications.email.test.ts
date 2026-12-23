import { expect, it, vi } from "vitest";
import { createResendProvider } from "../src/lib/email/resend.js";
import { buildNotificationEmail, formatShiftTime } from "../src/modules/notifications/notifications.email.js";
import { RETRY_DELAYS_MS } from "../src/modules/notifications/notifications.delivery.js";

const at = (s: string) => new Date(s);
const clean = (s: string) => s.replace(/\u202f|\u00a0/g, " ");

it("shows shift times in the pharmacy's own time zone and names the zone", () => {
  const s = at("2027-01-04T14:00:00Z");
  const e = at("2027-01-04T22:00:00Z");
  expect(clean(formatShiftTime(s, e, "ON"))).toMatch(/^Monday, January 4, 9:00 a\.m\. to 5:00 p\.m\. EST$/);
  expect(clean(formatShiftTime(s, e, "British Columbia"))).toMatch(/6:00 a\.m\. to 2:00 p\.m\. (PST|GMT-8)/);
  expect(clean(formatShiftTime(s, e, "somewhere"))).toContain("9:00 a.m.");
  expect(clean(formatShiftTime(at("2027-01-05T01:00:00Z"), at("2027-01-05T09:00:00Z"), "ON"))).toContain("Tuesday, January 5");
});

it("escapes user text and keeps the subject on one line", () => {
  const m = buildNotificationEmail({
    to: "a@test.local",
    title: "You're booked:\r\nBcc: x <script>alert(1)</script>",
    body: '<img src=x onerror="1">',
    button: "View booking",
    url: "https://app.test/worker/bookings/1",
    shift: null,
  });
  expect(m.subject).not.toMatch(/[\r\n]/);
  expect(m.html).not.toMatch(/<script|<img/);
  expect(m.text).toContain("https://app.test/worker/bookings/1");
});

it("sends the key that stops duplicates, and retries only while the key still works", async () => {
  const fetchImpl = vi.fn(async (_u: unknown, _init?: RequestInit) => new Response("{}", { status: 200 }));
  const p = createResendProvider({ apiKey: "k", from: "f@test.local", fetchImpl: fetchImpl as unknown as typeof fetch });
  const msg = { to: "a@test.local", subject: "s", html: "h", text: "t" };
  await p.send({ ...msg, idempotencyKey: "notification-1" });
  await p.send(msg);
  const headers = fetchImpl.mock.calls.map((c) => c[1]!.headers as Record<string, string>);
  expect(headers[0]!["Idempotency-Key"]).toBe("notification-1");
  expect(headers[1]).not.toHaveProperty("Idempotency-Key");
  expect(RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)).toBeLessThan(24 * 3_600_000);
});
