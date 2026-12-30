import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { getAuth } from "../../middleware/auth.js";
import { requireWorker } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as service from "./availability.service.js";
import {
  availabilityIdParams,
  createAvailabilitySchema,
  listAvailabilityQuery,
  sameDaySchema,
  type ListAvailabilityQuery,
} from "./availability.schemas.js";

/** Mounted at /workers/me/availability (workers.routes.ts ran requireAuth + requireProfile). */
export const availabilityRouter = Router();

availabilityRouter.use(requireWorker);

function workerId(req: Request): string {
  // requireWorker guarantees the worker profile is loaded.
  return getAuth(req).workerProfile!.id;
}

availabilityRouter.get(
  "/",
  validate({ query: listAvailabilityQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as ListAvailabilityQuery;
    res.json(await service.listAvailability(workerId(req), query));
  }),
);

availabilityRouter.post(
  "/",
  validate({ body: createAvailabilitySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json({ availability: await service.createAvailability(workerId(req), req.body) });
  }),
);

availabilityRouter.put(
  "/same-day",
  validate({ body: sameDaySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.setSameDay(workerId(req), req.body.available));
  }),
);

availabilityRouter.delete(
  "/:id",
  validate({ params: availabilityIdParams }),
  asyncHandler(async (req: Request, res: Response) => {
    await service.deleteAvailability(workerId(req), req.params.id);
    res.status(204).send();
  }),
);
