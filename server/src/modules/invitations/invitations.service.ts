import { createHash, randomBytes } from "node:crypto";
import type { OrganizationInvitation, OrgRole } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { isUniqueViolation } from "../../lib/prismaErrors.js";
import { runTx } from "../../lib/tx.js";
import { appUrl, mailerConfig, sendEmail } from "../../lib/email/mailer.js";
import type { EmailDelivery } from "../../lib/email/types.js";
import type { AuthContext } from "../../middleware/auth.js";
import { ensureProfile } from "../auth/auth.service.js";
import { buildInvitationEmail } from "./invitations.email.js";
import type { AcceptInvitationInput, CreateInvitationInput } from "./invitations.schemas.js";

/**
 * Organization invitations (ADR-018). An owner invites an email address; a
 * PENDING OrganizationInvitation is stored with the SHA-256 hash of a random
 * acceptance token and the raw token goes out only in the emailed link. The
 * Membership is created when — and only when — the recipient accepts while
 * signed in with the invited address.
 *
 * Owner-side functions take the organizationId resolved from the caller's
 * active membership (tenant scoping, as in orgs.service.ts).
 */

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Path of the acceptance page in client/org. */
export const ACCEPT_PATH = "/invite/accept";

const ALREADY_INVITED =
  "That email already has a pending invitation. Resend or cancel it from the pending list.";

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function newToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashInvitationToken(raw) };
}

function acceptUrlFor(rawToken: string): string {
  return appUrl(`${ACCEPT_PATH}?token=${encodeURIComponent(rawToken)}`);
}

const invitedBySelect = { select: { fullName: true, email: true } } as const;

type InvitationWithInviter = OrganizationInvitation & {
  invitedBy: { fullName: string | null; email: string };
};

function serialize(invitation: InvitationWithInviter, now = new Date()) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    /** A PENDING invitation past its expiry can no longer be accepted (resend to renew it). */
    expired: invitation.status === "PENDING" && invitation.expiresAt <= now,
    expiresAt: invitation.expiresAt,
    /** Null until an email provider has actually accepted the message. */
    lastSentAt: invitation.lastSentAt,
    createdAt: invitation.createdAt,
    invitedBy: invitation.invitedBy,
  };
}

export interface InvitationSendResult {
  invitation: ReturnType<typeof serialize>;
  delivery: EmailDelivery;
  /**
   * Development only (never in production): the acceptance link, returned when
   * the email could not be sent so the flow can still be exercised locally.
   */
  devAcceptUrl?: string;
}

/** Email the invitation and record a successful send. Reports the real outcome. */
async function deliver(invitation: InvitationWithInviter, rawToken: string): Promise<InvitationSendResult> {
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: invitation.organizationId },
    select: { name: true },
  });
  const acceptUrl = acceptUrlFor(rawToken);
  const delivery = await sendEmail(
    buildInvitationEmail({
      to: invitation.email,
      organizationName: organization.name,
      invitedByName: invitation.invitedBy.fullName ?? invitation.invitedBy.email,
      role: invitation.role,
      acceptUrl,
      expiresAt: invitation.expiresAt,
    }),
  );

  let current = invitation;
  if (delivery.status === "sent") {
    current = await prisma.organizationInvitation.update({
      where: { id: invitation.id },
      data: { lastSentAt: new Date() },
      include: { invitedBy: invitedBySelect },
    });
  }
  return {
    invitation: serialize(current),
    delivery,
    ...(delivery.status !== "sent" && mailerConfig().exposeLinksWhenUnsent ? { devAcceptUrl: acceptUrl } : {}),
  };
}

