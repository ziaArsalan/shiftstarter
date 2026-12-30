import { Router, type Request, type Response } from "express";
import { callerFromRequest } from "../../lib/caller.js";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { messageLimiter } from "../../middleware/rateLimit.js";
import { requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { bookingIdParams } from "../bookings/bookings.schemas.js";
import { listConversationsQuery, sendMessageSchema, type ListConversationsQuery } from "./messages.schemas.js";
import * as service from "./messages.service.js";

/** GET /conversations */
export const conversationsRouter = Router();
conversationsRouter.get(
  "/",
  requireAuth,
  requireProfile,
  validate({ query: listConversationsQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.listConversations(callerFromRequest(req), req.query as unknown as ListConversationsQuery));
  }),
);

/** Mounted inside bookingsRouter (auth and profile already checked). */
export const bookingMessagesRouter = Router();
bookingMessagesRouter.get(
  "/:id/messages",
  validate({ params: bookingIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.getMessages(callerFromRequest(req), req.params.id));
  }),
);
bookingMessagesRouter.post(
  "/:id/messages",
  messageLimiter,
  validate({ params: bookingIdParams, body: sendMessageSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await service.sendMessage(callerFromRequest(req), req.params.id, req.body));
  }),
);
bookingMessagesRouter.post(
  "/:id/messages/read",
  validate({ params: bookingIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    await service.markMessagesRead(callerFromRequest(req), req.params.id);
    res.status(204).end();
  }),
);
