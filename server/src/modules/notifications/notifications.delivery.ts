import { appUrl, sendEmail } from "../../lib/email/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { buildNotificationEmail } from "./notifications.email.js";

/**
 * Email delivery queue (ADR-020). `createNotifications` queues a row in the same
 * transaction as the change it reports; this sends it after commit. A failed
 * email therefore never undoes anything, and a rolled-back change sends nothing.
 *
 * The provider ignores a repeated key for 24 hours. Every retry stays inside
 * that window, so a lost reply cannot send the same email twice.
 */

const MINUTE = 60_000;
/** Waits after attempts 1 to 5. The sixth failure is final, about 11 hours in. */
export const RETRY_DELAYS_MS = [1, 5, 30, 120, 480].map((m) => m * MINUTE);
/** How long one attempt may take before another run may pick the row up. */
const LEASE_MS = 5 * MINUTE;
/** After this the news is stale and the provider's repeat protection is running out. */
const MAX_AGE_MS = 20 * 60 * MINUTE;

export async function deliverEmail(id: string, now = new Date()): Promise<void> {
  // Claim: only one run gets count = 1, and a crash frees the row after the lease.
  const claim = await prisma.notificationDelivery.updateMany({
    where: { id, channel: "EMAIL", status: "PENDING", nextAttemptAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
  });
  if (claim.count === 0) return;
  const d = await prisma.notificationDelivery.findUnique({
    where: { id },
    include: { notification: { include: { user: { select: { email: true, status: true } } } } },
  });
  if (!d) return; // The account was deleted meanwhile.
  // updateMany: the row may disappear while the email is being sent.
  const finish = (data: { status?: "SENT" | "FAILED" | "SKIPPED"; nextAttemptAt: Date | null; lastError: string | null; sentAt?: Date }) =>
    prisma.notificationDelivery.updateMany({ where: { id }, data });

  const { notification: n } = d;
  if (n.user.status !== "ACTIVE") {
    await finish({ status: "SKIPPED", nextAttemptAt: null, lastError: "Account is not active" });
    return;
  }
  if (now.getTime() - d.createdAt.getTime() > MAX_AGE_MS) {
    await finish({ status: "FAILED", nextAttemptAt: null, lastError: "Too old to send" });
    return;
  }

  const bookingId = (n.data as { bookingId?: unknown } | null)?.bookingId;
  const booking =
    typeof bookingId === "string"
      ? await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { agreedStartAt: true, agreedEndAt: true, shift: { select: { location: true } } },
        })
      : null;
  const result = await sendEmail({
    ...buildNotificationEmail({
      to: n.user.email,
      title: n.title,
      body: n.body,
      button: d.button,
      url: appUrl(d.path),
      shift: booking && {
        startAt: booking.agreedStartAt,
        endAt: booking.agreedEndAt,
        locationName: booking.shift.location.name,
        city: booking.shift.location.city,
        province: booking.shift.location.state,
      },
    }),
    idempotencyKey: `notification-${d.id}`,
  });

  if (result.status === "sent") {
    await finish({ status: "SENT", nextAttemptAt: null, lastError: null, sentAt: new Date() });
  } else if (result.reason === "not_configured") {
    // Not kept for later: old news must not go out the day email is switched on.
    await finish({ status: "SKIPPED", nextAttemptAt: null, lastError: "No email provider configured" });
  } else {
    const delay = RETRY_DELAYS_MS[d.attempts - 1];
    await finish({
      ...(delay === undefined ? { status: "FAILED" as const } : {}),
      nextAttemptAt: delay === undefined ? null : new Date(now.getTime() + delay),
      lastError: "The email provider refused it or was unreachable",
    });
    if (delay === undefined) console.error("[email] gave up on a notification email", { deliveryId: id, type: n.type });
  }
}

/** Job: send everything due, one at a time to stay gentle on the provider. */
export async function runEmailJobs(now = new Date()): Promise<void> {
  const due = await prisma.notificationDelivery.findMany({
    where: { channel: "EMAIL", status: "PENDING", nextAttemptAt: { lte: now } },
    select: { id: true },
    orderBy: { nextAttemptAt: "asc" },
    take: 50,
  });
  for (const { id } of due) {
    try {
      await deliverEmail(id, now);
    } catch (err) {
      console.error("[email] delivery failed", { deliveryId: id, err });
    }
  }
}
