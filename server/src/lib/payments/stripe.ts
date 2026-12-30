import Stripe from "stripe";
import type { AccountState, ChargeRequest, ChargeResult, PaymentEvent, PaymentGateway, TransferRequest } from "./types.js";

/** Stripe adapter (ADR-019): the only file that talks to the Stripe SDK. */

const idOf = (v: string | { id: string } | null | undefined): string | null =>
  v == null ? null : typeof v === "string" ? v : v.id;

/**
 * True when Stripe definitely did NOT do what we asked. Timeouts, connection
 * drops, 5xx, rate limits and key-in-use conflicts are "unknown": retry later.
 */
function isDefinite(err: unknown): err is Stripe.errors.StripeError {
  return err instanceof Stripe.errors.StripeCardError || err instanceof Stripe.errors.StripeInvalidRequestError;
}

/** Safe to show a pharmacy: card errors only. Everything else is our problem, not theirs. */
function chargeReason(err: { type?: string; code?: string | null; message?: string | null } | null | undefined): string {
  if (err?.code === "authentication_required") {
    return "Your bank asked for extra approval. Save the card again, or use a different one.";
  }
  if (err?.type === "card_error" || err?.type === "StripeCardError") return err.message ?? "The card was declined.";
  return "The payment could not be processed.";
}

function intentResult(pi: Stripe.PaymentIntent): ChargeResult {
  return pi.status === "succeeded" || pi.status === "processing"
    ? { status: "submitted", paymentIntentId: pi.id }
    : { status: "failed", paymentIntentId: pi.id, reason: chargeReason(pi.last_payment_error) };
}

function attemptOf(meta: Stripe.Metadata | null): number | null {
  const n = Number(meta?.attempt);
  return meta?.attempt !== undefined && Number.isInteger(n) ? n : null;
}

export function mapEvent(event: Stripe.Event): PaymentEvent {
  const base = { id: event.id, type: event.type };
  switch (event.type) {
    case "checkout.session.completed": {
      const setupIntentId = idOf(event.data.object.setup_intent);
      return event.data.object.mode === "setup" && setupIntentId
        ? { ...base, kind: "CARD_SAVED", setupIntentId }
        : { ...base, kind: "IGNORED" };
    }
    case "payment_intent.succeeded": {
      const pi = event.data.object;
      return {
        ...base,
        kind: "CHARGE_SUCCEEDED",
        paymentId: pi.metadata.paymentId ?? null,
        paymentIntentId: pi.id,
        chargeId: idOf(pi.latest_charge) ?? "",
        amountCents: pi.amount_received,
        currency: pi.currency,
      };
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object;
      return {
        ...base,
        kind: "CHARGE_FAILED",
        paymentId: pi.metadata.paymentId ?? null,
        attempt: attemptOf(pi.metadata),
        paymentIntentId: pi.id,
        reason: chargeReason(pi.last_payment_error),
      };
    }
    case "charge.refunded":
      return {
        ...base,
        kind: "REFUNDED",
        paymentIntentId: idOf(event.data.object.payment_intent),
        refundedCents: event.data.object.amount_refunded,
      };
    case "charge.dispute.created":
    case "charge.dispute.closed":
      return {
        ...base,
        kind: "DISPUTE",
        paymentIntentId: idOf(event.data.object.payment_intent),
        disputeId: event.data.object.id,
      };
    case "account.updated":
      return { ...base, kind: "ACCOUNT_UPDATED", accountId: event.data.object.id };
    default:
      return { ...base, kind: "IGNORED" };
  }
}

/** Accounts v2 sends "thin" events: only the type and the id of what changed. */
export function mapNotification(event: {
  id: string;
  type: string;
  related_object?: { id: string } | null;
}): PaymentEvent {
  const base = { id: event.id, type: event.type };
  const isAccount = event.type === "v2.core.account.updated" || event.type.startsWith("v2.core.account[");
  return isAccount && event.related_object
    ? { ...base, kind: "ACCOUNT_UPDATED", accountId: event.related_object.id }
    : { ...base, kind: "IGNORED" };
}

