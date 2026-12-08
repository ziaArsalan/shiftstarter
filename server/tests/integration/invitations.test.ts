import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { configureMailer } from "../../src/lib/email/mailer.js";
import { createConsoleProvider } from "../../src/lib/email/console.js";
import type { EmailMessage, EmailProvider } from "../../src/lib/email/types.js";
import type { AuthContext } from "../../src/middleware/auth.js";
import {
  acceptInvitation,
  createInvitation,
  hashInvitationToken,
  listInvitations,
  lookupInvitation,
  resendInvitation,
  revokeInvitation,
} from "../../src/modules/invitations/invitations.service.js";
import { cleanup, createOrg, createWorker, prisma } from "./fixtures.js";

/**
 * Invitation flow against the LOCAL database (tests/setup/localDb.ts refuses
 * any other host). Email goes to a capturing provider — nothing leaves the box.
 */

const outbox: EmailMessage[] = [];
const capturing: EmailProvider = {
  name: "test",
  deliversMail: true,
  async send(message) {
    outbox.push(message);
    return { messageId: "test-id" };
  },
};

const APP = "http://localhost:5173";
const extraProfileIds: string[] = [];

beforeEach(() => {
  outbox.length = 0;
  configureMailer({ provider: capturing, appBaseUrl: APP, exposeLinksWhenUnsent: false });
});

afterAll(async () => {
  // Profiles created by acceptance (not by the fixtures) — memberships cascade.
  await prisma.profile.deleteMany({ where: { id: { in: extraProfileIds } } });
  await cleanup();
});

function newEmail(label: string) {
  return `${label}-${randomUUID().slice(0, 8)}@test.local`;
}

/** A signed-in Supabase user with no app-side Profile yet (brand-new sign-up). */
function newUser(email: string): AuthContext {
  const userId = randomUUID();
  extraProfileIds.push(userId);
  return {
    userId,
    email,
    profile: null,
    memberships: [],
    activeMembership: null,
    orgSelectionRejected: false,
    workerProfile: null,
  };
}

async function existingUser(profileId: string): Promise<AuthContext> {
  const profile = await prisma.profile.findUniqueOrThrow({ where: { id: profileId } });
  const memberships = await prisma.membership.findMany({ where: { profileId, status: "ACTIVE" } });
  const workerProfile = await prisma.workerProfile.findUnique({ where: { profileId } });
  return {
    userId: profileId,
    email: profile.email,
    profile,
    memberships,
    activeMembership: memberships[0] ?? null,
    orgSelectionRejected: false,
    workerProfile,
  };
}

