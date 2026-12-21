import type { Request } from "express";
import type { OrgRole } from "@prisma/client";
import { getAuth } from "../middleware/auth.js";

/**
 * Transport-free description of who is calling, built once in a controller and
 * passed to services. Services decide which "party" (worker or org) the caller
 * may act as for a given row — never trust ids from the request body for that.
 */
export interface Caller {
  userId: string; // Profile id (= Supabase auth uid)
  workerId: string | null; // WorkerProfile id, if the caller is a worker
  organizationId: string | null; // the caller's active org ("my org"), if any
  orgRole: OrgRole | null;
}

export function callerFromRequest(req: Request): Caller {
  const auth = getAuth(req);
  const membership = auth.activeMembership;
  return {
    userId: auth.userId,
    workerId: auth.workerProfile?.id ?? null,
    organizationId: membership?.organizationId ?? null,
    orgRole: membership?.role ?? null,
  };
}

/** True when the caller is an OWNER/MANAGER of `organizationId`. */
export function isOrgMemberOf(caller: Caller, organizationId: string): boolean {
  return (
    caller.organizationId === organizationId &&
    (caller.orgRole === "OWNER" || caller.orgRole === "MANAGER")
  );
}
