import { prisma } from "./prisma.js";

export const FunnelEvent = {
  REG_STARTED: "reg_started",
  OTP_REQUESTED: "otp_requested",
  OTP_VERIFIED: "otp_verified",
  STEP_COMPLETED: "step_completed",
  STEP_SKIPPED: "step_skipped",
  STEP_RETURNED: "step_returned",
  DOC_UPLOADED: "doc_uploaded",
  REG_SUBMITTED: "reg_submitted",
  REG_ABANDONED: "reg_abandoned",
  REG_VERIFIED: "reg_verified",
  REG_REJECTED: "reg_rejected",
} as const;

export type FunnelEventType = (typeof FunnelEvent)[keyof typeof FunnelEvent];

export async function trackFunnelEvent(
  profileId: string,
  event: FunnelEventType,
  meta?: Record<string, unknown>,
) {
  try {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "AnalyticsEvent" (id, "profileId", event, meta, "createdAt")
       VALUES (gen_random_uuid(), $1, $2, $3, NOW())`,
      profileId,
      event,
      meta ? JSON.stringify(meta) : "{}",
    );
  } catch {
    // Analytics must never break the flow — log and move on
    console.error(`[analytics] Failed to track ${event} for ${profileId}`);
  }
}
