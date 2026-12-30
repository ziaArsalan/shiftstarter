import { AppError } from "../../lib/errors.js";
import { runTx, type Tx } from "../../lib/tx.js";
import {
  createNotifications,
  NotificationType,
  orgOwnerIds,
  toEach,
  type NotificationInput,
} from "../notifications/notifications.service.js";
import { ensureAccount, postLedgerLine, type Holder } from "./rewards.ledger.js";
import { getRewardPolicy } from "./rewards.policy.js";
import { plannedShiftRewardLines } from "./rewards.rules.js";

/**
 * Shift Rewards earn + reversal (ADR-015, ARCHITECTURE §7).
 *
 * EARN RULE — all three must hold, re-checked inside ONE transaction holding the
 * booking row lock:
 *   (1) the Booking is COMPLETED;
 *   (2) it has a CHARGE Payment with status SUCCEEDED;
 *   (3) that payment was confirmed by the signed Stripe webhook
 *       (`Payment.webhookConfirmedAt` — never a client redirect).
 *
 * `handlePaymentSettled(bookingId)` is the settlement entry point: the Stripe
 * webhook (M4) — or the non-production simulated settlement (M3b, dev module) —
 * records the webhook-confirmed CHARGE and calls it. Completing a booking also
 * runs the same guard (bookings.service, A3 seam) so event order doesn't
 * matter, but completion ALONE can never earn: without condition (2)+(3) the
 * guard returns PAYMENT_NOT_CONFIRMED and writes nothing.
 *
 * Lines (each idempotent on @@unique(accountId, bookingId, type), so replays
 * are no-ops): worker EARN (policy.workerEarnCents), worker BOOST
 * (Booking.rewardBoostCents snapshot — never the Shift — when > 0), owner EARN
 * (policy.ownerEarnCents) to the ORGANIZATION account.
 */

export type GrantShiftRewardsResult =
  | { granted: true; transactionIds: string[] }
  | { granted: false; reason: "NOT_COMPLETED" | "PAYMENT_NOT_CONFIRMED" | "ALREADY_GRANTED" };

const CONFLICT = "Rewards for this booking were just updated. Try again.";

const fmt = (cents: number) => `$${(Math.abs(cents) / 100).toFixed(2)}`;

async function lockBooking(tx: Tx, bookingId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
  if (rows.length === 0) throw AppError.notFound("Booking not found");
  return tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      workerId: true,
      rewardBoostCents: true,
      shiftId: true,
      worker: { select: { profileId: true } },
      shift: { select: { organizationId: true, title: true } },
    },
  });
}

/** Condition (2) + (3): a SUCCEEDED CHARGE confirmed by the (signed) webhook. */
async function hasConfirmedCharge(tx: Tx, bookingId: string) {
  const charge = await tx.payment.findFirst({
    where: { bookingId, type: "CHARGE", status: "SUCCEEDED", webhookConfirmedAt: { not: null } },
    select: { id: true },
  });
  return charge !== null;
}

