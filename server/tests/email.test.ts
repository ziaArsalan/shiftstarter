import { beforeEach, describe, expect, it, vi } from "vitest";
import { createConsoleProvider } from "../src/lib/email/console.js";
import { appUrl, configureMailer, sendEmail } from "../src/lib/email/mailer.js";
import { createResendProvider } from "../src/lib/email/resend.js";
import type { EmailMessage } from "../src/lib/email/types.js";
import { buildInvitationEmail } from "../src/modules/invitations/invitations.email.js";
import { hashInvitationToken } from "../src/modules/invitations/invitations.service.js";
import { acceptInvitationSchema, createInvitationSchema } from "../src/modules/invitations/invitations.schemas.js";

const message: EmailMessage = {
  to: "invitee@test.local",
  subject: "Hello",
  html: "<p>secret-link</p>",
  text: "secret-link",
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("mailer", () => {
  it("reports not_sent / not_configured for the console fallback and never logs the body outside development", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    configureMailer({
      provider: createConsoleProvider({ logBody: false }),
      appBaseUrl: "https://app.example.test/",
      exposeLinksWhenUnsent: false,
    });

    expect(await sendEmail(message)).toEqual({ status: "not_sent", provider: "console", reason: "not_configured" });
    expect(info).not.toHaveBeenCalled();
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).not.toContain("secret-link");
    expect(logged).not.toContain("invitee@test.local");
    // Trailing slash on the base URL is normalised.
    expect(appUrl("/invite/accept?token=abc")).toBe("https://app.example.test/invite/accept?token=abc");
  });

  it("prints the message in development so the link can be followed", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    configureMailer({
      provider: createConsoleProvider({ logBody: true }),
      appBaseUrl: "http://localhost:5173",
      exposeLinksWhenUnsent: true,
    });
    expect((await sendEmail(message)).status).toBe("not_sent");
    expect(info.mock.calls.flat().join(" ")).toContain("secret-link");
  });

  it("reports provider_error without throwing or logging the body", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    configureMailer({
      provider: {
        name: "broken",
        deliversMail: true,
        async send() {
          throw new Error("upstream down");
        },
      },
      appBaseUrl: "http://localhost:5173",
      exposeLinksWhenUnsent: false,
    });
    expect(await sendEmail(message)).toEqual({ status: "not_sent", provider: "broken", reason: "provider_error" });
    expect(error.mock.calls.flat().join(" ")).not.toContain("secret-link");
  });
});

describe("resend provider", () => {
  it("posts the message to the Resend API and returns its id", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: "re_123" }), { status: 200 }));
    const provider = createResendProvider({
      apiKey: "test-key",
      from: "ShiftStarter <no-reply@example.test>",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    configureMailer({ provider, appBaseUrl: "http://localhost:5173", exposeLinksWhenUnsent: false });

    expect(await sendEmail(message)).toEqual({ status: "sent", provider: "resend", messageId: "re_123" });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(init.body as string)).toMatchObject({
      from: "ShiftStarter <no-reply@example.test>",
      to: ["invitee@test.local"],
      subject: "Hello",
    });
  });

  it("surfaces a rejected request as not sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ name: "validation_error", message: "domain is not verified" }), { status: 403 }),
    );
    configureMailer({
      provider: createResendProvider({ apiKey: "k", from: "a@example.test", fetchImpl: fetchImpl as unknown as typeof fetch }),
      appBaseUrl: "http://localhost:5173",
      exposeLinksWhenUnsent: false,
    });
    expect(await sendEmail(message)).toEqual({ status: "not_sent", provider: "resend", reason: "provider_error" });
  });
});

describe("invitation email", () => {
  it("contains an accept button linking to the acceptance URL and escapes user-controlled text", () => {
    const email = buildInvitationEmail({
      to: "invitee@test.local",
      organizationName: 'Main St <script>alert("x")</script> Pharmacy',
      invitedByName: "Olivia Owner",
      role: "MANAGER",
      acceptUrl: "http://localhost:5173/invite/accept?token=abc_DEF-123",
      expiresAt: new Date("2026-12-15T12:00:00Z"),
    });
    expect(email.to).toBe("invitee@test.local");
    expect(email.html).toContain('href="http://localhost:5173/invite/accept?token=abc_DEF-123"');
    expect(email.html).toContain(">Accept invitation</a>");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.text).toContain("http://localhost:5173/invite/accept?token=abc_DEF-123");
    expect(email.text).toContain("as a manager");
    expect(email.text).toContain("December 15, 2026");
  });
});

describe("invitation tokens and input", () => {
  it("hashes tokens deterministically without storing the raw value", () => {
    const hash = hashInvitationToken("raw-token");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashInvitationToken("raw-token"));
    expect(hash).not.toBe(hashInvitationToken("raw-token2"));
  });

  it("normalises the invited email and validates the token shape", () => {
    expect(createInvitationSchema.parse({ email: "  New.Person@Example.COM " })).toEqual({
      email: "new.person@example.com",
      role: "MANAGER",
    });
    expect(createInvitationSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(createInvitationSchema.safeParse({ email: "a@b.co", role: "ADMIN" }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token: "short" }).success).toBe(false);
    expect(acceptInvitationSchema.safeParse({ token: "a".repeat(43), fullName: "" }).success).toBe(true);
  });
});
