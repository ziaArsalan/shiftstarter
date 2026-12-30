import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePlatformRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { adminChainsRouter } from "../chains/chains.routes.js";
import { adminRewardsRouter } from "../rewards/rewards.routes.js";
import { adminVerificationRouter } from "../registration/registration.routes.js";
import { adminPaymentsRouter } from "../payments/payments.routes.js";
import { adminDisputesRouter } from "../disputes/disputes.routes.js";
import { adminWaitlistRouter } from "../waitlist/waitlist.routes.js";
import * as controller from "./admin.controller.js";
import {
  credentialIdParams,
  listCredentialsQuery,
  listOrgsQuery,
  listUsersQuery,
  reviewCredentialSchema,
  updateUserSchema,
  userIdParams,
} from "./admin.schemas.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requirePlatformRole("SUPER_ADMIN"));

adminRouter.get("/users", validate({ query: listUsersQuery }), asyncHandler(controller.listUsers));
adminRouter.patch(
  "/users/:id",
  validate({ params: userIdParams, body: updateUserSchema }),
  asyncHandler(controller.updateUser),
);

adminRouter.get("/orgs", validate({ query: listOrgsQuery }), asyncHandler(controller.listOrgs));

adminRouter.get(
  "/credentials",
  validate({ query: listCredentialsQuery }),
  asyncHandler(controller.listCredentials),
);
adminRouter.patch(
  "/credentials/:id",
  validate({ params: credentialIdParams, body: reviewCredentialSchema }),
  asyncHandler(controller.reviewCredential),
);
adminRouter.get(
  "/credentials/:id/file",
  validate({ params: credentialIdParams }),
  asyncHandler(controller.downloadCredential),
);

// Pharmacy-chain catalog management (super-admin CRUD + logo upload).
adminRouter.use("/chains", adminChainsRouter);

// Shift Rewards (ADR-015): policy, redemption queue, accounts, adjust, reverse.
adminRouter.use("/rewards", adminRewardsRouter);

// Payments, refunds and questioned hours (ADR-019).
adminRouter.use("/payments", adminPaymentsRouter);

// Problems workers reported about a shift.
adminRouter.use("/disputes", adminDisputesRouter);

// People who joined the landing page waitlist (ADR-023).
adminRouter.use("/waitlist", adminWaitlistRouter);

// Registration verification queue (Bobby M3 feedback).
adminRouter.use("/verification", adminVerificationRouter);