/** The guarded earn transaction. Safe to call any number of times, in any order. */
export async function grantShiftRewards(bookingId: string): Promise<GrantShiftRewardsResult> {
  return runTx(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    if (booking.status !== "COMPLETED") return { granted: false, reason: "NOT_COMPLETED" } as const;
    if (!(await hasConfirmedCharge(tx, bookingId))) {
      return { granted: false, reason: "PAYMENT_NOT_CONFIRMED" } as const;
    }

    const policy = await getRewardPolicy(tx);
    const planned = plannedShiftRewardLines(policy, booking);
    const created: { id: string; holder: Holder["type"]; type: string; amountCents: number }[] = [];

    for (const line of planned) {
      const holder: Holder =
        line.holder === "WORKER"
          ? { type: "WORKER", workerId: booking.workerId }
          : { type: "ORGANIZATION", organizationId: booking.shift.organizationId };
      const account = await ensureAccount(tx, holder);
      const existing = await tx.rewardTransaction.findFirst({
        where: { accountId: account.id, bookingId, type: line.type },
        select: { id: true },
      });
      if (existing) continue; // idempotent replay
      const row = await postLedgerLine(tx, {
        accountId: account.id,
        type: line.type,
        amountCents: line.amountCents,
        bookingId,
      });
      created.push({ id: row.id, holder: line.holder, type: line.type, amountCents: line.amountCents });
    }

    if (created.length === 0) return { granted: false, reason: "ALREADY_GRANTED" } as const;

    const data = { bookingId, shiftId: booking.shiftId };
    const notes: NotificationInput[] = [];
    const workerCents = created.filter((c) => c.holder === "WORKER").reduce((s, c) => s + c.amountCents, 0);
    if (workerCents > 0) {
      notes.push({
        userId: booking.worker.profileId,
        type: NotificationType.REWARD_EARNED,
        title: `You earned ${fmt(workerCents)} in Shift Rewards`,
        body: `For your completed shift: ${booking.shift.title}.`,
        data,
        email: { path: "/worker/rewards", button: "View rewards" },
      });
    }
    const orgCents = created.filter((c) => c.holder === "ORGANIZATION").reduce((s, c) => s + c.amountCents, 0);
    if (orgCents > 0) {
      notes.push(
        ...toEach(await orgOwnerIds(tx, booking.shift.organizationId), {
          type: NotificationType.REWARD_EARNED,
          title: `Your pharmacy earned ${fmt(orgCents)} in Shift Rewards`,
          body: `For the completed shift: ${booking.shift.title}.`,
          data,
          email: { path: "/org/rewards", button: "View rewards" },
        }),
      );
    }
    await createNotifications(tx, notes);

    return { granted: true, transactionIds: created.map((c) => c.id) } as const;
  }, CONFLICT);
}

/**
 * Settlement entry point (the ONLY trigger that can complete the earn rule).
 * Call after the webhook-confirmed CHARGE is recorded. Idempotent.
 */
export async function handlePaymentSettled(bookingId: string): Promise<GrantShiftRewardsResult> {
  return grantShiftRewards(bookingId);
}

export interface ReverseResult {
  reversedTransactionIds: string[];
  reversalIds: string[];
}

/**
 * Claw back every EARN/BOOST line of a booking (refund, chargeback, dispute).
 * Writes one REVERSAL line per original (-amount, reversesTransactionId, reason);
 * never edits history. May take a balance negative if it was already redeemed.
 * Each affected holder is notified. Idempotent: already-reversed lines are skipped
 * (reversesTransactionId is unique).
 */
export async function reverseBookingRewards(
  bookingId: string,
  reason: string,
  actorId: string | null = null,
): Promise<ReverseResult> {
  return runTx(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const originals = await tx.rewardTransaction.findMany({
      where: { bookingId, type: { in: ["EARN", "BOOST"] }, reversedBy: null },
      include: { account: { select: { holderType: true, organizationId: true } } },
      orderBy: { createdAt: "asc" },
    });

    const reversalIds: string[] = [];
    let workerCents = 0;
    let orgCents = 0;
    for (const original of originals) {
      const row = await postLedgerLine(tx, {
        accountId: original.accountId,
        type: "REVERSAL",
        amountCents: -original.amountCents,
        reversesTransactionId: original.id,
        reason,
        createdBy: actorId,
      });
      reversalIds.push(row.id);
      if (original.account.holderType === "WORKER") workerCents += original.amountCents;
      else orgCents += original.amountCents;
    }

    const data = { bookingId, shiftId: booking.shiftId, reason };
    const notes: NotificationInput[] = [];
    if (workerCents > 0) {
      notes.push({
        userId: booking.worker.profileId,
        type: NotificationType.REWARD_REVERSED,
        title: `${fmt(workerCents)} in Shift Rewards was reversed`,
        body: `For the shift ${booking.shift.title}. Reason: ${reason}`,
        data,
      });
    }
    if (orgCents > 0) {
      notes.push(
        ...toEach(await orgOwnerIds(tx, booking.shift.organizationId), {
          type: NotificationType.REWARD_REVERSED,
          title: `${fmt(orgCents)} in pharmacy Shift Rewards was reversed`,
          body: `For the shift ${booking.shift.title}. Reason: ${reason}`,
          data,
        }),
      );
    }
    await createNotifications(tx, notes);

    return { reversedTransactionIds: originals.map((o) => o.id), reversalIds };
  }, CONFLICT);
}
