import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { callerFromRequest } from "../../lib/caller.js";
import { requireWorker } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import {
  disputeIdParams,
  listDisputesQuery,
  raiseDisputeSchema,
  updateDisputeSchema,
  type ListDisputesQuery,
} from "./disputes.schemas.js";
import * as service from "./disputes.service.js";

/** Mounted at /workers/me/disputes (auth and profile already checked). */
export const workerDisputesRouter = Router();
workerDisputesRouter.use(requireWorker);

workerDisputesRouter.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.listMyDisputes(callerFromRequest(req)));
  }),
);
workerDisputesRouter.post(
  "/",
  validate({ body: raiseDisputeSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await service.raiseDispute(callerFromRequest(req), req.body));
  }),
);

/** /admin/disputes: mounted inside adminRouter (requireAuth + SUPER_ADMIN). */
export const adminDisputesRouter = Router();

adminDisputesRouter.get(
  "/",
  validate({ query: listDisputesQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.listDisputes(req.query as unknown as ListDisputesQuery));
  }),
);
adminDisputesRouter.patch(
  "/:id",
  validate({ params: disputeIdParams, body: updateDisputeSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.updateDispute(req.params.id, req.body));
  }),
);
