import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { createStripeGateway } from "../src/lib/payments/stripe.js";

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
