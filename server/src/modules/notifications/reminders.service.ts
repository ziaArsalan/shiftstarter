import { prisma } from "../../lib/prisma.js";
import { TX_OPTIONS } from "../../lib/tx.js";
import { lockShift } from "../assign/assign.service.js";
import { createNotifications, NotificationType } from "./notifications.service.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * Job: remind the worker about a shift that starts within 24 hours. Someone
 * booked less than a day ahead has only just been told, so they get none. A
 * shift moved to a new time is reminded again.
 */
export async function runReminderJobs(now = new Date()): Promise<void> {
  const soon = await prisma.booking.findMany({
    where: { status: "CONFIRMED", agreedStartAt: { gt: new Date(now.getTime() + HOUR), lte: new Date(now.getTime() + DAY) } },
    select: { id: true, shiftId: true, confirmedAt: true, agreedStartAt: true },
  });
  for (const b of soon) {
    if (b.agreedStartAt.getTime() - b.confirmedAt.getTime() < DAY) continue;
    try {
      await remind(b.id, b.shiftId);
    } catch (err) {
      console.error("[reminders] failed", { bookingId: b.id, err });
    }
  }
}

async function remind(bookingId: string, shiftId: string) {
  const alreadySent = (startAt: Date) => ({
    type: NotificationType.BOOKING_REMINDER,
    AND: [
      { data: { path: ["bookingId"], equals: bookingId } },
      { data: { path: ["startAt"], equals: startAt.toISOString() } },
    ],
  });
  const select = {
    status: true,
    agreedStartAt: true,
    shift: { select: { title: true } },
    worker: { select: { profileId: true } },
  } as const;
  const seen = await prisma.booking.findUnique({ where: { id: bookingId }, select });
  if (!seen || (await prisma.notification.findFirst({ where: { userId: seen.worker.profileId, ...alreadySent(seen.agreedStartAt) } }))) return;
  await prisma.$transaction(async (tx) => {
    // The same lock as cancelling, so a cancelled shift is never reminded and two processes send one.
    await lockShift(tx, shiftId);
    const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select });
    const userId = b.worker.profileId;
    if (b.status !== "CONFIRMED") return;
    if (await tx.notification.findFirst({ where: { userId, ...alreadySent(b.agreedStartAt) }, select: { id: true } })) return;
    await createNotifications(tx, [
      {
        userId,
        type: NotificationType.BOOKING_REMINDER,
        title: `Your shift is coming up: ${b.shift.title}`,
        body: "Check-in opens an hour before the start. If you can't make it, cancel now so the pharmacy can find someone else.",
        data: { shiftId, bookingId, startAt: b.agreedStartAt.toISOString() },
        email: { path: `/worker/bookings/${bookingId}`, button: "View booking" },
      },
    ]);
  }, TX_OPTIONS);
}
