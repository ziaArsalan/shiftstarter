import type { Request, Response } from "express";
import * as service from "./chains.service.js";

export async function listChains(req: Request, res: Response) {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const province = typeof req.query.province === "string" ? req.query.province : undefined;
  res.json({ chains: await service.listChains(search, province) });
}

export async function popularChains(req: Request, res: Response) {
  const province = req.params.province;
  res.json({ chains: await service.popularChains(province) });
}

export async function createChain(req: Request, res: Response) {
  res.status(201).json({ chain: await service.createChain(req.body) });
}

export async function updateChain(req: Request, res: Response) {
  res.json({ chain: await service.updateChain(req.params.id, req.body) });
}

export async function deleteChain(req: Request, res: Response) {
  await service.deleteChain(req.params.id);
  res.status(204).send();
}

export async function uploadLogo(req: Request, res: Response) {
  res.json({ chain: await service.setLogo(req.params.id, req.file) });
}

export async function listChainRequests(_req: Request, res: Response) {
  res.json({ requests: await service.listChainRequests() });
}

export async function resolveChainRequest(req: Request, res: Response) {
  res.json(await service.resolveChainRequest(req.params.organizationId, req.body));
}
