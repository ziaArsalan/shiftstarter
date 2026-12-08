import type { ActorKind, Prisma, ShiftEventType } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";

/**
 * ShiftEvent writer + timeline read (ADR-017 audit timeline). Append-only: this
 * module only ever INSERTs. Always call the writer with the transaction client
 * of the mutation it records, so the event commits or rolls back with it.
 */

export interface ShiftEventInput {
  shiftId: string;
  type: ShiftEventType;
  actorId: string | null; // Profile id; null = system
  actorKind: ActorKind;
  applicationId?: string | null;
  bookingId?: string | null;
  changeRequestId?: string | null;
  data?: Prisma.InputJsonValue;
}

// Strictly increasing timestamps within this process. A transaction writes
// several events at once, and the DB default (now()) is the same for all of
// them, so the timeline order would otherwise be undefined.
let lastEventTs = 0;
function nextEventTimestamp(): Date {
  const t = Math.max(Date.now(), lastEventTs + 1);
  lastEventTs = t;
  return new Date(t);
}

export async function writeShiftEvents(tx: Prisma.TransactionClient, events: ShiftEventInput[]) {
  if (events.length === 0) return;
  await tx.shiftEvent.createMany({
    data: events.map((e) => ({
      shiftId: e.shiftId,
      type: e.type,
      actorId: e.actorId,
      actorKind: e.actorKind,
      applicationId: e.applicationId ?? null,
      bookingId: e.bookingId ?? null,
      changeRequestId: e.changeRequestId ?? null,
      createdAt: nextEventTimestamp(),
      ...(e.data !== undefined ? { data: e.data } : {}),
    })),
  });
}

/** GET /orgs/me/shifts/:id/events — the shift history timeline, oldest first. */
export async function listShiftEvents(organizationId: string, shiftId: string) {
  const shift = await prisma.shift.findFirst({
    where: { id: shiftId, organizationId },
    select: { id: true },
  });
  if (!shift) throw AppError.notFound("Shift not found");

  const events = await prisma.shiftEvent.findMany({
    where: { shiftId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { actor: { select: { id: true, fullName: true } } },
  });
  return events.map((e) => ({
    id: e.id,
    type: e.type,
    actorKind: e.actorKind,
    actor: e.actor ? { id: e.actor.id, fullName: e.actor.fullName } : null,
    applicationId: e.applicationId,
    bookingId: e.bookingId,
    changeRequestId: e.changeRequestId,
    data: e.data,
    createdAt: e.createdAt,
  }));
}
