import { AppError } from "../errors.js";
import type { PaymentGateway } from "./types.js";

/**
 * Process-wide payment settings, free of `config/env.ts` like the mailer: the
 * server configures them once at startup, tests pass a fake gateway. Null means
 * payments are off: shifts work as before and nobody is charged.
 */
export interface PaymentsConfig {
  gateway: PaymentGateway;
  /** Hours a pharmacy has to confirm or question the hours (Q-B2). */
  autoConfirmHours: number;
}

let config: PaymentsConfig | null = null;

export function configurePayments(next: PaymentsConfig | null) {
  config = next;
}

export function paymentsEnabled(): boolean {
  return config !== null;
}

export function paymentsConfig(): PaymentsConfig {
  if (!config) throw AppError.conflict("Payments are not switched on yet.");
  return config;
}