export async function createInvitation(
  organizationId: string,
  invitedById: string,
  input: CreateInvitationInput,
): Promise<InvitationSendResult> {
  const email = input.email.toLowerCase();

  // An existing account can be checked now; an address with no account yet is
  // checked again when the invitation is accepted.
  const profile = await prisma.profile.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, workerProfile: { select: { id: true } } },
  });
  if (profile?.workerProfile) {
    throw AppError.conflict(
      "That account is registered as a pharmacy professional and cannot be added to an organization. Use a different email.",
    );
  }
  if (profile) {
    const membership = await prisma.membership.findUnique({
      where: { organizationId_profileId: { organizationId, profileId: profile.id } },
    });
    if (membership?.status === "ACTIVE") {
      throw AppError.conflict("That person is already a member of this organization");
    }
  }

  const token = newToken();
  const fresh = {
    role: input.role,
    tokenHash: token.hash,
    expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    invitedById,
    lastSentAt: null,
  };

  const pending = await prisma.organizationInvitation.findFirst({
    where: { organizationId, email, status: "PENDING" },
  });
  if (pending && pending.expiresAt > new Date()) throw AppError.conflict(ALREADY_INVITED);

  let invitation: InvitationWithInviter;
  try {
    invitation = pending
      ? // An expired invitation is renewed in place (new token, new expiry).
        await prisma.organizationInvitation.update({
          where: { id: pending.id },
          data: fresh,
          include: { invitedBy: invitedBySelect },
        })
      : await prisma.organizationInvitation.create({
          data: { organizationId, email, ...fresh },
          include: { invitedBy: invitedBySelect },
        });
  } catch (err) {
    // Lost a race against another invite for the same address (partial unique index).
    if (isUniqueViolation(err)) throw AppError.conflict(ALREADY_INVITED);
    throw err;
  }

  return deliver(invitation, token.raw);
}

/** Pending invitations (including expired ones awaiting a resend), newest first. */
export async function listInvitations(organizationId: string) {
  const invitations = await prisma.organizationInvitation.findMany({
    where: { organizationId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    include: { invitedBy: invitedBySelect },
  });
  const now = new Date();
  return invitations.map((i) => serialize(i, now));
}

async function pendingInOrgOrThrow(organizationId: string, invitationId: string) {
  const invitation = await prisma.organizationInvitation.findUnique({ where: { id: invitationId } });
  if (!invitation || invitation.organizationId !== organizationId) {
    throw AppError.notFound("Invitation not found");
  }
  if (invitation.status !== "PENDING") {
    throw AppError.conflict(
      invitation.status === "ACCEPTED"
        ? "That invitation has already been accepted"
        : "That invitation has been cancelled",
    );
  }
  return invitation;
}

/** Issue a new link (the old one stops working), restart the expiry and email it again. */
export async function resendInvitation(
  organizationId: string,
  invitationId: string,
): Promise<InvitationSendResult> {
  await pendingInOrgOrThrow(organizationId, invitationId);
  const token = newToken();
  const { count } = await prisma.organizationInvitation.updateMany({
    where: { id: invitationId, organizationId, status: "PENDING" },
    data: { tokenHash: token.hash, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) },
  });
  if (count === 0) throw AppError.conflict("That invitation is no longer pending");
  const invitation = await prisma.organizationInvitation.findUniqueOrThrow({
    where: { id: invitationId },
    include: { invitedBy: invitedBySelect },
  });
  return deliver(invitation, token.raw);
}

