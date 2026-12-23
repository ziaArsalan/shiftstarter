import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/errors.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireProfile, requirePlatformRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./registration.controller.js";
import {
  sendOtpSchema,
  verifyOtpSchema,
  stepParamsSchema,
  saveStepSchema,
  saveDeclarationsSchema,
  submitSchema,
} from "./registration.schemas.js";

export const registrationRouter = Router();

registrationRouter.use(requireAuth, requireProfile);

// OTP
registrationRouter.post(
  "/otp/send",
  validate({ body: sendOtpSchema }),
  asyncHandler(controller.sendOtp),
);
registrationRouter.post(
  "/otp/verify",
  validate({ body: verifyOtpSchema }),
  asyncHandler(controller.verifyOtp),
);

// Progress
registrationRouter.get("/progress", asyncHandler(controller.getProgress));

// Save step data
registrationRouter.patch(
  "/step/:step",
  validate({ params: stepParamsSchema, body: saveStepSchema }),
  asyncHandler(controller.saveStep),
);

// Legal declarations
registrationRouter.post(
  "/declarations",
  validate({ body: saveDeclarationsSchema }),
  asyncHandler(controller.saveDeclarations),
);

// Final submit
registrationRouter.post(
  "/submit",
  validate({ body: submitSchema }),
  asyncHandler(controller.submitRegistration),
);

// ── Admin verification queue ─────────────────────────────────────────────

const verificationDecideSchema = z.object({
  action: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(2000).optional(),
  /** With `reject`: the documents that must be replaced. The others stay as they are. */
  rejectedCredentialIds: z.array(z.string().min(1)).max(50).optional(),
});

const verificationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const workerIdParams = z.object({ workerId: z.string().min(1) });

export const adminVerificationRouter = Router();

adminVerificationRouter.use(requireAuth, requirePlatformRole("SUPER_ADMIN"));

adminVerificationRouter.get(
  "/",
  validate({ query: verificationQuerySchema }),
  asyncHandler(controller.listPendingVerifications),
);

adminVerificationRouter.get(
  "/:workerId",
  validate({ params: workerIdParams }),
  asyncHandler(controller.getVerificationDetail),
);

adminVerificationRouter.post(
  "/:workerId/decide",
  validate({ params: workerIdParams, body: verificationDecideSchema }),
  asyncHandler(controller.decideVerification),
);

const revokeSchema = z.object({
  reason: z.string().min(1).max(2000),
});

adminVerificationRouter.post(
  "/:workerId/revoke",
  validate({ params: workerIdParams, body: revokeSchema }),
  asyncHandler(controller.revokeVerification),
);