/** Reads an Accounts v2 account fetched with its recipient configuration and requirements. */
export function accountState(account: Pick<Stripe.V2.Core.Account, "configuration" | "requirements">): AccountState {
  const balance = account.configuration?.recipient?.capabilities?.stripe_balance;
  const transfers = balance?.stripe_transfers?.status;
  // Payouts to the bank are reported separately, and only on some accounts.
  const payouts = balance?.payouts?.status ?? "active";
  if (transfers === "active" && payouts === "active") return "READY";
  // A refused account has nothing left to fill in, but it isn't being checked either.
  if ([transfers, payouts].some((s) => s === "rejected" || s === "unsupported")) return "ACTION_NEEDED";
  if (!account.requirements) return "ACTION_NEEDED";
  const missing = account.requirements.entries?.some(
    (r) => r.awaiting_action_from === "user" && r.minimum_deadline.status !== "eventually_due",
  );
  return missing ? "ACTION_NEEDED" : "CHECKING";
}

function isThin(rawBody: Buffer): boolean {
  try {
    return (JSON.parse(rawBody.toString("utf8")) as { object?: unknown } | null)?.object === "v2.core.event";
  } catch {
    return false;
  }
}

export function createStripeGateway(opts: { secretKey: string; webhookSecrets: string[] }): PaymentGateway {
  const stripe = new Stripe(opts.secretKey, { maxNetworkRetries: 2, timeout: 20_000 });

  return {
    async createCustomer(org) {
      const customer = await stripe.customers.create(
        { name: org.name, email: org.email, metadata: { organizationId: org.id } },
        { idempotencyKey: `customer_${org.id}` },
      );
      return customer.id;
    },

    async createCardSetupUrl({ customerId, successUrl, cancelUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: "setup",
        currency: "cad",
        allowed_payment_method_types: ["card"],
        customer: customerId,
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      if (!session.url) throw new Error("Stripe returned no card setup link");
      return session.url;
    },

    async getSavedCard(setupIntentId) {
      const si = await stripe.setupIntents.retrieve(setupIntentId, { expand: ["payment_method"] });
      const pm = si.payment_method;
      if (!pm || typeof pm === "string") throw new Error("Stripe returned no saved card");
      return {
        customerId: idOf(si.customer),
        paymentMethodId: pm.id,
        brand: pm.card?.brand ?? null,
        last4: pm.card?.last4 ?? null,
      };
    },

    async createWorkerAccount(worker) {
      // Accounts v2: Stripe refuses new v1 accounts where the platform covers losses.
      // Workers only receive transfers, so they need the recipient configuration alone,
      // which Stripe allows only with these responsibilities.
      const account = await stripe.v2.core.accounts.create(
        {
          contact_email: worker.email,
          dashboard: "express",
          identity: { country: "CA", entity_type: "individual" },
          defaults: { responsibilities: { fees_collector: "application", losses_collector: "application" } },
          configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
          metadata: { workerId: worker.id },
        },
        { idempotencyKey: `account_v2_${worker.id}` },
      );
      return account.id;
    },

    async createOnboardingUrl({ accountId, returnUrl, refreshUrl }) {
      const link = await stripe.v2.core.accountLinks.create({
        account: accountId,
        use_case: {
          type: "account_onboarding",
          account_onboarding: { return_url: returnUrl, refresh_url: refreshUrl },
        },
      });
      return link.url;
    },

    async getAccountState(accountId) {
      return accountState(
        await stripe.v2.core.accounts.retrieve(accountId, { include: ["configuration.recipient", "requirements"] }),
      );
    },

    async getPayoutBank(accountId) {
      const { data } = await stripe.accounts.listExternalAccounts(accountId, { limit: 10 });
      const account = data.find((a) => a.default_for_currency) ?? data[0];
      if (!account) return null;
      return { bankName: account.object === "bank_account" ? account.bank_name : account.brand, last4: account.last4 };
    },

    async createDashboardUrl(accountId) {
      return (await stripe.accounts.createLoginLink(accountId)).url;
    },

    async charge(req) {
      try {
        const pi = await stripe.paymentIntents.create(
          {
            amount: req.amountCents,
            currency: req.currency,
            customer: req.customerId,
            payment_method: req.paymentMethodId,
            allowed_payment_method_types: ["card"],
            off_session: true,
            confirm: true,
            description: req.description,
            transfer_group: req.bookingId,
            metadata: { paymentId: req.paymentId, bookingId: req.bookingId, attempt: String(req.attempt) },
          },
          { idempotencyKey: `charge_${req.paymentId}_${req.attempt}` },
        );
        return intentResult(pi);
      } catch (err) {
        if (!isDefinite(err)) throw err;
        if (!(err instanceof Stripe.errors.StripeCardError)) console.error("[stripe] charge refused:", err.message);
        return {
          status: "failed",
          paymentIntentId: err.payment_intent?.id ?? null,
          reason: chargeReason({ type: err.type, code: err.code, message: err.message }),
        };
      }
    },

    async findCharge(req: ChargeRequest, since: Date) {
      const created = { gte: Math.floor(since.getTime() / 1000) - 60 };
      for await (const pi of stripe.paymentIntents.list({ customer: req.customerId, created, limit: 100 })) {
        if (pi.metadata.paymentId === req.paymentId && attemptOf(pi.metadata) === req.attempt) return intentResult(pi);
      }
      return null;
    },

    async transfer(req) {
      try {
        const tr = await stripe.transfers.create(
          {
            amount: req.amountCents,
            currency: req.currency,
            destination: req.accountId,
            // Stripe holds the transfer until this charge's funds are available.
            source_transaction: req.sourceChargeId,
            transfer_group: req.bookingId,
            metadata: { paymentId: req.paymentId, bookingId: req.bookingId },
          },
          { idempotencyKey: `transfer_${req.paymentId}_${req.attempt}` },
        );
        return { status: "sent", transferId: tr.id };
      } catch (err) {
        if (!isDefinite(err)) throw err;
        return { status: "failed", reason: err.message };
      }
    },

    async findTransfer(req: TransferRequest) {
      for await (const tr of stripe.transfers.list({ transfer_group: req.bookingId, limit: 100 })) {
        if (tr.metadata.paymentId === req.paymentId) return tr.id;
      }
      return null;
    },

    async reverseTransfer(transferId) {
      const existing = await stripe.transfers.listReversals(transferId, { limit: 1 });
      if (existing.data[0]) return existing.data[0].id;
      const reversal = await stripe.transfers.createReversal(
        transferId,
        {},
        { idempotencyKey: `reversal_${transferId}` },
      );
      return reversal.id;
    },

    async refund({ paymentId, paymentIntentId, adminId, reason }) {
      try {
        await stripe.refunds.create(
          { payment_intent: paymentIntentId, metadata: { paymentId, adminId, reason } },
          { idempotencyKey: `refund_${paymentId}` },
        );
      } catch (err) {
        if (err instanceof Stripe.errors.StripeError && err.code === "charge_already_refunded") return;
        throw err;
      }
    },

    async getDisputeState(disputeId) {
      const { status } = await stripe.disputes.retrieve(disputeId);
      if (status === "lost") return "lost";
      // An early warning that closed took no money back.
      if (status === "won" || status === "warning_closed") return "won";
      return "open";
    },

    parseEvent(rawBody, signature) {
      // Payment events and worker-account events come from two Stripe endpoints,
      // each with its own secret.
      const thin = isThin(rawBody);
      let last: unknown;
      for (const secret of opts.webhookSecrets) {
        try {
          if (thin) {
            return mapNotification(
              stripe.parseEventNotification(rawBody, signature, secret) as Parameters<typeof mapNotification>[0],
            );
          }
          return mapEvent(stripe.webhooks.constructEvent(rawBody, signature, secret));
        } catch (err) {
          last = err;
        }
      }
      throw last;
    },
  };
}
