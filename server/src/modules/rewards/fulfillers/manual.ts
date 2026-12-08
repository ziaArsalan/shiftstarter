import type { RewardProvider } from "@prisma/client";
import type { Tx } from "../../../lib/tx.js";

/**
 * How a redemption request is fulfilled (ADR-015). Launch = MANUAL: the
 * request waits in the admin queue and the SUPER_ADMIN orders the card by hand
 * in the Tango portal, then marks it SENT. A later `TANGO_API` fulfiller can
 * place the order here instead — no ledger or UI change.
 */
export interface RedemptionFulfiller {
  readonly provider: RewardProvider;
  /** Called inside the request transaction right after the REQUESTED row is created. */
  submit(tx: Tx, redemptionId: string): Promise<void>;
}

export const manualTangoFulfiller: RedemptionFulfiller = {
  provider: "TANGO_MANUAL",
  async submit() {
    // Nothing to do: the request is now visible in the admin queue.
  },
};
