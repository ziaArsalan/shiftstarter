import { env } from "../../config/env.js";
import type { PaymentsConfig } from "./config.js";
import { createStripeGateway } from "./stripe.js";

/** Payments are on only when both the Stripe key and webhook secret are set (checked in config/env.ts). */
export function paymentsConfigFromEnv(): PaymentsConfig | null {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) return null;
  return {
    gateway: createStripeGateway({
      secretKey: env.STRIPE_SECRET_KEY,
      webhookSecrets: [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((s): s is string => !!s),
    }),
    autoConfirmHours: env.HOURS_AUTO_CONFIRM_HOURS,
  };
}
