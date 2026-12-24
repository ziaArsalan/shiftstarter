import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { waitlistLimiter } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { joinWaitlistSchema, listWaitlistQuery, type ListWaitlistQuery } from "./waitlist.schemas.js";
import * as service from "./waitlist.service.js";

/** Public: the landing page form. */
export const waitlistRouter = Router();

waitlistRouter.post(
  "/",
  waitlistLimiter,
  validate({ body: joinWaitlistSchema }),
  asyncHandler(async (req, res) => {
    await service.joinWaitlist(req.body, { ip: req.ip, userAgent: req.get("user-agent") });
    res.status(201).json({ joined: true });
  }),
);

/** /admin/waitlist: mounted inside adminRouter (requireAuth + SUPER_ADMIN). */
export const adminWaitlistRouter = Router();

adminWaitlistRouter.get(
  "/",
  validate({ query: listWaitlistQuery }),
  asyncHandler(async (req, res) => {
    res.json(await service.listWaitlist(req.query as unknown as ListWaitlistQuery));
  }),
);