/** Cancel a pending invitation; its link stops working. */
export async function revokeInvitation(organizationId: string, invitationId: string) {
  await pendingInOrgOrThrow(organizationId, invitationId);
  const { count } = await prisma.organizationInvitation.updateMany({
    where: { id: invitationId, organizationId, status: "PENDING" },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  if (count === 0) throw AppError.conflict("That invitation is no longer pending");
}

export type InvitationState = "PENDING" | "EXPIRED" | "ACCEPTED" | "REVOKED";

function stateOf(invitation: OrganizationInvitation, now = new Date()): InvitationState {
  if (invitation.status === "PENDING" && invitation.expiresAt <= now) return "EXPIRED";
  return invitation.status;
}

async function findByToken(rawToken: string) {
  const invitation = await prisma.organizationInvitation.findUnique({
    where: { tokenHash: hashInvitationToken(rawToken) },
    include: {
      organization: { select: { id: true, name: true } },
      invitedBy: invitedBySelect,
    },
  });
  if (!invitation) throw AppError.notFound("This invitation link is not valid. Ask for a new invitation.");
  return invitation;
}

/**
 * What the acceptance page shows before the visitor signs in. Public, but only
 * reachable with the secret token from the email.
 */
export async function lookupInvitation(rawToken: string) {
  const invitation = await findByToken(rawToken);
  return {
    state: stateOf(invitation),
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt,
    organization: invitation.organization,
    invitedByName: invitation.invitedBy.fullName ?? invitation.invitedBy.email,
  };
}

export interface AcceptResult {
  organization: { id: string; name: string };
  role: OrgRole;
}

/**
 * Accept an invitation as the signed-in user. The account's email must be the
 * invited address. Works for a brand-new account too (the Profile is created
 * here), so an invitee never has to create an organization of their own.
 * Activating the membership and consuming the invitation are one transaction.
 */
export async function acceptInvitation(auth: AuthContext, input: AcceptInvitationInput): Promise<AcceptResult> {
  const invitation = await findByToken(input.token);

  if (!auth.email || auth.email.trim().toLowerCase() !== invitation.email) {
    throw AppError.forbidden(
      "This invitation was sent to a different email address. Sign in with the invited address to accept it.",
    );
  }

  const state = stateOf(invitation);
  if (state === "ACCEPTED") {
    // Idempotent for the person who accepted (double click, reopened link).
    if (invitation.acceptedById === auth.userId) {
      const membership = await prisma.membership.findUnique({
        where: {
          organizationId_profileId: { organizationId: invitation.organizationId, profileId: auth.userId },
        },
      });
      if (membership?.status === "ACTIVE") {
        return { organization: invitation.organization, role: membership.role };
      }
    }
    throw AppError.conflict("This invitation has already been used.");
  }
  if (state === "REVOKED") {
    throw AppError.conflict("This invitation was cancelled. Ask the organization owner for a new one.");
  }
  if (state === "EXPIRED") {
    throw AppError.conflict("This invitation has expired. Ask the organization owner to send a new one.");
  }

  if (auth.workerProfile) {
    throw AppError.conflict(
      "This account is registered as a pharmacy professional and cannot join an organization. Use a different email.",
    );
  }

  await ensureProfile(auth);

  const role = await runTx(async (tx) => {
    // Claim the invitation first: only one concurrent accept can win.
    const now = new Date();
    const claimed = await tx.organizationInvitation.updateMany({
      where: { id: invitation.id, status: "PENDING", expiresAt: { gt: now } },
      data: { status: "ACCEPTED", acceptedById: auth.userId, acceptedAt: now },
    });
    if (claimed.count === 0) throw AppError.conflict("This invitation is no longer valid.");

    const where = {
      organizationId_profileId: { organizationId: invitation.organizationId, profileId: auth.userId },
    };
    const existing = await tx.membership.findUnique({ where });
    // Already an active member (e.g. added since the invite was sent): keep their role.
    const membership =
      existing?.status === "ACTIVE"
        ? existing
        : await tx.membership.upsert({
            where,
            create: {
              organizationId: invitation.organizationId,
              profileId: auth.userId,
              role: invitation.role,
              status: "ACTIVE",
              invitedEmail: invitation.email,
            },
            update: { role: invitation.role, status: "ACTIVE", invitedEmail: invitation.email },
          });

    if (input.fullName) {
      await tx.profile.updateMany({
        where: { id: auth.userId, fullName: null },
        data: { fullName: input.fullName },
      });
    }
    return membership.role;
  }, "This invitation is no longer valid.");

  return { organization: invitation.organization, role };
}
