import type { Request, Response } from "express";
import { callerFromRequest } from "../../lib/caller.js";
import { getAuth } from "../../middleware/auth.js";
import { resolveMembership } from "../../middleware/rbac.js";
import { AppError } from "../../lib/errors.js";
import * as service from "./changeRequests.service.js";
import type { ListChangeRequestsQuery } from "./changeRequests.schemas.js";

export async function createForApplication(req: Request, res: Response) {
  res.status(201).json(await service.createApplicationChangeRequest(callerFromRequest(req), req.params.id, req.body));
}

export async function createForBooking(req: Request, res: Response) {
  res.status(201).json(await service.createBookingChangeRequest(callerFromRequest(req), req.params.id, req.body));
}

export async function getOne(req: Request, res: Response) {
  res.json(await service.getChangeRequest(callerFromRequest(req), req.params.id));
}

export async function respond(req: Request, res: Response) {
  res.json(await service.respondToChangeRequest(callerFromRequest(req), req.params.id, req.body));
}

export async function counter(req: Request, res: Response) {
  res.status(201).json(await service.counterChangeRequest(callerFromRequest(req), req.params.id, req.body));
}

export async function listForShift(req: Request, res: Response) {
  const { organizationId } = resolveMembership(req);
  res.json(
    await service.listShiftChangeRequests(
      organizationId,
      req.params.id,
      req.query as unknown as ListChangeRequestsQuery,
    ),
  );
}

export async function listMine(req: Request, res: Response) {
  const workerId = getAuth(req).workerProfile?.id;
  if (!workerId) throw AppError.forbidden("A worker profile is required for this action");
  res.json(await service.listWorkerChangeRequests(workerId, req.query as unknown as ListChangeRequestsQuery));
}
