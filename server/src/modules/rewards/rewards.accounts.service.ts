import type { Prisma, RewardRedemptionStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import type { Caller } from "../../lib/caller.js";
import { runTx } from "../../lib/tx.js";
import {
  createNotifications,
  NotificationType,
  orgOwnerIds,
  toEach,
} from "../notifications/notifications.service.js";
import { PENDING_REWARD_STAGES, workerPayStage } from "../payments/payments.rules.js";
import { ensureAccount, holderWhere, lockAccount, postLedgerLine, type Holder } from "./rewards.ledger.js";
import { getRewardPolicy } from "./rewards.policy.js";
import { availableCents, minRedeemCents, redemptionProblem } from "./rewards.rules.js";
import { manualTangoFulfiller } from "./fulfillers/manual.js";

/**
 * Reward accounts, history and the pull-only redemption queue (ADR-015).
 *
 * SCOPING: a WORKER account is visible/redeemable only by that worker; an
 * ORGANIZATION account only by an ACTIVE OWNER of that org (never a MANAGER).
 * Admin functions are mounted behind requirePlatformRole("SUPER_ADMIN").
 */

export type HolderKind = "worker" | "organization";

function holderFor(caller: Caller, kind: HolderKind): Holder {
  if (kind === "worker") {
    if (!caller.workerId) throw AppError.forbidden("A worker profile is required to view worker rewards");
    return { type: "WORKER", workerId: caller.workerId };
  }
  if (!caller.organizationId || caller.orgRole !== "OWNER") {
    throw AppError.forbidden("Only a pharmacy owner can view and redeem the pharmacy's rewards");
  }
  return { type: "ORGANIZATION", organizationId: caller.organizationId };
}

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

const bookingSummarySelect = {
  id: true,
  agreedStartAt: true,
  rewardBoostCents: true,
  shift: { select: { id: true, title: true, location: { select: { name: true, city: true } } } },
} satisfies Prisma.BookingSelect;

const bookingSummarySelectAsInclude = { shift: bookingSummarySelect.shift } satisfies Prisma.BookingInclude;

const lineInclude = {
  booking: { select: bookingSummarySelect },
  reverses: { select: { id: true, type: true, booking: { select: bookingSummarySelect } } },
  redemption: { select: { id: true, sentAt: true, externalRef: true } },
} satisfies Prisma.RewardTransactionInclude;

type LineRow = Prisma.RewardTransactionGetPayload<{ include: typeof lineInclude }>;
type BookingSummary = Prisma.BookingGetPayload<{ select: typeof bookingSummarySelect }>;

function serializeBookingSummary(b: BookingSummary | null) {
  if (!b) return null;
  return {
    bookingId: b.id,
    shiftId: b.shift.id,
    shiftTitle: b.shift.title,
    shiftDate: b.agreedStartAt,
    locationName: b.shift.location.name,
    city: b.shift.location.city,
  };
}

function serializeLine(t: LineRow) {
  return {
    id: t.id,
    type: t.type,
    amountCents: t.amountCents,
    createdAt: t.createdAt,
    reason: t.reason,
    note: t.note,
    /** The shift this line came from (for a REVERSAL: the reversed line's shift). */
    shift: serializeBookingSummary(t.booking ?? t.reverses?.booking ?? null),
    reverses: t.reverses ? { id: t.reverses.id, type: t.reverses.type } : null,
    redemption: t.redemption,
  };
}

const redemptionSelect = {
  id: true,
  amountCents: true,
  provider: true,
  status: true,
  requestedAt: true,
  sentAt: true,
  processedAt: true,
  externalRef: true,
  cancelReason: true,
} satisfies Prisma.RewardRedemptionSelect;

// ---------------------------------------------------------------------------
// Holder reads + request
// ---------------------------------------------------------------------------

/** Completed shifts whose rewards arrive once the pharmacy's payment does. Worker accounts only. */
async function pendingWorkerRewards(workerId: string, baseCents: number) {
  const rows = await prisma.booking.findMany({
    where: {
      workerId,
      status: "COMPLETED",
      hoursConfirmBy: { not: null },
      hoursWaivedAt: null,
      rewardTransactions: { none: { account: { workerId } } },
    },
    include: { ...bookingSummarySelectAsInclude, payments: { select: { type: true, status: true } } },
    orderBy: { agreedStartAt: "desc" },
  });
  return rows
    .filter((b) => PENDING_REWARD_STAGES.includes(workerPayStage(b, b.payments)))
    .map((b) => ({ ...serializeBookingSummary(b)!, amountCents: baseCents + b.rewardBoostCents }));
}

/** What has gone in and out of an account since it was opened. */
async function ledgerTotals(accountId: string) {
  const sums = await prisma.rewardTransaction.groupBy({ by: ["type"], where: { accountId }, _sum: { amountCents: true } });
  const of = (...types: string[]) =>
    sums.filter((s) => types.includes(s.type)).reduce((n, s) => n + (s._sum.amountCents ?? 0), 0);
  return {
    earnedCents: of("EARN", "BOOST", "SIGNUP_BONUS"),
    redeemedCents: Math.abs(of("REDEEM")),
    reversedCents: Math.abs(of("REVERSAL")),
    adjustedCents: of("ADJUST"),
  };
}

/** GET /rewards/:holder — balance, available, minimum, open request, history. */
export async function getMyRewards(caller: Caller, kind: HolderKind, page = 1, pageSize = 50) {
  const holder = holderFor(caller, kind);
  const [account, policy] = await Promise.all([
    prisma.rewardAccount.findUnique({ where: holderWhere(holder) }),
    getRewardPolicy(),
  ]);
  const minCents = minRedeemCents(policy, holder.type);
  const pending = holder.type === "WORKER" ? await pendingWorkerRewards(holder.workerId, policy.workerEarnCents) : [];
  if (!account) {
    return {
      pending,
      totals: { earnedCents: 0, redeemedCents: 0, reversedCents: 0, adjustedCents: 0 },
      account: {
        holderType: holder.type,
        balanceCents: 0,
        heldCents: 0,
        availableCents: 0,
        minRedeemCents: minCents,
        canRequestRedemption: false,
        currency: policy.currency,
      },
      openRedemption: null,
      redemptions: [],
      history: [],
      total: 0,
      page,
      pageSize,
    };
  }

  const [lines, total, redemptions, totals] = await Promise.all([
    prisma.rewardTransaction.findMany({
      where: { accountId: account.id },
      include: lineInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.rewardTransaction.count({ where: { accountId: account.id } }),
    prisma.rewardRedemption.findMany({
      where: { accountId: account.id },
      select: redemptionSelect,
      orderBy: { requestedAt: "desc" },
      take: 20,
    }),
    ledgerTotals(account.id),
  ]);
  const open = redemptions.find((r) => r.status === "REQUESTED") ?? null;
  const held = open?.amountCents ?? 0;
  return {
    pending,
    totals,
    account: {
      holderType: account.holderType,
      balanceCents: account.balanceCents,
      heldCents: held,
      availableCents: availableCents(account.balanceCents, held),
      minRedeemCents: minCents,
      canRequestRedemption:
        redemptionProblem({ balanceCents: account.balanceCents, hasOpenRequest: open !== null, minCents }) === null,
      currency: account.currency,
    },
    openRedemption: open,
    redemptions,
    history: lines.map(serializeLine),
    total,
    page,
    pageSize,
  };
}

/**
 * POST /rewards/:holder/redemptions — pull-only: only ever created when the
 * holder asks. Requests the FULL available balance (partial redemption is an
 * open Bobby question; the amount is stored per request so either answer fits
 * without a schema change). Refused while another request is open or below the
 * minimum ($50 worker / $100 organization, from policy).
 */
export async function requestRedemption(caller: Caller, kind: HolderKind) {
  const holder = holderFor(caller, kind);
  const conflict = "You already have a redemption request waiting.";
  const redemption = await runTx(async (tx) => {
    const created = await ensureAccount(tx, holder);
    const account = await lockAccount(tx, created.id);
    const open = await tx.rewardRedemption.findFirst({
      where: { accountId: account.id, status: "REQUESTED" },
      select: { id: true },
    });
    const policy = await getRewardPolicy(tx);
    const problem = redemptionProblem({
      balanceCents: account.balanceCents,
      hasOpenRequest: open !== null,
      minCents: minRedeemCents(policy, holder.type),
    });
    if (problem) throw AppError.conflict(problem);

    const row = await tx.rewardRedemption.create({
      data: {
        accountId: account.id,
        amountCents: account.balanceCents,
        provider: manualTangoFulfiller.provider,
        status: "REQUESTED",
        requestedById: caller.userId,
      },
      select: redemptionSelect,
    });
    await manualTangoFulfiller.submit(tx, row.id);
    return row;
  }, conflict);
  return { redemption };
}

// ---------------------------------------------------------------------------
// Admin (SUPER_ADMIN only — enforced by the router)
// ---------------------------------------------------------------------------

const adminRedemptionInclude = {
  account: {
    select: {
      id: true,
      holderType: true,
      balanceCents: true,
      worker: { select: { id: true, profile: { select: { fullName: true, email: true } } } },
      organization: { select: { id: true, name: true } },
    },
  },
  requestedBy: { select: { id: true, fullName: true, email: true } },
  processedBy: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.RewardRedemptionInclude;

type AdminRedemptionRow = Prisma.RewardRedemptionGetPayload<{ include: typeof adminRedemptionInclude }>;

function holderLabel(a: AdminRedemptionRow["account"] | AdminAccountRow) {
  return a.holderType === "WORKER"
    ? (a.worker?.profile.fullName ?? a.worker?.profile.email ?? "Worker")
    : (a.organization?.name ?? "Organization");
}

function serializeAdminRedemption(r: AdminRedemptionRow) {
  return {
    id: r.id,
    amountCents: r.amountCents,
    provider: r.provider,
    status: r.status,
    requestedAt: r.requestedAt,
    sentAt: r.sentAt,
    processedAt: r.processedAt,
    externalRef: r.externalRef,
    adminNote: r.adminNote,
    cancelReason: r.cancelReason,
    account: {
      id: r.account.id,
      holderType: r.account.holderType,
      holderName: holderLabel(r.account),
      balanceCents: r.account.balanceCents,
    },
    requestedBy: r.requestedBy,
    processedBy: r.processedBy,
  };
}

/** GET /admin/rewards/redemptions — the queue (oldest first for REQUESTED). */
export async function listRedemptions(query: { status?: RewardRedemptionStatus; page: number; pageSize: number }) {
  const where: Prisma.RewardRedemptionWhereInput = query.status ? { status: query.status } : {};
  const [rows, total] = await Promise.all([
    prisma.rewardRedemption.findMany({
      where,
      include: adminRedemptionInclude,
      orderBy: [{ requestedAt: query.status === "REQUESTED" ? "asc" : "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.rewardRedemption.count({ where }),
  ]);
  return { redemptions: rows.map(serializeAdminRedemption), total, page: query.page, pageSize: query.pageSize };
}

/** Profiles to notify about an account's redemption: the worker, or the org's OWNERs. */
async function accountRecipients(
  tx: Prisma.TransactionClient,
  account: { holderType: string; workerId: string | null; organizationId: string | null },
  requestedById: string,
) {
  if (account.holderType === "WORKER") return [requestedById];
  const owners = await orgOwnerIds(tx, account.organizationId!);
  return [...new Set([requestedById, ...owners])];
}

export type ProcessRedemptionInput =
  | { action: "MARK_SENT"; sentAt: Date; externalRef?: string; adminNote?: string }
  | { action: "CANCEL"; reason: string };

/**
 * PATCH /admin/rewards/redemptions/:id — MARK_SENT posts the REDEEM line (−amount)
 * in the same transaction and notifies the requester; CANCEL releases the hold.
 * Only a REQUESTED request can be processed (conditional update).
 */
export async function processRedemption(adminId: string, id: string, input: ProcessRedemptionInput) {
  const conflict = "This redemption was already processed. Refresh the queue.";
  await runTx(async (tx) => {
    const current = await tx.rewardRedemption.findUnique({
      where: { id },
      include: { account: { select: { id: true, holderType: true, workerId: true, organizationId: true } } },
    });
    if (!current) throw AppError.notFound("Redemption not found");
    await lockAccount(tx, current.accountId);
    const now = new Date();
    const { count } = await tx.rewardRedemption.updateMany({
      where: { id, status: "REQUESTED" },
      data:
        input.action === "MARK_SENT"
          ? {
              status: "SENT",
              sentAt: input.sentAt,
              externalRef: input.externalRef ?? null,
              adminNote: input.adminNote ?? null,
              processedById: adminId,
              processedAt: now,
            }
          : { status: "CANCELLED", cancelReason: input.reason, processedById: adminId, processedAt: now },
    });
    if (count !== 1) throw AppError.conflict(conflict);

    const recipients = await accountRecipients(tx, current.account, current.requestedById);
    const amount = `$${(current.amountCents / 100).toFixed(2)}`;
    if (input.action === "MARK_SENT") {
      await postLedgerLine(tx, {
        accountId: current.accountId,
        type: "REDEEM",
        amountCents: -current.amountCents,
        redemptionId: id,
        createdBy: adminId,
      });
      await createNotifications(
        tx,
        toEach(recipients, {
          type: NotificationType.REDEMPTION_SENT,
          title: `Your ${amount} gift card has been sent`,
          body: `Sent on ${input.sentAt.toISOString().slice(0, 10)}. Check your email for the Tango Card reward.`,
          data: { redemptionId: id },
          email: { path: current.account.holderType === "WORKER" ? "/worker/rewards" : "/org/rewards", button: "View rewards" },
        }),
      );
    } else {
      await createNotifications(
        tx,
        toEach(recipients, {
          type: NotificationType.REDEMPTION_CANCELLED,
          title: `Your ${amount} redemption request was cancelled`,
          body: `Reason: ${input.reason}. Your balance is available again.`,
          data: { redemptionId: id },
        }),
      );
    }
  }, conflict);
  const row = await prisma.rewardRedemption.findUniqueOrThrow({ where: { id }, include: adminRedemptionInclude });
  return { redemption: serializeAdminRedemption(row) };
}

const adminAccountInclude = {
  worker: { select: { id: true, profile: { select: { fullName: true, email: true } } } },
  organization: { select: { id: true, name: true } },
} satisfies Prisma.RewardAccountInclude;

type AdminAccountRow = Prisma.RewardAccountGetPayload<{ include: typeof adminAccountInclude }>;

/** GET /admin/rewards/accounts — every account with its holder and balance. */
export async function listAccounts(query: { page: number; pageSize: number }) {
  const [rows, total] = await Promise.all([
    prisma.rewardAccount.findMany({
      include: adminAccountInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.rewardAccount.count(),
  ]);
  return {
    accounts: rows.map((a) => ({
      id: a.id,
      holderType: a.holderType,
      holderName: holderLabel(a),
      balanceCents: a.balanceCents,
      updatedAt: a.updatedAt,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** POST /admin/rewards/adjust — signed ADJUST line with a mandatory note; holder notified. */
export async function adjustAccount(adminId: string, input: { accountId: string; amountCents: number; note: string }) {
  const tx = await runTx(async (t) => {
    const account = await t.rewardAccount.findUnique({ where: { id: input.accountId } });
    if (!account) throw AppError.notFound("Reward account not found");
    await lockAccount(t, account.id);
    const line = await postLedgerLine(t, {
      accountId: account.id,
      type: "ADJUST",
      amountCents: input.amountCents,
      note: input.note,
      createdBy: adminId,
    });
    const recipients =
      account.holderType === "WORKER"
        ? (
            await t.workerProfile.findMany({ where: { id: account.workerId! }, select: { profileId: true } })
          ).map((w) => w.profileId)
        : await orgOwnerIds(t, account.organizationId!);
    const sign = input.amountCents >= 0 ? "+" : "−";
    await createNotifications(
      t,
      toEach(recipients, {
        type: NotificationType.REWARD_ADJUSTED,
        title: `Shift Rewards adjusted: ${sign}$${(Math.abs(input.amountCents) / 100).toFixed(2)}`,
        body: input.note,
        data: { transactionId: line.id },
      }),
    );
    return line;
  }, "This account was just updated. Try again.");
  const account = await prisma.rewardAccount.findUniqueOrThrow({ where: { id: input.accountId } });
  return { transaction: tx, account: { id: account.id, balanceCents: account.balanceCents } };
}
