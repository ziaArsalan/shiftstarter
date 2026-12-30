import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import type { ListNotificationsQuery } from "./notifications.schemas.js";

/**
 * In-app notifications, optionally also sent by email (`email`, ADR-020): the
 * email is queued here and sent after commit by notifications.delivery.ts. The writers take a transaction client so the
 * notification commits or rolls back with the change it reports.
 */

/** Notification `type` values written by the marketplace loop. */
export const NotificationType = {
  SHIFT_POSTED: "SHIFT_POSTED",
  SHIFT_CANCELLED: "SHIFT_CANCELLED",
  SHIFT_ASSIGNED: "SHIFT_ASSIGNED",
  SHIFT_FILLED: "SHIFT_FILLED",
  APPLICATION_RECEIVED: "APPLICATION_RECEIVED",
  APPLICATION_REJECTED: "APPLICATION_REJECTED",
  APPLICATION_WITHDRAWN: "APPLICATION_WITHDRAWN",
  CHANGE_REQUEST_RECEIVED: "CHANGE_REQUEST_RECEIVED",
  CHANGE_REQUEST_COUNTERED: "CHANGE_REQUEST_COUNTERED",
  CHANGE_REQUEST_ACCEPTED: "CHANGE_REQUEST_ACCEPTED",
  CHANGE_REQUEST_DECLINED: "CHANGE_REQUEST_DECLINED",
  CHANGE_REQUEST_WITHDRAWN: "CHANGE_REQUEST_WITHDRAWN",
  CHANGE_REQUEST_VOIDED: "CHANGE_REQUEST_VOIDED",
  BOOKING_CHECKED_IN: "BOOKING_CHECKED_IN",
  BOOKING_COMPLETED: "BOOKING_COMPLETED",
  BOOKING_CANCELLED: "BOOKING_CANCELLED",
  // Rewards (ADR-015)
  REWARD_EARNED: "REWARD_EARNED",
  REWARD_REVERSED: "REWARD_REVERSED",
  REWARD_ADJUSTED: "REWARD_ADJUSTED",
  REDEMPTION_SENT: "REDEMPTION_SENT",
  REDEMPTION_CANCELLED: "REDEMPTION_CANCELLED",
  // Payments (ADR-019)
  HOURS_TO_CONFIRM: "HOURS_TO_CONFIRM",
  HOURS_RESOLVED: "HOURS_RESOLVED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  PAYOUT_SENT: "PAYOUT_SENT",
  PAYOUT_SETUP_NEEDED: "PAYOUT_SETUP_NEEDED",
  PAYOUT_REVERSED: "PAYOUT_REVERSED",
  // Messages, ratings and reminders (ADR-022)
  MESSAGE_RECEIVED: "MESSAGE_RECEIVED",
  REVIEW_RECEIVED: "REVIEW_RECEIVED",
  BOOKING_REMINDER: "BOOKING_REMINDER",
  // Problem reports
  DISPUTE_OPENED: "DISPUTE_OPENED",
  DISPUTE_UPDATED: "DISPUTE_UPDATED",
  // Registration
  REGISTRATION_SUBMITTED: "REGISTRATION_SUBMITTED",
  REGISTRATION_VERIFIED: "REGISTRATION_VERIFIED",
  REGISTRATION_REJECTED: "REGISTRATION_REJECTED",
} as const;

export interface NotificationInput {
  userId: string; // Profile id
  type: string;
  title: string;
  body?: string;
  data?: Prisma.InputJsonValue;
  /** Also send it by email, with a button that opens `path` in the org web app. */
  email?: { path: string; button: string };
}

export async function createNotifications(tx: Prisma.TransactionClient, rows: NotificationInput[]) {
  if (rows.length === 0) return;
  const created = await tx.notification.createManyAndReturn({
    select: { id: true },
    data: rows.map((n) => ({
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body ?? null,
      channel: "IN_APP" as const,
      ...(n.data !== undefined ? { data: n.data } : {}),
    })),
  });
  // A multi-row INSERT returns its rows in the order given.
  const emails = rows.flatMap((n, i) => (n.email ? [{ notificationId: created[i]!.id, ...n.email }] : []));
  if (emails.length > 0) {
    const now = new Date();
    await tx.notificationDelivery.createMany({
      data: emails.map((e) => ({ ...e, channel: "EMAIL" as const, nextAttemptAt: now })),
    });
  }
}

/** Single-row convenience wrapper (txn-aware). */
export async function createNotification(tx: Prisma.TransactionClient, row: NotificationInput) {
  await createNotifications(tx, [row]);
}

/** Profile ids of an org's active OWNER/MANAGER members (org-side recipients). */
export async function orgRecipientIds(tx: Prisma.TransactionClient, organizationId: string) {
  const members = await tx.membership.findMany({
    where: { organizationId, status: "ACTIVE", role: { in: ["OWNER", "MANAGER"] } },
    select: { profileId: true },
  });
  return [...new Set(members.map((m) => m.profileId))];
}

/** Profile ids of an org's active OWNERs (who may view and redeem the org's reward account). */
export async function orgOwnerIds(tx: Prisma.TransactionClient, organizationId: string) {
  const members = await tx.membership.findMany({
    where: { organizationId, status: "ACTIVE", role: "OWNER" },
    select: { profileId: true },
  });
  return [...new Set(members.map((m) => m.profileId))];
}

/** Same notification for each recipient. */
export function toEach(userIds: Iterable<string>, row: Omit<NotificationInput, "userId">): NotificationInput[] {
  return [...new Set(userIds)].map((userId) => ({ ...row, userId }));
}

// ---------------------------------------------------------------------------
// Reads (own rows only)
// ---------------------------------------------------------------------------

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  body: true,
  data: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

export async function listNotifications(userId: string, query: ListNotificationsQuery) {
  const where: Prisma.NotificationWhereInput = {
    userId,
    channel: "IN_APP",
    ...(query.unreadOnly ? { readAt: null } : {}),
  };
  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      select: notificationSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, channel: "IN_APP", readAt: null } }),
  ]);
  return { notifications, unreadCount, total, page: query.page, pageSize: query.pageSize };
}

export async function markNotificationRead(userId: string, id: string) {
  const existing = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw AppError.notFound("Notification not found");
  // Idempotent: keep the first read time.
  await prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  return prisma.notification.findUniqueOrThrow({ where: { id }, select: notificationSelect });
}
