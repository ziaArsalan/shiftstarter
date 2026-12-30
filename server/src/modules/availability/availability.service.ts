import { prisma } from "../../lib/prisma.js";
import { AppError, validationSummary, type ValidationDetail } from "../../lib/errors.js";
import { runTx } from "../../lib/tx.js";
import { EMERGENCY_HOURS } from "../shifts/shifts.rules.js";
import {
  MAX_WINDOW_DAYS,
  type CreateAvailabilityInput,
  type ListAvailabilityQuery,
} from "./availability.schemas.js";

/**
 * Worker availability windows. Every query is scoped to the caller's own
 * WorkerProfile id (Express bypasses RLS).
 */

export function availabilityIssues(input: CreateAvailabilityInput, now: Date): ValidationDetail[] {
  const issues: ValidationDetail[] = [];
  if (input.endAt.getTime() <= input.startAt.getTime()) {
    issues.push({ path: "endAt", message: "End time must be after the start time" });
  } else if (input.endAt.getTime() - input.startAt.getTime() > MAX_WINDOW_DAYS * 86_400_000) {
    issues.push({ path: "endAt", message: `A window can be at most ${MAX_WINDOW_DAYS} days long` });
  }
  if (input.endAt.getTime() <= now.getTime()) {
    issues.push({ path: "endAt", message: "Availability must end in the future" });
  }
  return issues;
}

export async function listAvailability(workerId: string, query: ListAvailabilityQuery) {
  const now = new Date();
  const availability = await prisma.availability.findMany({
    where: { workerId, ...(query.includePast ? {} : { endAt: { gt: now } }) },
    orderBy: { startAt: "asc" },
    select: { id: true, startAt: true, endAt: true, createdAt: true },
  });
  const current = availability.find((w) => w.startAt <= now && w.endAt > now);
  return { availability, sameDay: { available: current !== undefined, until: current?.endAt ?? null } };
}

/**
 * On: the next EMERGENCY_HOURS become one window, joined with any it touches.
 * Off: those hours are cut out of the worker's windows; later ones stay.
 */
export async function setSameDay(workerId: string, available: boolean) {
  await runTx(async (tx) => {
    // One change at a time per worker, so a double tap can't add two windows.
    await tx.$queryRaw`SELECT "id" FROM "WorkerProfile" WHERE "id" = ${workerId} FOR UPDATE`;
    const from = new Date();
    const to = new Date(from.getTime() + EMERGENCY_HOURS * 3_600_000);
    const touching = await tx.availability.findMany({
      where: { workerId, startAt: { lte: to }, endAt: { gte: from } },
    });
    await tx.availability.deleteMany({ where: { id: { in: touching.map((w) => w.id) } } });
    const windows = available
      ? [
          {
            startAt: new Date(Math.min(from.getTime(), ...touching.map((w) => w.startAt.getTime()))),
            endAt: new Date(Math.max(to.getTime(), ...touching.map((w) => w.endAt.getTime()))),
          },
        ]
      : touching.filter((w) => w.endAt > to).map((w) => ({ startAt: to, endAt: w.endAt }));
    await tx.availability.createMany({ data: windows.map((w) => ({ workerId, ...w })) });
  }, "Your availability just changed. Refresh and try again.");
  return listAvailability(workerId, { includePast: false });
}

export async function createAvailability(workerId: string, input: CreateAvailabilityInput) {
  const issues = availabilityIssues(input, new Date());
  if (issues.length) throw AppError.validation(validationSummary(issues), issues);

  const overlapping = await prisma.availability.findFirst({
    where: { workerId, startAt: { lt: input.endAt }, endAt: { gt: input.startAt } },
    select: { id: true },
  });
  if (overlapping) {
    throw AppError.conflict("This overlaps a window you already added. Edit or remove that one first.");
  }

  return prisma.availability.create({
    data: { workerId, startAt: input.startAt, endAt: input.endAt },
    select: { id: true, startAt: true, endAt: true, createdAt: true },
  });
}

export async function deleteAvailability(workerId: string, id: string) {
  const { count } = await prisma.availability.deleteMany({ where: { id, workerId } });
  if (count === 0) throw AppError.notFound("Availability window not found");
}
