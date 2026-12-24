import { z } from "zod";

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "Write a message first").max(2000, "Keep it under 2,000 characters"),
});

export const listConversationsQuery = z.object({
  /** Which side to list, for someone who is both a worker and a pharmacy member. */
  scope: z.enum(["worker", "org"]),
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type ListConversationsQuery = z.infer<typeof listConversationsQuery>;
