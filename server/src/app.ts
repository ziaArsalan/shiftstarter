import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { AppError, errorHandler } from "./lib/errors.js";
import { mailerConfigFromEnv } from "./lib/email/fromEnv.js";
import { configureMailer } from "./lib/email/mailer.js";
import { configurePayments } from "./lib/payments/config.js";
import { paymentsConfigFromEnv } from "./lib/payments/fromEnv.js";
import { withoutStripeIds } from "./lib/payments/redact.js";
import { stripeWebhook } from "./modules/payments/payments.webhook.js";
import { apiRouter } from "./routes/index.js";

/**
 * Builds the Express app. Feature routes live under /api/v1.
 * See docs/ARCHITECTURE.md §6 for the API surface.
 */
export function createApp(): Express {
  const app = express();
  configureMailer(mailerConfigFromEnv());
  configurePayments(paymentsConfigFromEnv());

  app.set("json replacer", withoutStripeIds);
  // The local reverse proxy adds the visitor's address. Without this, req.ip is 127.0.0.1 for
  // everyone: useless as legal proof, and all visitors would share one rate limit.
  app.set("trust proxy", "loopback");

  app.use(helmet());
  const allowedOrigins = new Set(env.CLIENT_ORIGIN);
  app.use(
    cors({
      // Allow-list: a listed origin gets the CORS headers; any other browser origin gets
      // none, so the browser blocks the response. Requests without an Origin header
      // (curl, server-to-server, native mobile fetch) are not subject to CORS.
      origin(origin, callback) {
        callback(null, !origin || allowedOrigins.has(origin));
      },
      // Supabase sessions ride in the Authorization header, not cookies.
      credentials: false,
    }),
  );
  // Before express.json(): Stripe signs the raw request body.
  app.post("/api/v1/webhooks/stripe", express.raw({ type: "application/json", limit: "1mb" }), stripeWebhook);
  app.use(express.json({ limit: "1mb" }));

  // Health check — unchanged from the M1 scaffold.
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "pharmacy-marketplace-api", version: "0.1.0" });
  });

  app.use("/api/v1", apiRouter);

  // Unknown route under the API -> 404 in the standard error shape.
  app.use((_req, _res, next) => {
    next(AppError.notFound("Route not found"));
  });

  app.use(errorHandler);

  return app;
}
