import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../../lib/errors.js";
import { callerFromRequest } from "../../lib/caller.js";
import { getAuth, requireAuth } from "../../middleware/auth.js";
import { requireProfile } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as accounts from "./rewards.accounts.service.js";
import { getRewardPolicyRow, updateRewardPolicy } from "./rewards.policy.js";
import { reverseBookingRewards } from "./rewards.service.js";
import {
  adjustSchema,
  bookingIdParams,
  historyQuery,
  holderParams,
  listAccountsQuery,
  listRedemptionsQuery,
  processRedemptionSchema,
  redemptionIdParams,
  reverseSchema,
  updatePolicySchema,
} from "./rewards.schemas.js";

type HolderParams = { holder: accounts.HolderKind };
type Paging = { page: number; pageSize: number };

/**
 * /rewards/:holder — the caller's own account. `worker` = their WorkerProfile
 * account; `organization` = their org's account (OWNER only, checked in the service).
 */
export const rewardsRouter = Router();

rewardsRouter.use(requireAuth, requireProfile);

rewardsRouter.get(
  "/:holder",
  validate({ params: holderParams, query: historyQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    const { holder } = req.params as unknown as HolderParams;
    const { page, pageSize } = req.query as unknown as Paging;
    res.json(await accounts.getMyRewards(callerFromRequest(req), holder, page, pageSize));
  }),
);

rewardsRouter.post(
  "/:holder/redemptions",
  validate({ params: holderParams }),
  asyncHandler(async (req: Request, res: Response) => {
    const { holder } = req.params as unknown as HolderParams;
    res.status(201).json(await accounts.requestRedemption(callerFromRequest(req), holder));
  }),
);

/**
 * /admin/rewards — mounted inside adminRouter (requireAuth + SUPER_ADMIN).
 */
export const adminRewardsRouter = Router();

adminRewardsRouter.get(
  "/policy",
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({ policy: await getRewardPolicyRow() });
  }),
);

adminRewardsRouter.put(
  "/policy",
  validate({ body: updatePolicySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await updateRewardPolicy(req.body));
  }),
);

adminRewardsRouter.get(
  "/redemptions",
  validate({ query: listRedemptionsQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await accounts.listRedemptions(req.query as never));
  }),
);

adminRewardsRouter.patch(
  "/redemptions/:id",
  validate({ params: redemptionIdParams, body: processRedemptionSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await accounts.processRedemption(getAuth(req).userId, req.params.id, req.body));
  }),
);

adminRewardsRouter.get(
  "/accounts",
  validate({ query: listAccountsQuery }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await accounts.listAccounts(req.query as unknown as Paging));
  }),
);

adminRewardsRouter.post(
  "/adjust",
  validate({ body: adjustSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await accounts.adjustAccount(getAuth(req).userId, req.body));
  }),
);

// Manual clawback on dispute resolution (ADR-015). Refund/chargeback reversals
// arrive via the Stripe webhook in M4 (simulated by /dev in M3b).
adminRewardsRouter.post(
  "/bookings/:bookingId/reverse",
  validate({ params: bookingIdParams, body: reverseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    res.json(await reverseBookingRewards(req.params.bookingId, req.body.reason, getAuth(req).userId));
  }),
);
