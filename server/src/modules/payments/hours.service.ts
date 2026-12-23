import { AppError } from "../../lib/errors.js";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { paymentsConfig } from "../../lib/payments/config.js";
import { prisma } from "../../lib/prisma.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { lockShift } from "../assign/assign.service.js";
import { createNotifications, NotificationType, orgRecipientIds, toEach } from "../notifications/notifications.service.js";
import { writeShiftEvents } from "../shiftEvents/shiftEvents.service.js";
import { createCharge, processCharge } from "./charges.service.js";
import { hoursOpen } from "./payments.rules.js";

/**
 * Hours confirmation (ADR-019). The pharmacy confirms the AGREED hours (Q-B3),
 * which charges its card. Doing nothing confirms them automatically after
 * `hoursConfirmBy`. Questioning them stops the clock until the pharmacy
 * confirms after all, or an admin decides to charge or waive.
 */

const CONFLICT = "These hours were just updated by someone else. Refresh and try again.";

/** Queue the charge and record the confirmation. Caller holds the shift lock. */
async function confirmInTx(
  tx: Tx,
  bookingId: string,
  actor: { id: string; kind: "ORG_MEMBER" | "SUPER_ADMIN" } | null,
  now: Date,
): Promise<string> {
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
  if (!hoursOpen(booking)) throw AppError.conflict("These hours are not waiting for confirmation.");
  await tx.booking.update({
    where: { id: bookingId },
    data: { hoursConfirmedAt: now, hoursConfirmedById: actor?.id ?? null },
  });
  const paymentId = await createCharge(tx, bookingId, now);
  await writeShiftEvents(tx, [
    {
      shiftId: booking.shiftId,
      type: "HOURS_CONFIRMED",
      actorId: actor?.id ?? null,
      actorKind: actor?.kind ?? "SYSTEM",
      bookingId,
    },
  ]);
  return paymentId;
}

/** The confirmation stands even if this first attempt fails: the job runner tries again. */
async function tryCharge(paymentId: string) {
  try {
    await processCharge(paymentId);
  } catch (err) {
    console.error("[payments] charge failed after confirmation", { paymentId, err });
  }
}

async function orgBooking(caller: Caller, bookingId: string) {
  const b = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { shiftId: true, workerId: true, shift: { select: { organizationId: true } } },
  });
  if (!b) throw AppError.notFound("Booking not found");
  if (isOrgMemberOf(caller, b.shift.organizationId)) return b;
  if (caller.workerId === b.workerId) throw AppError.forbidden("Only the pharmacy can confirm hours");
  throw AppError.notFound("Booking not found");
}

export async function confirmHours(caller: Caller, bookingId: string): Promise<void> {
  const found = await orgBooking(caller, bookingId);
  paymentsConfig();
  const paymentId = await runTx(async (tx) => {
    const { dbNow } = await lockShift(tx, found.shiftId);
    return confirmInTx(tx, bookingId, { id: caller.userId, kind: "ORG_MEMBER" }, dbNow);
  }, CONFLICT);
  await tryCharge(paymentId);
}

export async function queryHours(caller: Caller, bookingId: string, note: string): Promise<void> {
  const found = await orgBooking(caller, bookingId);
  paymentsConfig();
  await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, found.shiftId);
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { worker: { select: { profileId: true } } },
    });
    if (!hoursOpen(booking) || booking.hoursQueriedAt) {
      throw AppError.conflict("These hours are not waiting for confirmation.");
    }
    await tx.booking.update({ where: { id: bookingId }, data: { hoursQueriedAt: dbNow, hoursQueryNote: note } });
    await writeShiftEvents(tx, [
      { shiftId: shift.id, type: "HOURS_QUERIED", actorId: caller.userId, actorKind: "ORG_MEMBER", bookingId, data: { note } },
    ]);
    const admins = await tx.profile.findMany({ where: { platformRole: "SUPER_ADMIN" }, select: { id: true } });
    await createNotifications(tx, [
      ...toEach([booking.worker.profileId], {
        type: NotificationType.HOURS_TO_CONFIRM,
        title: `The pharmacy questioned your hours: ${shift.title}`,
        body: "ShiftStarter will review this before you are paid.",
        data: { shiftId: shift.id, bookingId },
      }),
      ...toEach(
        admins.map((a) => a.id),
        {
          type: NotificationType.HOURS_TO_CONFIRM,
          title: `Hours questioned: ${shift.title}`,
          body: note,
          data: { shiftId: shift.id, bookingId },
        },
      ),
    ]);
  }, CONFLICT);
}

/** An admin settles questioned hours: charge the agreed amount, or charge nothing. */
export async function resolveHours(adminId: string, bookingId: string, decision: "CHARGE" | "WAIVE"): Promise<void> {
  paymentsConfig();
  const found = await prisma.booking.findUnique({ where: { id: bookingId }, select: { shiftId: true } });
  if (!found) throw AppError.notFound("Booking not found");
  const paymentId = await runTx(async (tx) => {
    const { shift, dbNow } = await lockShift(tx, found.shiftId);
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { worker: { select: { profileId: true } } },
    });
    if (!hoursOpen(booking) || !booking.hoursQueriedAt) throw AppError.conflict("These hours are not waiting for a decision.");
    let id: string | null = null;
    if (decision === "CHARGE") {
      id = await confirmInTx(tx, bookingId, { id: adminId, kind: "SUPER_ADMIN" }, dbNow);
    } else {
      await tx.booking.update({ where: { id: bookingId }, data: { hoursWaivedAt: dbNow } });
    }
    await createNotifications(
      tx,
      toEach([booking.worker.profileId, ...(await orgRecipientIds(tx, shift.organizationId))], {
        type: NotificationType.HOURS_RESOLVED,
        title: `Hours reviewed: ${shift.title}`,
        body:
          decision === "CHARGE"
            ? "ShiftStarter reviewed the hours. The agreed amount will be charged and paid."
            : "ShiftStarter reviewed the hours. No payment will be taken for this shift.",
        data: { shiftId: shift.id, bookingId },
      }),
    );
    return id;
  }, CONFLICT);
  if (paymentId) await tryCharge(paymentId);
}

/** Job: confirm hours nobody answered in time. */
export async function autoConfirmDueHours(now = new Date()): Promise<void> {
  const due = await prisma.booking.findMany({
    where: {
      status: "COMPLETED",
      hoursConfirmBy: { lte: now },
      hoursConfirmedAt: null,
      hoursQueriedAt: null,
      hoursWaivedAt: null,
    },
    select: { id: true, shiftId: true },
    orderBy: { hoursConfirmBy: "asc" },
    take: 50,
  });
  for (const b of due) {
    try {
      const paymentId = await runTx(async (tx) => {
        const { dbNow } = await lockShift(tx, b.shiftId);
        const fresh = await tx.booking.findUniqueOrThrow({ where: { id: b.id } });
        // Re-check under the lock: the pharmacy may have just answered.
        if (!hoursOpen(fresh) || fresh.hoursQueriedAt) return null;
        return confirmInTx(tx, b.id, null, dbNow);
      }, CONFLICT);
      if (paymentId) await tryCharge(paymentId);
    } catch (err) {
      console.error("[payments] auto-confirm failed", { bookingId: b.id, err });
    }
  }
}
