/**
 * What the app needs from Stripe (ADR-019). Services depend on this interface,
 * so tests run against a fake and never touch the network.
 *
 * Error contract: a method that moves money returns a `failed` result for a
 * DEFINITE refusal and THROWS when the outcome is unknown (timeout, 5xx). An
 * unknown outcome is looked up (`findCharge` / `findTransfer`) before any retry.
 */

export interface CardDetails {
  customerId: string | null;
  paymentMethodId: string;
  brand: string | null;
  last4: string | null;
}

export type ChargeResult =
  /** Accepted by Stripe. The signed webhook, not this result, confirms payment. */
  | { status: "submitted"; paymentIntentId: string }
  | { status: "failed"; paymentIntentId: string | null; reason: string };

export type TransferResult = { status: "sent"; transferId: string } | { status: "failed"; reason: string };

export interface ChargeRequest {
  paymentId: string;
  bookingId: string;
  attempt: number;
  amountCents: number;
  currency: string;
  customerId: string;
  paymentMethodId: string;
  description: string;
}

export interface TransferRequest {
  paymentId: string;
  bookingId: string;
  attempt: number;
  amountCents: number;
  currency: string;
  accountId: string;
  sourceChargeId: string;
}

/** The webhook events we act on, reduced to the fields we use. */
export type PaymentEvent = { id: string; type: string } & (
  | { kind: "CARD_SAVED"; setupIntentId: string }
  | {
      kind: "CHARGE_SUCCEEDED";
      paymentId: string | null;
      paymentIntentId: string;
      chargeId: string;
      amountCents: number;
      currency: string;
    }
  | { kind: "CHARGE_FAILED"; paymentId: string | null; attempt: number | null; paymentIntentId: string; reason: string }
  | { kind: "REFUNDED"; paymentIntentId: string | null; refundedCents: number }
  | { kind: "DISPUTE"; paymentIntentId: string | null; disputeId: string }
  | { kind: "ACCOUNT_UPDATED"; accountId: string }
  | { kind: "IGNORED" }
);

export type DisputeState = "open" | "won" | "lost";

export interface PayoutBank {
  bankName: string | null;
  last4: string;
}

/** CHECKING: the worker has given everything asked for and Stripe is verifying it. */
export type AccountState = "READY" | "CHECKING" | "ACTION_NEEDED";

export interface PaymentGateway {
  createCustomer(org: { id: string; name: string; email: string }): Promise<string>;
  createCardSetupUrl(req: { customerId: string; successUrl: string; cancelUrl: string }): Promise<string>;
  getSavedCard(setupIntentId: string): Promise<CardDetails>;

  createWorkerAccount(worker: { id: string; email: string }): Promise<string>;
  createOnboardingUrl(req: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<string>;
  getAccountState(accountId: string): Promise<AccountState>;
  /** Where payouts land, for the worker to recognise. Never more than the last four digits. */
  getPayoutBank(accountId: string): Promise<PayoutBank | null>;
  /** One-time link to Stripe's own page, where the worker changes bank details and follows deposits. */
  createDashboardUrl(accountId: string): Promise<string>;

  charge(req: ChargeRequest): Promise<ChargeResult>;
  /** The result of this exact attempt, or null when Stripe never received it. */
  findCharge(req: ChargeRequest, since: Date): Promise<ChargeResult | null>;
  transfer(req: TransferRequest): Promise<TransferResult>;
  findTransfer(req: TransferRequest): Promise<string | null>;
  /** Full reversal. Safe to repeat: returns the existing reversal if there is one. */
  reverseTransfer(transferId: string): Promise<string>;
  /** Full refund of what is left. Safe to repeat. The webhook records the effect. */
  refund(req: { paymentId: string; paymentIntentId: string; adminId: string; reason: string }): Promise<void>;
  getDisputeState(disputeId: string): Promise<DisputeState>;

  /** Verifies the signature over the RAW body. Throws when it does not match. */
  parseEvent(rawBody: Buffer, signature: string): PaymentEvent;
}
