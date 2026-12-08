import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./changeRequests.controller.js";
import {
  counterChangeRequestSchema,
  idParams,
  respondChangeRequestSchema,
} from "./changeRequests.schemas.js";

/**
 * /change-requests — worker or org member. Which party the caller acts as is
 * decided per request in the service (404 when the caller is neither party).
 */
export const changeRequestsRouter = Router();

changeRequestsRouter.use(requireAuth, requireProfile);

changeRequestsRouter.get("/:id", validate({ params: idParams }), asyncHandler(controller.getOne));
changeRequestsRouter.patch(
  "/:id",
  validate({ params: idParams, body: respondChangeRequestSchema }),
  asyncHandler(controller.respond),
);
changeRequestsRouter.post(
  "/:id/counter",
  validate({ params: idParams, body: counterChangeRequestSchema }),
  asyncHandler(controller.counter),
);

// POST /bookings/:id/change-requests lives on the bookings router (bookings/bookings.routes.ts).
