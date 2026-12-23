import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/errors.js";
import { invitationLimiter } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { unsubscribeEmail } from "./consent.service.js";
import { CONSENT_WORDING } from "./consent.wording.js";

/** Public: the wording is not secret, and unsubscribing must work without signing in. */
export const consentRouter = Router();

consentRouter.get("/wording", (_req, res) => {
  res.json({ wording: CONSENT_WORDING });
});

// The token travels in the body, so it stays out of access logs. A POST, because
// mail scanners open links and must not unsubscribe people.
consentRouter.post(
  "/unsubscribe",
  invitationLimiter,
  validate({ body: z.object({ token: z.string().min(20).max(100) }) }),
  asyncHandler(async (req, res) => {
    await unsubscribeEmail(req.body.token, { ip: req.ip, userAgent: req.get("user-agent") });
    res.json({ unsubscribed: true });
  }),
);
