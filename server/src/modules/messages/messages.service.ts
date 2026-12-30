import type { BookingStatus, Prisma } from "@prisma/client";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { runTx, type Tx } from "../../lib/tx.js";
import { createNotifications, NotificationType, orgRecipientIds, toEach } from "../notifications/notifications.service.js";
import type { BookingParty } from "../bookings/bookings.rules.js";
import type { ListConversationsQuery, SendMessageInput } from "./messages.schemas.js";

/**
 * Messages (ADR-022): one conversation per booking, between the booked worker
 * and the pharmacy's OWNER/MANAGERs, who share one inbox. A message is "read"
 * once anyone on the other side opens the conversation.
 *
 * The text never goes into a notification or an email: only that there is one.
 */

const HISTORY = 200;
const CLOSED: BookingStatus[] = ["CANCELLED", "NO_SHOW"];

const bookingSelect = {
  id: true,
  status: true,
  shiftId: true,
  workerId: true,
  agreedStartAt: true,
  worker: { select: { profileId: true, profile: { select: { fullName: true } } } },
  shift: {
    select: {
      title: true,
      organizationId: true,
      organization: { select: { name: true } },
      location: { select: { name: true, chain: { select: { name: true } } } },
    },
  },
} satisfies Prisma.BookingSelect;
type BookingRef = Prisma.BookingGetPayload<{ select: typeof bookingSelect }>;

const storeName = (b: BookingRef) =>
  b.shift.location.chain ? `${b.shift.location.chain.name}, ${b.shift.location.name}` : b.shift.organization.name;

/** The booking and which side the caller is on; 404 for anyone else. */
async function loadBooking(caller: Caller, bookingId: string) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: bookingSelect });
  const side: BookingParty | null =
    booking && caller.workerId === booking.workerId
      ? "WORKER"
      : booking && isOrgMemberOf(caller, booking.shift.organizationId)
        ? "ORGANIZATION"
        : null;
  if (!booking || !side) throw AppError.notFound("Booking not found");
  return { booking, side };
}

/** Messages written by the other side, as a filter on `Message`. */
const fromOtherSide = (side: BookingParty, workerProfileId: string): Prisma.MessageWhereInput =>
  side === "WORKER" ? { senderId: { not: workerProfileId } } : { senderId: workerProfileId };

export async function getMessages(caller: Caller, bookingId: string) {
  const { booking, side } = await loadBooking(caller, bookingId);
  const rows = await prisma.message.findMany({
    where: { conversation: { bookingId } },
    include: { sender: { select: { fullName: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: HISTORY,
  });
  return {
    bookingId,
    title: side === "WORKER" ? storeName(booking) : (booking.worker.profile.fullName ?? "Worker"),
    shiftTitle: booking.shift.title,
    shiftDate: booking.agreedStartAt,
    canSend: !CLOSED.includes(booking.status),
    messages: rows.reverse().map((m) => {
      const from: BookingParty = m.senderId === booking.worker.profileId ? "WORKER" : "ORGANIZATION";
      return {
        id: m.id,
        body: m.body,
        /** Written by the viewer's side (a colleague's message counts). */
        mine: from === side,
        senderName: m.sender.fullName,
        createdAt: m.createdAt,
        readAt: m.readAt,
      };
    }),
  };
}

export async function sendMessage(caller: Caller, bookingId: string, input: SendMessageInput) {
  const { side } = await loadBooking(caller, bookingId);
  const conflict = "That message could not be sent. Please try again.";
  await runTx(async (tx) => {
    await tx.conversation.createMany({ data: [{ bookingId }], skipDuplicates: true });
    // Locks the conversation, so two quick messages can't both notify, and moves it to the top of the list.
    const conversation = await tx.conversation.update({ where: { bookingId }, data: { updatedAt: new Date() } });
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: bookingSelect });
    if (CLOSED.includes(booking.status)) {
      throw AppError.conflict("This booking was cancelled, so you can't send new messages.");
    }
    await tx.message.create({ data: { conversationId: conversation.id, senderId: caller.userId, body: input.body } });
    await notifyOtherSide(tx, booking, side);
  }, conflict);
  return getMessages(caller, bookingId);
}

/** One unread notification (and email) per person and booking, however many messages arrive. */
async function notifyOtherSide(tx: Tx, booking: BookingRef, side: BookingParty) {
  const recipients = side === "WORKER" ? await orgRecipientIds(tx, booking.shift.organizationId) : [booking.worker.profileId];
  const waiting = await tx.notification.findMany({
    where: {
      userId: { in: recipients },
      type: NotificationType.MESSAGE_RECEIVED,
      readAt: null,
      data: { path: ["bookingId"], equals: booking.id },
    },
    select: { userId: true },
  });
  const told = new Set(waiting.map((n) => n.userId));
  const from = side === "WORKER" ? (booking.worker.profile.fullName ?? "The worker") : storeName(booking);
  await createNotifications(
    tx,
    toEach(
      recipients.filter((id) => !told.has(id)),
      {
        type: NotificationType.MESSAGE_RECEIVED,
        title: `New message from ${from}`,
        body: `About ${booking.shift.title}.`,
        data: { shiftId: booking.shiftId, bookingId: booking.id },
        email: { path: `/${side === "WORKER" ? "org" : "worker"}/bookings/${booking.id}`, button: "Read and reply" },
      },
    ),
  );
}

/** The caller opened the conversation: the other side's messages, and the caller's own notification, are read. */
export async function markMessagesRead(caller: Caller, bookingId: string) {
  const { booking, side } = await loadBooking(caller, bookingId);
  const readAt = new Date();
  await prisma.$transaction([
    prisma.message.updateMany({
      where: { conversation: { bookingId }, readAt: null, ...fromOtherSide(side, booking.worker.profileId) },
      data: { readAt },
    }),
    prisma.notification.updateMany({
      where: {
        userId: caller.userId,
        type: NotificationType.MESSAGE_RECEIVED,
        readAt: null,
        data: { path: ["bookingId"], equals: bookingId },
      },
      data: { readAt },
    }),
  ]);
}

/** Conversations that have messages, latest first. */
export async function listConversations(caller: Caller, { scope }: ListConversationsQuery) {
  const isOrg = caller.organizationId !== null && isOrgMemberOf(caller, caller.organizationId);
  if (scope === "worker" ? !caller.workerId : !isOrg) throw AppError.forbidden("You can't open these messages");
  const side: BookingParty = scope === "worker" ? "WORKER" : "ORGANIZATION";
  const rows = await prisma.conversation.findMany({
    where: {
      messages: { some: {} },
      booking: scope === "worker" ? { workerId: caller.workerId! } : { shift: { organizationId: caller.organizationId! } },
    },
    include: {
      booking: { select: bookingSelect },
      messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  const unread = await Promise.all(
    rows.map((c) =>
      prisma.message.count({
        where: { conversationId: c.id, readAt: null, ...fromOtherSide(side, c.booking!.worker.profileId) },
      }),
    ),
  );
  return {
    conversations: rows.map((c, i) => {
      const b = c.booking!;
      const last = c.messages[0]!;
      const lastFrom: BookingParty = last.senderId === b.worker.profileId ? "WORKER" : "ORGANIZATION";
      return {
        bookingId: b.id,
        title: side === "WORKER" ? storeName(b) : (b.worker.profile.fullName ?? "Worker"),
        shiftTitle: b.shift.title,
        shiftDate: b.agreedStartAt,
        lastMessage: { body: last.body, mine: lastFrom === side, createdAt: last.createdAt },
        unread: unread[i]!,
      };
    }),
  };
}
