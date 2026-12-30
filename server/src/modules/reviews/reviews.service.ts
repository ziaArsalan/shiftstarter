import type { Prisma } from "@prisma/client";
import { isOrgMemberOf, type Caller } from "../../lib/caller.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { runTx } from "../../lib/tx.js";
import { lockShift } from "../assign/assign.service.js";
import { createNotifications, NotificationType, orgRecipientIds, toEach } from "../notifications/notifications.service.js";
import type { CreateReviewInput } from "./reviews.schemas.js";

/**
 * Ratings (ADR-022): after a completed shift each SIDE rates the other once,
 * 1 to 5 stars with an optional comment. A review can't be edited. The rated
 * side sees stars and comment; a pharmacy looking at an applicant sees only
 * the average and the count.
 */

const include = {
  booking: {
    select: {
      id: true,
      agreedStartAt: true,
      worker: { select: { profile: { select: { fullName: true } } } },
      shift: {
        select: {
          title: true,
          organization: { select: { name: true } },
          location: { select: { name: true, chain: { select: { name: true } } } },
        },
      },
    },
  },
} satisfies Prisma.ReviewInclude;

type Target = { targetUserId: string } | { targetOrganizationId: string };
export interface Rating {
  average: number | null;
  count: number;
}

const round = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

export async function createReview(caller: Caller, bookingId: string, input: CreateReviewInput) {
  const found = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      shiftId: true,
      workerId: true,
      worker: { select: { profileId: true, profile: { select: { fullName: true } } } },
      shift: { select: { title: true, organizationId: true, organization: { select: { name: true } } } },
    },
  });
  const asWorker = found !== null && caller.workerId === found.workerId;
  if (!found || (!asWorker && !isOrgMemberOf(caller, found.shift.organizationId))) throw AppError.notFound("Booking not found");

  const target: Target = asWorker
    ? { targetOrganizationId: found.shift.organizationId }
    : { targetUserId: found.worker.profileId };
  const conflict = "This shift has already been rated.";
  await runTx(async (tx) => {
    // Two managers rating at once must still make one review.
    await lockShift(tx, found.shiftId);
    const { status } = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { status: true } });
    if (status !== "COMPLETED") throw AppError.conflict("You can rate a shift once it is completed.");
    if (await tx.review.findFirst({ where: { bookingId, ...target }, select: { id: true } })) throw AppError.conflict(conflict);
    await tx.review.create({
      data: { bookingId, authorUserId: caller.userId, rating: input.rating, comment: input.comment || null, ...target },
    });
    const recipients = asWorker ? await orgRecipientIds(tx, found.shift.organizationId) : [found.worker.profileId];
    const from = asWorker ? (found.worker.profile.fullName ?? "The worker") : found.shift.organization.name;
    await createNotifications(
      tx,
      toEach(recipients, {
        type: NotificationType.REVIEW_RECEIVED,
        title: `You received a ${input.rating}-star rating`,
        body: `From ${from}, for ${found.shift.title}.`,
        data: { shiftId: found.shiftId, bookingId },
      }),
    );
  }, conflict);
}

export async function getRating(target: Target): Promise<Rating> {
  const r = await prisma.review.aggregate({ where: target, _avg: { rating: true }, _count: true });
  return { average: round(r._avg.rating), count: r._count };
}

/** Average and count for several workers at once, by profile id. */
export async function getWorkerRatings(profileIds: string[]): Promise<Map<string, Rating>> {
  const rows = await prisma.review.groupBy({
    by: ["targetUserId"],
    where: { targetUserId: { in: profileIds } },
    _avg: { rating: true },
    _count: true,
  });
  return new Map(rows.map((r) => [r.targetUserId!, { average: round(r._avg.rating), count: r._count }]));
}

/** Reviews about the caller (worker) or their pharmacy, newest first. */
export async function listReviewsAbout(target: Target) {
  const [rating, rows] = await Promise.all([
    getRating(target),
    prisma.review.findMany({ where: target, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 }),
  ]);
  return {
    ...rating,
    reviews: rows.map((r) => {
      const { shift, worker } = r.booking;
      const store = shift.location.chain ? `${shift.location.chain.name}, ${shift.location.name}` : shift.organization.name;
      return {
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
        bookingId: r.bookingId,
        shiftTitle: shift.title,
        shiftDate: r.booking.agreedStartAt,
        from: "targetUserId" in target ? store : (worker.profile.fullName ?? "Worker"),
      };
    }),
  };
}
