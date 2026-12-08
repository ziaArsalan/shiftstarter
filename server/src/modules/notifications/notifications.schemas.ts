import { z } from "zod";

export const listNotificationsQuery = z.object({
  unreadOnly: z.stringbool().default(false),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const notificationIdParams = z.object({ id: z.string().min(1).max(60) });

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuery>;
