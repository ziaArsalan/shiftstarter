import type { NextFunction, Request, Response } from "express";
import type { Membership, OrgRole, PlatformRole } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { getAuth, type AuthContext } from "./auth.js";

/** Require that the caller has a provisioned Profile (bootstrap has run). */
export function requireProfile(req: Request, _res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (!auth.profile) {
    return next(AppError.forbidden("Account not provisioned. Complete sign-up first."));
  }
  return next();
}

/** Restrict to one or more platform roles (e.g. SUPER_ADMIN). */
export function requirePlatformRole(...roles: PlatformRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = getAuth(req);
    if (!auth.profile || !roles.includes(auth.profile.platformRole)) {
      return next(AppError.forbidden());
    }
    return next();
  };
}

/** Require that the caller has a worker profile. */
export function requireWorker(req: Request, _res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (!auth.workerProfile) {
    return next(AppError.forbidden("A worker profile is required for this action"));
  }
  return next();
}

function noActiveMembership(auth: AuthContext): AppError {
  return AppError.forbidden(
    auth.orgSelectionRejected
      ? "You are not a member of the selected organization"
      : "You are not a member of any organization",
  );
}

/**
 * Resolve the caller's active org membership ("my org") — the organization
 * selected with the X-Organization-Id header, else their oldest membership
 * (see middleware/auth.ts). Throws 403 if there is none.
 */
export function resolveMembership(req: Request): Membership {
  const auth = getAuth(req);
  if (!auth.activeMembership) throw noActiveMembership(auth);
  return auth.activeMembership;
}

/** Worker profile OR super admin (e.g. marketplace search). */
export function requireWorkerOrSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (auth.workerProfile || auth.profile?.platformRole === "SUPER_ADMIN") return next();
  return next(AppError.forbidden("A worker profile is required for this action"));
}

/**
 * Field-level RBAC: reject the request when the body sets any of `fields` and
 * the caller's org role is not OWNER (RBAC matrix: only an OWNER may add a
 * reward boost). Run after requireOrgRole.
 */
export function ownerOnlyFields(...fields: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = getAuth(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const present = fields.filter((f) => body[f] !== undefined);
    if (present.length > 0 && auth.activeMembership?.role !== "OWNER") {
      return next(AppError.forbidden(`Only an organization owner can set: ${present.join(", ")}`));
    }
    return next();
  };
}

/** Restrict to org members holding one of the given org roles (OWNER/MANAGER). */
export function requireOrgRole(...roles: OrgRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = getAuth(req);
    const membership = auth.activeMembership;
    if (!membership) return next(noActiveMembership(auth));
    if (!roles.includes(membership.role)) {
      return next(AppError.forbidden());
    }
    return next();
  };
}
