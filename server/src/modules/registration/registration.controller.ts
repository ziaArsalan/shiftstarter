import type { Request, Response } from "express";
import { getAuth } from "../../middleware/auth.js";
import * as service from "./registration.service.js";

export async function sendOtp(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(await service.sendOtp(auth));
}

export async function verifyOtp(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(await service.verifyOtp(auth, req.body.code));
}

export async function getProgress(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(await service.getProgress(auth));
}

export async function saveStep(req: Request, res: Response) {
  const auth = getAuth(req);
  const step = Number(req.params.step);
  res.json(await service.saveStep(auth, step, req.body, { ip: req.ip, userAgent: req.get("user-agent") }));
}

export async function saveDeclarations(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(
    await service.saveDeclarations(auth, req.body, {
      ip: req.ip,
      userAgent: req.get("user-agent"),
    }),
  );
}

export async function submitRegistration(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(await service.submitRegistration(auth, req.body.fullName));
}

// Admin endpoints
export async function listPendingVerifications(req: Request, res: Response) {
  const page = Number(req.query.page ?? 1);
  const pageSize = Number(req.query.pageSize ?? 20);
  res.json(await service.listPendingVerifications(page, pageSize));
}

export async function getVerificationDetail(req: Request, res: Response) {
  res.json({ worker: await service.getVerificationDetail(req.params.workerId) });
}

export async function decideVerification(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(
    await service.decideVerification(
      req.params.workerId,
      req.body.action,
      auth.userId,
      req.body.reason,
      req.body.rejectedCredentialIds,
    ),
  );
}

export async function revokeVerification(req: Request, res: Response) {
  const auth = getAuth(req);
  res.json(
    await service.revokeVerification(req.params.workerId, auth.userId, req.body.reason),
  );
}
