import { z } from "zod";
import { optionalText } from "../../lib/validation.js";

export const bookingIdParams = z.object({ id: z.string().min(1).max(60) });

export const listBookingsQuery = z.object({
  // Which side to list. Default: org bookings for an org member, else the worker's own.
  scope: z.enum(["worker", "org"]).optional(),
  status: z.enum(["CONFIRMED", "CHECKED_IN", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
  // By agreed start. Default asc.
  order: z.enum(["asc", "desc"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const updateBookingSchema = z
  .object({
    action: z.enum(["CHECK_IN", "COMPLETE", "CANCEL", "CONFIRM_HOURS", "QUERY_HOURS"]),
    // Free-text reason (shown on the timeline for a cancel).
    note: optionalText(z.string().trim().max(500)),
    // CHECK_IN only, and only when the worker allows it.
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyM: z.number().min(0).max(1_000_000).transform(Math.round),
      })
      .optional(),
  })
  .refine((v) => v.action === "CHECK_IN" || !v.location, {
    path: ["location"],
    message: "Location is only recorded at check-in",
  })
  .refine((v) => v.action !== "QUERY_HOURS" || Boolean(v.note), {
    path: ["note"],
    message: "Say what is wrong with the hours",
  });

export type ListBookingsQuery = z.infer<typeof listBookingsQuery>;
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;
