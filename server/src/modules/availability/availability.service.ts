import { prisma } from "../../lib/prisma.js";
import { AppError, validationSummary, type ValidationDetail } from "../../lib/errors.js";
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
  return prisma.availability.findMany({
    where: { workerId, ...(query.includePast ? {} : { endAt: { gt: new Date() } }) },
    orderBy: { startAt: "asc" },
    select: { id: true, startAt: true, endAt: true, createdAt: true },
  });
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
