import type { Request, Response } from "express";
import { callerFromRequest } from "../../lib/caller.js";
import { AppError } from "../../lib/errors.js";
import { getAuth } from "../../middleware/auth.js";
import { resolveMembership } from "../../middleware/rbac.js";
import * as service from "./applications.service.js";
import type { ListApplicationsQuery } from "./applications.schemas.js";

export async function apply(req: Request, res: Response) {
  res.status(201).json(await service.applyToShift(callerFromRequest(req), req.params.id, req.body));
}

export async function listMine(req: Request, res: Response) {
  const workerId = getAuth(req).workerProfile?.id;
  if (!workerId) throw AppError.forbidden("A worker profile is required for this action");
  res.json(await service.listMyApplications(workerId, req.query as unknown as ListApplicationsQuery));
}

export async function listForShift(req: Request, res: Response) {
  const { organizationId } = resolveMembership(req);
  res.json(
    await service.listShiftApplications(organizationId, req.params.id, req.query as unknown as ListApplicationsQuery),
  );
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateApplication(callerFromRequest(req), req.params.id, req.body));
}
