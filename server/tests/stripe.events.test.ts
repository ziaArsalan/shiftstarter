import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { accountState, createStripeGateway } from "../src/lib/payments/stripe.js";

/** Accounts v2 "thin" events: signature check and mapping, no network. */
const gateway = createStripeGateway({ secretKey: "sk_test_unused", webhookSecrets: ["whsec_payments", "whsec_accounts"] });

function send(type: string, secret = "whsec_accounts") {
  const payload = JSON.stringify({
    id: "evt_test_1",
    object: "v2.core.event",
    type,
    created: new Date().toISOString(),
    livemode: false,
    related_object: { id: "acct_1", type: "v2.core.account", url: "/v2/core/accounts/acct_1" },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return gateway.parseEvent(Buffer.from(payload), signature);
}

describe("Stripe account notifications", () => {
  it.each([
    "v2.core.account[requirements].updated",
    "v2.core.account[configuration.recipient].capability_status_updated",
  ])("%s re-checks the worker's account", (type) => {
    expect(send(type)).toEqual({ id: "evt_test_1", type, kind: "ACCOUNT_UPDATED", accountId: "acct_1" });
  });

  it("ignores other notifications", () => {
    expect(send("v2.core.account_person.updated").kind).toBe("IGNORED");
  });

  it("refuses a wrong signature", () => {
    expect(() => send("v2.core.account[requirements].updated", "whsec_wrong")).toThrow();
  });
});

describe("worker account state", () => {
  type Account = Parameters<typeof accountState>[0];
  const account = (transfers: string, payouts: string | null, entries: Array<[from: string, due: string]> | null) =>
    ({
      configuration: {
        recipient: {
          capabilities: { stripe_balance: { stripe_transfers: { status: transfers }, ...(payouts ? { payouts: { status: payouts } } : {}) } },
        },
      },
      requirements: entries && {
        entries: entries.map(([from, due]) => ({ awaiting_action_from: from, minimum_deadline: { status: due } })),
      },
    }) as unknown as Account;

  it.each([
    ["everything active", account("active", "active", []), "READY"],
    ["payouts not reported", account("active", null, []), "READY"],
    ["active with something due much later", account("active", "active", [["user", "eventually_due"]]), "READY"],
    ["Stripe verifying", account("active", "pending", [["stripe", "currently_due"]]), "CHECKING"],
    ["nothing listed yet", account("restricted", "restricted", []), "CHECKING"],
    ["a new account", account("restricted", null, [["user", "currently_due"]]), "ACTION_NEEDED"],
    ["an ID photo still wanted", account("active", "restricted", [["stripe", "currently_due"], ["user", "past_due"]]), "ACTION_NEEDED"],
    ["refused", account("rejected", "active", []), "ACTION_NEEDED"],
    ["requirements missing from the reply", account("restricted", null, null), "ACTION_NEEDED"],
  ])("%s", (_, a, state) => {
    expect(accountState(a)).toBe(state);
  });
});
