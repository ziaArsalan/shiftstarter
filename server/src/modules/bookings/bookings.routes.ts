import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { callerFromRequest } from "../../lib/caller.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireOrgRole, requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as crController from "../changeRequests/changeRequests.controller.js";
import { createChangeRequestSchema } from "../changeRequests/changeRequests.schemas.js";
import { bookingMessagesRouter } from "../messages/messages.routes.js";
import { createReviewSchema } from "../reviews/reviews.schemas.js";
import { createReview } from "../reviews/reviews.service.js";
import * as service from "./bookings.service.js";
import {
  bookingIdParams,
  listBookingsQuery,
  updateBookingSchema,
  type ListBookingsQuery,
} from "./bookings.schemas.js";

/**
 * /bookings — the booked worker or an org OWNER/MANAGER. Which party the caller
 * acts as (and whether they may see the booking at all) is decided per booking
 * in the service: 404 when neither party, 403 when the party can't take the action.
 */
export const bookingsRouter = Router();

bookingsRouter.use(requireAuth, requireProfile);

bookingsRouter.get(
  "/",
  validate({ query: listBookingsQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.listBookings(callerFromRequest(req), req.query as unknown as ListBookingsQuery));
  }),
);

bookingsRouter.get(
  "/:id",
  validate({ params: bookingIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.getBooking(callerFromRequest(req), req.params.id));
  }),
);

bookingsRouter.patch(
  "/:id",
  validate({ params: bookingIdParams, body: updateBookingSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.updateBooking(callerFromRequest(req), req.params.id, req.body));
  }),
);

// Messages between the two sides (ADR-022).
bookingsRouter.use(bookingMessagesRouter);

// Each side rates the other once, after completion (ADR-022).
bookingsRouter.post(
  "/:id/review",
  validate({ params: bookingIdParams, body: createReviewSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const caller = callerFromRequest(req);
    await createReview(caller, req.params.id, req.body);
    res.status(201).json(await service.getBooking(caller, req.params.id));
  }),
);

// ADR-017 OWNER_TO_WORKER change request on a CONFIRMED booking (built in A2).
bookingsRouter.post(
  "/:id/change-requests",
  requireOrgRole("OWNER", "MANAGER"),
  validate({ params: bookingIdParams, body: createChangeRequestSchema }),
  asyncHandler(crController.createForBooking),
);
