import { z } from "zod";

export const createReviewSchema = z.object({
  rating: z.number().int().min(1, "Choose 1 to 5 stars").max(5, "Choose 1 to 5 stars"),
  comment: z.string().trim().max(500, "Keep it under 500 characters").optional(),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
