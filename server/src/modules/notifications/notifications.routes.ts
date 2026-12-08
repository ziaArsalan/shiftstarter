import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth, getAuth } from "../../middleware/auth.js";
import { requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { listNotifications, markNotificationRead } from "./notifications.service.js";
import {
  listNotificationsQuery,
  notificationIdParams,
  type ListNotificationsQuery,
} from "./notifications.schemas.js";

/** In-app notifications for the caller (any provisioned user). Mounted at /notifications. */
export const notificationsRouter = Router();

notificationsRouter.use(requireAuth, requireProfile);

notificationsRouter.get(
  "/",
  validate({ query: listNotificationsQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await listNotifications(getAuth(req).userId, req.query as unknown as ListNotificationsQuery));
  }),
);

notificationsRouter.patch(
  "/:id/read",
  validate({ params: notificationIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ notification: await markNotificationRead(getAuth(req).userId, req.params.id) });
  }),
);