/** The raw token from the link in the last captured email. */
function tokenFromOutbox(): string {
  const message = outbox.at(-1);
  if (!message) throw new Error("no email captured");
  const match = message.text.match(/\/invite\/accept\?token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error("no acceptance link in email");
  return match[1]!;
}

describe("inviting", () => {
  it("stores a pending invitation with a hashed token and emails an acceptance link", async () => {
    const org = await createOrg();
    const email = newEmail("invitee");

    const result = await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });

    expect(result.delivery).toEqual({ status: "sent", provider: "test", messageId: "test-id" });
    expect(result.devAcceptUrl).toBeUndefined();
    expect(result.invitation).toMatchObject({ email, role: "MANAGER", status: "PENDING", expired: false });
    expect(result.invitation.lastSentAt).toBeInstanceOf(Date);

    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(email);
    expect(outbox[0]!.html).toContain("Accept invitation");
    const token = tokenFromOutbox();
    expect(outbox[0]!.html).toContain(`${APP}/invite/accept?token=${token}`);

    // Only the hash is persisted, never the raw token.
    const row = await prisma.organizationInvitation.findUniqueOrThrow({ where: { id: result.invitation.id } });
    expect(row.tokenHash).toBe(hashInvitationToken(token));
    expect(row.tokenHash).not.toContain(token);
    const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    // No membership until the invitation is accepted.
    expect(await prisma.membership.count({ where: { organizationId: org.organizationId } })).toBe(2);
  });

  it("refuses a second live invitation, an existing member and a worker account", async () => {
    const org = await createOrg();
    const email = newEmail("dup");
    await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });
    await expect(
      createInvitation(org.organizationId, org.owner.userId, { email, role: "OWNER" }),
    ).rejects.toMatchObject({ status: 409 });

    const manager = await prisma.profile.findUniqueOrThrow({ where: { id: org.manager.userId } });
    await expect(
      createInvitation(org.organizationId, org.owner.userId, { email: manager.email, role: "MANAGER" }),
    ).rejects.toMatchObject({ status: 409 });

    const worker = await createWorker();
    const workerProfile = await prisma.profile.findUniqueOrThrow({ where: { id: worker.profileId } });
    await expect(
      createInvitation(org.organizationId, org.owner.userId, { email: workerProfile.email, role: "MANAGER" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("does not claim the email was sent when no provider is configured", async () => {
    const org = await createOrg();

    // Production-like: nothing sent, link not exposed.
    configureMailer({
      provider: createConsoleProvider({ logBody: false }),
      appBaseUrl: APP,
      exposeLinksWhenUnsent: false,
    });
    const prodLike = await createInvitation(org.organizationId, org.owner.userId, {
      email: newEmail("unsent"),
      role: "MANAGER",
    });
    expect(prodLike.delivery).toEqual({ status: "not_sent", provider: "console", reason: "not_configured" });
    expect(prodLike.devAcceptUrl).toBeUndefined();
    expect(prodLike.invitation.lastSentAt).toBeNull();

    // Development: still not sent, but the link is handed back for local use.
    configureMailer({
      provider: createConsoleProvider({ logBody: false }),
      appBaseUrl: APP,
      exposeLinksWhenUnsent: true,
    });
    const dev = await createInvitation(org.organizationId, org.owner.userId, {
      email: newEmail("unsent"),
      role: "MANAGER",
    });
    expect(dev.delivery.status).toBe("not_sent");
    expect(dev.devAcceptUrl).toMatch(/^http:\/\/localhost:5173\/invite\/accept\?token=/);
  });

  it("reports a provider failure instead of throwing, and keeps the invitation pending", async () => {
    const org = await createOrg();
    configureMailer({
      provider: {
        name: "broken",
        deliversMail: true,
        async send() {
          throw new Error("boom");
        },
      },
      appBaseUrl: APP,
      exposeLinksWhenUnsent: false,
    });
    const result = await createInvitation(org.organizationId, org.owner.userId, {
      email: newEmail("fail"),
      role: "MANAGER",
    });
    expect(result.delivery).toEqual({ status: "not_sent", provider: "broken", reason: "provider_error" });
    expect(result.invitation.lastSentAt).toBeNull();
    expect(await listInvitations(org.organizationId)).toHaveLength(1);
  });
});

describe("accepting", () => {
  it("activates the membership only on acceptance, for a brand-new account", async () => {
    const org = await createOrg();
    const email = newEmail("fresh");
    await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });
    const token = tokenFromOutbox();

    expect(await lookupInvitation(token)).toMatchObject({
      state: "PENDING",
      email,
      role: "MANAGER",
      organization: { id: org.organizationId },
    });

    const user = newUser(email);
    const accepted = await acceptInvitation(user, { token, fullName: "Fresh Person" });
    expect(accepted).toMatchObject({ organization: { id: org.organizationId }, role: "MANAGER" });

    const membership = await prisma.membership.findUniqueOrThrow({
      where: { organizationId_profileId: { organizationId: org.organizationId, profileId: user.userId } },
    });
    expect(membership).toMatchObject({ role: "MANAGER", status: "ACTIVE", invitedEmail: email });
    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: user.userId } });
    expect(profile).toMatchObject({ email, fullName: "Fresh Person" });

    expect((await lookupInvitation(token)).state).toBe("ACCEPTED");
    expect(await listInvitations(org.organizationId)).toHaveLength(0);

    // Re-opening the link is harmless for the person who accepted; nobody else can reuse it.
    await expect(acceptInvitation(user, { token })).resolves.toMatchObject({ role: "MANAGER" });
  });

  it("lets the owner of one organization join another, keeping both memberships", async () => {
    const orgA = await createOrg();
    const orgB = await createOrg();
    const ownerA = await prisma.profile.findUniqueOrThrow({ where: { id: orgA.owner.userId } });

    await createInvitation(orgB.organizationId, orgB.owner.userId, { email: ownerA.email, role: "MANAGER" });
    await acceptInvitation(await existingUser(ownerA.id), { token: tokenFromOutbox() });

    const memberships = await prisma.membership.findMany({
      where: { profileId: ownerA.id, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });
    expect(memberships.map((m) => [m.organizationId, m.role])).toEqual([
      [orgA.organizationId, "OWNER"],
      [orgB.organizationId, "MANAGER"],
    ]);
  });

  it("rejects a different email, a worker account, and an unknown token", async () => {
    const org = await createOrg();
    const email = newEmail("target");
    await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });
    const token = tokenFromOutbox();

    await expect(acceptInvitation(newUser(newEmail("other")), { token })).rejects.toMatchObject({ status: 403 });
    await expect(acceptInvitation(newUser(email), { token: "x".repeat(43) })).rejects.toMatchObject({ status: 404 });
    await expect(lookupInvitation("x".repeat(43))).rejects.toMatchObject({ status: 404 });

    // A worker account can not join an organization, even with a valid invitation.
    const worker = await createWorker();
    const workerProfile = await prisma.profile.findUniqueOrThrow({ where: { id: worker.profileId } });
    const row = await prisma.organizationInvitation.create({
      data: {
        organizationId: org.organizationId,
        email: workerProfile.email,
        role: "MANAGER",
        tokenHash: hashInvitationToken("worker-token-worker-token-worker-token"),
        expiresAt: new Date(Date.now() + 60_000),
        invitedById: org.owner.userId,
      },
    });
    await expect(
      acceptInvitation(await existingUser(worker.profileId), { token: "worker-token-worker-token-worker-token" }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await prisma.organizationInvitation.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("PENDING");

    // Nothing above created a membership for the invited address.
    expect(await prisma.membership.count({ where: { organizationId: org.organizationId } })).toBe(2);
  });

  it("rejects expired and revoked invitations; resend issues a new working link", async () => {
    const org = await createOrg();
    const email = newEmail("late");
    const { invitation } = await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });
    const firstToken = tokenFromOutbox();

    await prisma.organizationInvitation.update({
      where: { id: invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await lookupInvitation(firstToken)).state).toBe("EXPIRED");
    const user = newUser(email);
    await expect(acceptInvitation(user, { token: firstToken })).rejects.toMatchObject({ status: 409 });
    expect((await listInvitations(org.organizationId))[0]).toMatchObject({ expired: true });

    const resent = await resendInvitation(org.organizationId, invitation.id);
    expect(resent.delivery.status).toBe("sent");
    expect(resent.invitation.expired).toBe(false);
    const secondToken = tokenFromOutbox();
    expect(secondToken).not.toBe(firstToken);
    // The old link is dead once a new one is issued.
    await expect(lookupInvitation(firstToken)).rejects.toMatchObject({ status: 404 });

    await revokeInvitation(org.organizationId, invitation.id);
    expect((await lookupInvitation(secondToken)).state).toBe("REVOKED");
    await expect(acceptInvitation(user, { token: secondToken })).rejects.toMatchObject({ status: 409 });
    await expect(resendInvitation(org.organizationId, invitation.id)).rejects.toMatchObject({ status: 409 });
    expect(
      await prisma.membership.count({ where: { organizationId: org.organizationId, profileId: user.userId } }),
    ).toBe(0);
  });

  it("scopes owner actions to their own organization", async () => {
    const orgA = await createOrg();
    const orgB = await createOrg();
    const { invitation } = await createInvitation(orgA.organizationId, orgA.owner.userId, {
      email: newEmail("scoped"),
      role: "MANAGER",
    });
    await expect(revokeInvitation(orgB.organizationId, invitation.id)).rejects.toMatchObject({ status: 404 });
    await expect(resendInvitation(orgB.organizationId, invitation.id)).rejects.toMatchObject({ status: 404 });
    expect(await listInvitations(orgB.organizationId)).toHaveLength(0);
  });

  it("lets only one of two concurrent accepts win", async () => {
    const org = await createOrg();
    const email = newEmail("race");
    await createInvitation(org.organizationId, org.owner.userId, { email, role: "MANAGER" });
    const token = tokenFromOutbox();
    const user = newUser(email);

    const results = await Promise.allSettled([acceptInvitation(user, { token }), acceptInvitation(user, { token })]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(
      await prisma.membership.count({ where: { organizationId: org.organizationId, profileId: user.userId } }),
    ).toBe(1);
  });
});
