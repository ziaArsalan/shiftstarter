import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  ownerOnlyFields,
  requireOrgRole,
  requireProfile,
  requireWorker,
  requireWorkerOrSuperAdmin,
} from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./shifts.controller.js";
import * as applicationsController from "../applications/applications.controller.js";
import { applySchema, listApplicationsQuery } from "../applications/applications.schemas.js";
import * as changeRequestsController from "../changeRequests/changeRequests.controller.js";
import { listChangeRequestsQuery } from "../changeRequests/changeRequests.schemas.js";
import * as shiftEventsController from "../shiftEvents/shiftEvents.controller.js";
import {
  cancelShiftSchema,
  createShiftSchema,
  listOrgShiftsQuery,
  matchingWorkersQuery,
  searchShiftsQuery,
  shiftIdParams,
  updateShiftSchema,
} from "./shifts.schemas.js";

/**
 * Org shift management, mounted at /orgs/me/shifts by orgs.routes.ts (which
 * already ran requireAuth + requireProfile). OWNER or MANAGER; the reward
 * boost is OWNER-only (ownerOnlyFields runs before validation so a MANAGER
 * gets a clear 403 rather than a validation error).
 */
export const orgShiftsRouter = Router();

const ownerOrManager = requireOrgRole("OWNER", "MANAGER");
const boostOwnerOnly = ownerOnlyFields("rewardBoostCents");

orgShiftsRouter.use(ownerOrManager);

orgShiftsRouter.get("/", validate({ query: listOrgShiftsQuery }), asyncHandler(controller.listOrgShifts));
orgShiftsRouter.post(
  "/",
  boostOwnerOnly,
  validate({ body: createShiftSchema }),
  asyncHandler(controller.createShift),
);
orgShiftsRouter.get("/:id", validate({ params: shiftIdParams }), asyncHandler(controller.getOrgShift));
orgShiftsRouter.put(
  "/:id",
  boostOwnerOnly,
  validate({ params: shiftIdParams, body: updateShiftSchema }),
  asyncHandler(controller.updateShift),
);
orgShiftsRouter.delete("/:id", validate({ params: shiftIdParams }), asyncHandler(controller.deleteShift));
orgShiftsRouter.post(
  "/:id/publish",
  validate({ params: shiftIdParams }),
  asyncHandler(controller.publishShift),
);
orgShiftsRouter.post(
  "/:id/cancel",
  validate({ params: shiftIdParams, body: cancelShiftSchema }),
  asyncHandler(controller.cancelShift),
);
orgShiftsRouter.get(
  "/:id/matching-workers",
  validate({ params: shiftIdParams, query: matchingWorkersQuery }),
  asyncHandler(controller.matchingWorkers),
);

// A2: applicants (Assign vs Review flag), change requests, audit timeline.
orgShiftsRouter.get(
  "/:id/applications",
  validate({ params: shiftIdParams, query: listApplicationsQuery }),
  asyncHandler(applicationsController.listForShift),
);
orgShiftsRouter.get(
  "/:id/change-requests",
  validate({ params: shiftIdParams, query: listChangeRequestsQuery }),
  asyncHandler(changeRequestsController.listForShift),
);
orgShiftsRouter.get(
  "/:id/events",
  validate({ params: shiftIdParams }),
  asyncHandler(shiftEventsController.listEvents),
);

/** Marketplace search + detail, mounted at /shifts. Workers (and super admin). */
export const shiftsRouter = Router();

shiftsRouter.use(requireAuth, requireProfile, requireWorkerOrSuperAdmin);

shiftsRouter.get("/", validate({ query: searchShiftsQuery }), asyncHandler(controller.searchShifts));
shiftsRouter.get("/:id", validate({ params: shiftIdParams }), asyncHandler(controller.getShift));
shiftsRouter.post(
  "/:id/applications",
  requireWorker,
  validate({ params: shiftIdParams, body: applySchema }),
  asyncHandler(applicationsController.apply),
);
