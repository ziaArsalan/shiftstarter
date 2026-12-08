import type { Request, Response } from "express";
import { getAuth } from "../../middleware/auth.js";
import { resolveMembership } from "../../middleware/rbac.js";
import * as service from "./shifts.service.js";
import * as search from "./search.service.js";
import type { ListOrgShiftsQuery, SearchShiftsQuery } from "./shifts.schemas.js";

function actor(req: Request): service.OrgActor {
  return { organizationId: resolveMembership(req).organizationId, userId: getAuth(req).userId };
}

function searchCaller(req: Request): search.SearchCaller {
  const auth = getAuth(req);
  return { workerProfile: auth.workerProfile, isSuperAdmin: auth.profile?.platformRole === "SUPER_ADMIN" };
}

// ----- Org side: /orgs/me/shifts -----

export async function listOrgShifts(req: Request, res: Response) {
  res.json(await service.listOrgShifts(actor(req).organizationId, req.query as unknown as ListOrgShiftsQuery));
}

export async function getOrgShift(req: Request, res: Response) {
  res.json({ shift: await service.getOrgShift(actor(req).organizationId, req.params.id) });
}

export async function createShift(req: Request, res: Response) {
  res.status(201).json({ shift: await service.createShift(actor(req), req.body) });
}

export async function updateShift(req: Request, res: Response) {
  res.json({ shift: await service.updateShift(actor(req), req.params.id, req.body) });
}

export async function publishShift(req: Request, res: Response) {
  res.json({ shift: await service.publishShift(actor(req), req.params.id) });
}

export async function cancelShift(req: Request, res: Response) {
  res.json({ shift: await service.cancelShift(actor(req), req.params.id, req.body ?? {}) });
}

export async function deleteShift(req: Request, res: Response) {
  await service.deleteShift(actor(req), req.params.id);
  res.status(204).send();
}

export async function matchingWorkers(req: Request, res: Response) {
  const { limit } = req.query as unknown as { limit: number };
  res.json(await service.matchingWorkers(actor(req).organizationId, req.params.id, limit));
}

// ----- Marketplace: /shifts -----

export async function searchShifts(req: Request, res: Response) {
  res.json(await search.searchShifts(searchCaller(req), req.query as unknown as SearchShiftsQuery));
}

export async function getShift(req: Request, res: Response) {
  res.json({ shift: await search.getShiftForCaller(searchCaller(req), req.params.id) });
}
