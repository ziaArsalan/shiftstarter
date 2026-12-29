import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/errors.js";
import { getAuth, requireAuth } from "../../middleware/auth.js";
import { requireOrgRole, requireProfile, requireWorker, resolveMembership } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as billing from "./billing.service.js";
import { retryCharge } from "./charges.service.js";
import { resolveHours } from "./hours.service.js";

const paging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParams = z.object({ id: z.string().min(1).max(60) });
const pagingOf = (req: Request) => req.query as unknown as billing.Paging;
const orgId = (req: Request) => resolveMembership(req).organizationId;
const workerId = (req: Request) => getAuth(req).workerProfile!.id;

/** Mounted at /orgs/me (auth and profile already checked). Card and history are OWNER only. */
export const orgBillingRouter = Router();
const ownerOnly = requireOrgRole("OWNER");

orgBillingRouter.get(
  "/billing",
  ownerOnly,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.getBilling(orgId(req)));
  }),
);
orgBillingRouter.post(
  "/billing/setup",
  ownerOnly,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.startCardSetup(orgId(req), getAuth(req).userId));
  }),
);
orgBillingRouter.get(
  "/payments",
  ownerOnly,
  validate({ query: paging }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.listOrgPayments(orgId(req), pagingOf(req)));
  }),
);

/** Mounted at /workers/me (auth and profile already checked). */
export const workerPayoutsRouter = Router();

workerPayoutsRouter.get(
  "/payouts",
  requireWorker,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.getPayouts(workerId(req)));
  }),
);
workerPayoutsRouter.post(
  "/payouts/setup",
  requireWorker,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.startPayoutSetup(workerId(req)));
  }),
);
workerPayoutsRouter.post(
  "/payouts/manage",
  requireWorker,
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.managePayouts(workerId(req)));
  }),
);
workerPayoutsRouter.get(
  "/payments",
  requireWorker,
  validate({ query: paging }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.listWorkerPayments(workerId(req), pagingOf(req)));
  }),
);

/** /payments */
export const paymentsRouter = Router();
paymentsRouter.use(requireAuth, requireProfile);
paymentsRouter.post(
  "/:id/retry",
  ownerOnly,
  validate({ params: idParams }),
  asyncHandler(async (req: Request, res: Response) => {
    await retryCharge(orgId(req), req.params.id);
    res.json(await billing.getBilling(orgId(req)));
  }),
);

/** /admin/payments: mounted inside adminRouter (requireAuth + SUPER_ADMIN). */
export const adminPaymentsRouter = Router();

const adminQuery = paging.extend({ filter: z.enum(["ALL", "FAILED", "DISPUTED", "REFUNDED"]).default("ALL") });

adminPaymentsRouter.get(
  "/",
  validate({ query: adminQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    const { filter } = req.query as unknown as { filter: billing.AdminPaymentFilter };
    res.json(await billing.listAdminPayments(filter, pagingOf(req)));
  }),
);
adminPaymentsRouter.get(
  "/hours",
  asyncHandler(async (_req: Request, res: Response) => {
    res.json(await billing.listQueriedHours());
  }),
);
adminPaymentsRouter.patch(
  "/hours/:id",
  validate({ params: idParams, body: z.object({ decision: z.enum(["CHARGE", "WAIVE"]) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    await resolveHours(getAuth(req).userId, req.params.id, req.body.decision);
    res.json(await billing.listQueriedHours());
  }),
);
adminPaymentsRouter.post(
  "/:id/refund",
  validate({ params: idParams, body: z.object({ reason: z.string().trim().min(3).max(400) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await billing.refundPayment(getAuth(req).userId, req.params.id, req.body.reason));
  }),
);
