import { z } from "zod";

const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

/** Longest single availability window (a worker adds several for longer spans). */
export const MAX_WINDOW_DAYS = 31;

export const createAvailabilitySchema = z.object({
  startAt: isoDate,
  endAt: isoDate,
});

/** Switch for emergency shifts: free for the next EMERGENCY_HOURS, or not. */
export const sameDaySchema = z.object({ available: z.boolean() });

export const availabilityIdParams = z.object({ id: z.string().min(1).max(60) });

export const listAvailabilityQuery = z.object({
  // By default only current/future windows are listed.
  includePast: z.stringbool().default(false),
});

export type CreateAvailabilityInput = z.infer<typeof createAvailabilitySchema>;
export type ListAvailabilityQuery = z.infer<typeof listAvailabilityQuery>;
