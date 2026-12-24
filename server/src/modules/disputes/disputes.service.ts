import type { DisputeStatus, Prisma } from "@prisma/client";
import type { Caller } from "../../lib/caller.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { runTx } from "../../lib/tx.js";
import { createNotifications, NotificationType, toEach } from "../notifications/notifications.service.js";
import { REASON_LABELS, type DisputeReason, type ListDisputesQuery, type RaiseDisputeInput, type UpdateDisputeInput } from "./disputes.schemas.js";

/**
 * Problem reports: a worker reports one of their own shifts and a super admin
 * answers. One case per shift (Dispute.bookingId is unique); reporting again
 * after an answer reopens that case and keeps what was said before.
 *
 * A report changes no money by itself. An admin acts on it with the existing
 * tools (refund, questioned hours, reward reversal or adjustment).
 */

const ACTIVE: DisputeStatus[] = ["OPEN", "UNDER_REVIEW"];

const include = {
  booking: {
    select: {
      id: true,
      agreedStartAt: true,
      shift: {
        select: {
          title: true,
          location: { select: { name: true, city: true, chain: { select: { name: true } } } },
          organization: { select: { name: true } },
        },
      },
    },
  },
  raisedBy: { select: { fullName: true, email: true } },
} satisfies Prisma.DisputeInclude;

type Row = Prisma.DisputeGetPayload<{ include: typeof include }>;

function serialize(d: Row) {
  const { shift } = d.booking;
  return {
    id: d.id,
    reason: d.reason,
    reasonLabel: REASON_LABELS[d.reason as DisputeReason] ?? d.reason,
    description: d.description,
    status: d.status,
    resolutionNote: d.resolutionNote,
    createdAt: d.createdAt,
    resolvedAt: d.resolvedAt,
    bookingId: d.bookingId,
    shiftDate: d.booking.agreedStartAt,
    shiftTitle: shift.title,
    storeName: shift.location.chain ? `${shift.location.chain.name}, ${shift.location.name}` : shift.organization.name,
  };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function raiseDispute(caller: Caller, input: RaiseDisputeInput) {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    select: { workerId: true, shiftId: true, shift: { select: { title: true } } },
  });
  // Someone else's shift looks the same as one that doesn't exist.
  if (!booking || !caller.workerId || booking.workerId !== caller.workerId) throw AppError.notFound("Booking not found");

  const conflict = "You already have an open report for this shift. We'll reply there.";
  const id = await runTx(async (tx) => {
    const now = new Date();
    const earlier = await tx.dispute.findUnique({ where: { bookingId: input.bookingId } });
    let disputeId: string;
    if (!earlier) {
      const created = await tx.dispute.create({
        data: { bookingId: input.bookingId, raisedByUserId: caller.userId, reason: input.reason, description: input.description },
      });
      disputeId = created.id;
    } else {
      if (ACTIVE.includes(earlier.status)) throw AppError.conflict(conflict);
      const { count } = await tx.dispute.updateMany({
        where: { id: earlier.id, status: earlier.status },
        data: {
          status: "OPEN",
          reason: input.reason,
          resolvedAt: null,
          resolutionNote: null,
          description: [
            earlier.description,
            `ShiftStarter replied ${day(earlier.resolvedAt ?? now)}: ${earlier.resolutionNote ?? ""}`,
            `Follow-up ${day(now)}: ${input.description}`,
          ].join("\n\n"),
        },
      });
      if (count !== 1) throw AppError.conflict(conflict);
      disputeId = earlier.id;
    }
    const admins = await tx.profile.findMany({ where: { platformRole: "SUPER_ADMIN" }, select: { id: true } });
    await createNotifications(
      tx,
      toEach(
        admins.map((a) => a.id),
        {
          type: NotificationType.DISPUTE_OPENED,
          title: `Problem reported: ${REASON_LABELS[input.reason]}`,
          body: booking.shift.title,
          data: { shiftId: booking.shiftId, bookingId: input.bookingId, disputeId },
        },
      ),
    );
    return disputeId;
  }, conflict);
  return { dispute: serialize(await prisma.dispute.findUniqueOrThrow({ where: { id }, include })) };
}

/** The caller's own reports, newest first. */
export async function listMyDisputes(caller: Caller) {
  const rows = await prisma.dispute.findMany({
    where: { raisedByUserId: caller.userId },
    include,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return { disputes: rows.map(serialize) };
}

export async function listDisputes({ filter, page, pageSize }: ListDisputesQuery) {
  const where: Prisma.DisputeWhereInput =
    filter === "ALL" ? {} : { status: filter === "OPEN" ? { in: ACTIVE } : { notIn: ACTIVE } };
  const [rows, total] = await Promise.all([
    prisma.dispute.findMany({
      where,
      include,
      orderBy: [{ createdAt: filter === "OPEN" ? "asc" : "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.dispute.count({ where }),
  ]);
  return {
    disputes: rows.map((d) => ({ ...serialize(d), workerName: d.raisedBy.fullName ?? d.raisedBy.email, workerEmail: d.raisedBy.email })),
    total,
    page,
    pageSize,
  };
}

export async function updateDispute(id: string, input: UpdateDisputeInput) {
  const conflict = "This report was just updated by someone else. Refresh and try again.";
  await runTx(async (tx) => {
    const d = await tx.dispute.findUnique({
      where: { id },
      include: { booking: { select: { shiftId: true, shift: { select: { title: true } } } } },
    });
    if (!d) throw AppError.notFound("Report not found");
    const closing = input.status !== "UNDER_REVIEW";
    const { count } = await tx.dispute.updateMany({
      where: { id, status: closing ? { in: ACTIVE } : "OPEN" },
      data: { status: input.status, ...(closing ? { resolvedAt: new Date(), resolutionNote: input.note } : {}) },
    });
    if (count !== 1) throw AppError.conflict(conflict);
    await createNotifications(tx, [
      {
        userId: d.raisedByUserId,
        type: NotificationType.DISPUTE_UPDATED,
        title: closing ? `We answered your report: ${d.booking.shift.title}` : `We're looking into your report: ${d.booking.shift.title}`,
        body: closing ? input.note : "A person is checking the shift record.",
        data: { shiftId: d.booking.shiftId, bookingId: d.bookingId, disputeId: id },
      },
    ]);
  }, conflict);
  return { dispute: serialize(await prisma.dispute.findUniqueOrThrow({ where: { id }, include })) };
}
