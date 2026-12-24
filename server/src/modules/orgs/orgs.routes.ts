import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireOrgRole, requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { orgInvitationsRouter } from "../invitations/invitations.routes.js";
import { orgShiftsRouter } from "../shifts/shifts.routes.js";
import { callerFromRequest } from "../../lib/caller.js";
import { listReviewsAbout } from "../reviews/reviews.service.js";
import { orgBillingRouter } from "../payments/payments.routes.js";
import * as controller from "./orgs.controller.js";
import {
  createLocationSchema,
  locationIdParams,
  memberIdParams,
  updateLocationSchema,
  updateOrgSchema,
} from "./orgs.schemas.js";

export const orgsRouter = Router();

orgsRouter.use(requireAuth, requireProfile);

const ownerOnly = requireOrgRole("OWNER");
const ownerOrManager = requireOrgRole("OWNER", "MANAGER");

// Org profile: both roles can read; only owners edit (incl. chain selection).
orgsRouter.get("/me", ownerOrManager, asyncHandler(controller.getOrg));
orgsRouter.put("/me", ownerOnly, validate({ body: updateOrgSchema }), asyncHandler(controller.updateOrg));

// Members: owner-only. People join by accepting an invitation (ADR-018) — there
// is no direct "add member" endpoint.
orgsRouter.get("/me/members", ownerOnly, asyncHandler(controller.listMembers));
orgsRouter.use("/me/invitations", orgInvitationsRouter);
orgsRouter.delete(
  "/me/members/:id",
  ownerOnly,
  validate({ params: memberIdParams }),
  asyncHandler(controller.removeMember),
);

// Locations: owner or manager.
orgsRouter.get("/me/locations", ownerOrManager, asyncHandler(controller.listLocations));
orgsRouter.post(
  "/me/locations",
  ownerOrManager,
  validate({ body: createLocationSchema }),
  asyncHandler(controller.createLocation),
);
orgsRouter.put(
  "/me/locations/:id",
  ownerOrManager,
  validate({ params: locationIdParams, body: updateLocationSchema }),
  asyncHandler(controller.updateLocation),
);
orgsRouter.delete(
  "/me/locations/:id",
  ownerOrManager,
  validate({ params: locationIdParams }),
  asyncHandler(controller.deleteLocation),
);

// Ratings from workers (ADR-022).
orgsRouter.get(
  "/me/reviews",
  ownerOrManager,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await listReviewsAbout({ targetOrganizationId: callerFromRequest(req).organizationId! }));
  }),
);

// Card, payment history (ADR-019): owner only.
orgsRouter.use("/me", orgBillingRouter);

// Shifts (M3a): owner or manager; boost is owner-only (see shifts.routes.ts).
orgsRouter.use("/me/shifts", orgShiftsRouter);
