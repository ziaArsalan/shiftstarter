import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { getAuth, requireAuth } from "../../middleware/auth.js";
import { invitationLimiter } from "../../middleware/rateLimit.js";
import { requireOrgRole, resolveMembership } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  invitationIdParams,
  lookupInvitationSchema,
} from "./invitations.schemas.js";
import * as service from "./invitations.service.js";

/**
 * Owner side — mounted at /orgs/me/invitations behind requireAuth + requireProfile
 * (see orgs.routes.ts). Acts on the caller's active organization. Owner-only.
 */
export const orgInvitationsRouter = Router();

orgInvitationsRouter.use(requireOrgRole("OWNER"));

orgInvitationsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { organizationId } = resolveMembership(req);
    res.json({ invitations: await service.listInvitations(organizationId) });
  }),
);

orgInvitationsRouter.post(
  "/",
  validate({ body: createInvitationSchema }),
  asyncHandler(async (req, res) => {
    const { organizationId } = resolveMembership(req);
    res.status(201).json(await service.createInvitation(organizationId, getAuth(req).userId, req.body));
  }),
);

orgInvitationsRouter.post(
  "/:id/resend",
  validate({ params: invitationIdParams }),
  asyncHandler(async (req, res) => {
    const { organizationId } = resolveMembership(req);
    res.json(await service.resendInvitation(organizationId, req.params.id));
  }),
);

orgInvitationsRouter.delete(
  "/:id",
  validate({ params: invitationIdParams }),
  asyncHandler(async (req, res) => {
    const { organizationId } = resolveMembership(req);
    await service.revokeInvitation(organizationId, req.params.id);
    res.status(204).send();
  }),
);

/**
 * Recipient side — mounted at /invitations. The token is sent in the request
 * body, never in the URL, so it does not land in access logs. Both routes are
 * rate limited (token guessing is infeasible at 256 bits; this caps abuse).
 */
export const invitationsRouter = Router();

invitationsRouter.use(invitationLimiter);

// Public: what the acceptance page shows before sign-in.
invitationsRouter.post(
  "/lookup",
  validate({ body: lookupInvitationSchema }),
  asyncHandler(async (req, res) => {
    res.json({ invitation: await service.lookupInvitation(req.body.token) });
  }),
);

// Signed in, but NOT requireProfile: a brand-new account accepts before it has a Profile.
invitationsRouter.post(
  "/accept",
  requireAuth,
  validate({ body: acceptInvitationSchema }),
  asyncHandler(async (req, res) => {
    res.json(await service.acceptInvitation(getAuth(req), req.body));
  }),
);
