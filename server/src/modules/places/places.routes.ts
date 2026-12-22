import { Router } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import * as controller from "./places.controller.js";

export const placesRouter = Router();

placesRouter.use(requireAuth);
placesRouter.get("/autocomplete", asyncHandler(controller.autocomplete));
placesRouter.get("/details", asyncHandler(controller.placeDetails));
