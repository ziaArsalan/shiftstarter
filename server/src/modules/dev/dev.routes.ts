import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/errors.js";
import { optionalText } from "../../lib/validation.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePlatformRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { simulateRefund, simulateSettlement } from "./dev.service.js";

/**
 * /dev — simulated Stripe events (plan Q-D4). Mounted ONLY when
 * NODE_ENV !== "production" (see routes/index.ts); SUPER_ADMIN only.
 */
export const devRouter = Router();

devRouter.use(requireAuth, requirePlatformRole("SUPER_ADMIN"));

const params = z.object({ bookingId: z.string().min(1).max(60) });
const refundBody = z.object({ reason: optionalText(z.string().trim().max(500)) }).default({});

devRouter.post(
  "/payments/:bookingId/settle",
  validate({ params }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await simulateSettlement(req.params.bookingId));
  }),
);

devRouter.post(
  "/payments/:bookingId/refund",
  validate({ params, body: refundBody }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await simulateRefund(req.params.bookingId, req.body?.reason));
  }),
);
