import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireProfile, requireWorker } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { uploadSingle } from "../../middleware/upload.js";
import { availabilityRouter } from "../availability/availability.routes.js";
import { workerPayoutsRouter } from "../payments/payments.routes.js";
import * as controller from "./workers.controller.js";
import * as applicationsController from "../applications/applications.controller.js";
import { listApplicationsQuery } from "../applications/applications.schemas.js";
import * as changeRequestsController from "../changeRequests/changeRequests.controller.js";
import { listChangeRequestsQuery } from "../changeRequests/changeRequests.schemas.js";
import {
  createCredentialSchema,
  credentialIdParams,
  updateWorkerProfileSchema,
} from "./workers.schemas.js";

export const workersRouter = Router();

workersRouter.use(requireAuth, requireProfile);

// Payout setup and pay history (ADR-019).
workersRouter.use("/me", workerPayoutsRouter);

workersRouter.get("/me/profile", requireWorker, asyncHandler(controller.getProfile));
workersRouter.put(
  "/me/profile",
  requireWorker,
  validate({ body: updateWorkerProfileSchema }),
  asyncHandler(controller.updateProfile),
);

workersRouter.get("/me/credentials", requireWorker, asyncHandler(controller.listCredentials));
workersRouter.post(
  "/me/credentials",
  requireWorker,
  uploadSingle,
  validate({ body: createCredentialSchema }),
  asyncHandler(controller.createCredential),
);
workersRouter.delete(
  "/me/credentials/:id",
  requireWorker,
  validate({ params: credentialIdParams }),
  asyncHandler(controller.deleteCredential),
);
// Applications + change requests (M3a A2): own rows only.
workersRouter.get(
  "/me/applications",
  requireWorker,
  validate({ query: listApplicationsQuery }),
  asyncHandler(applicationsController.listMine),
);
workersRouter.get(
  "/me/change-requests",
  requireWorker,
  validate({ query: listChangeRequestsQuery }),
  asyncHandler(changeRequestsController.listMine),
);
// Availability (M3a): own windows only.
workersRouter.use("/me/availability", availabilityRouter);

// Download is owner-or-super-admin; the service enforces ownership, super
// admins may view for credential review.
workersRouter.get(
  "/me/credentials/:id/file",
  validate({ params: credentialIdParams }),
  asyncHandler(controller.downloadCredential),
);
