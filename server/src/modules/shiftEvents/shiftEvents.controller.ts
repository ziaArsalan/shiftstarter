import type { Request, Response } from "express";
import { resolveMembership } from "../../middleware/rbac.js";
import { listShiftEvents } from "./shiftEvents.service.js";

export async function listEvents(req: Request, res: Response) {
  const { organizationId } = resolveMembership(req);
  res.json({ events: await listShiftEvents(organizationId, req.params.id) });
}
