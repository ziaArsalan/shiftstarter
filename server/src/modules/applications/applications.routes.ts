import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireProfile, requireWorker } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./applications.controller.js";
import * as crController from "../changeRequests/changeRequests.controller.js";
import { createChangeRequestSchema } from "../changeRequests/changeRequests.schemas.js";
import { idParams, updateApplicationSchema } from "./applications.schemas.js";

/**
 * /applications — PATCH by the worker (WITHDRAW) or an org OWNER/MANAGER
 * (ASSIGN / REJECT); the service decides which party the caller is.
 * POST /:id/change-requests — worker, own PENDING application.
 * (POST /shifts/:id/applications, GET /workers/me/applications and
 * GET /orgs/me/shifts/:id/applications are mounted on those routers.)
 */
export const applicationsRouter = Router();

applicationsRouter.use(requireAuth, requireProfile);

applicationsRouter.patch(
  "/:id",
  validate({ params: idParams, body: updateApplicationSchema }),
  asyncHandler(controller.update),
);
applicationsRouter.post(
  "/:id/change-requests",
  requireWorker,
  validate({ params: idParams, body: createChangeRequestSchema }),
  asyncHandler(crController.createForApplication),
);
