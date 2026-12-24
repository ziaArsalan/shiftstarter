import rateLimit from "express-rate-limit";
import { AppError } from "../lib/errors.js";

/** Throttle the token-bearing invitation endpoints (lookup / accept) per client. */
export const invitationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new AppError("RATE_LIMITED", 429, "Too many attempts. Please try again later."));
  },
});

/** Throttle sensitive auth endpoints to slow credential-stuffing/brute force. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new AppError("RATE_LIMITED", 429, "Too many attempts. Please try again later."));
  },
});

/** The public waitlist form. Loose enough for a class or a store sharing one connection. */
export const waitlistLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new AppError("RATE_LIMITED", 429, "Too many sign-ups from this connection. Please try again in 15 minutes."));
  },
});
