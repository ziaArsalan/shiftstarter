import { Prisma, type WorkerProfile } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { boundingBox, fsaCentroid, haversineKm, haversineSql, type LatLng } from "../../lib/geo.js";
import { getWorkerBaseRewardCents, serializeShift, shiftListingInclude } from "./shifts.serialize.js";
import { EMERGENCY_HOURS } from "./shifts.rules.js";
import type { SearchShiftsQuery, SHIFT_SORTS } from "./shifts.schemas.js";

/**
 * Worker-facing marketplace search (ARCHITECTURE §6, plan item 7).
 * Only ASSIGNABLE shifts are ever listed: status OPEN and startAt > now() (DB
 * clock), from ACTIVE organizations. Shifts are public marketplace listings, so
 * there is no org filter here; caller-specific filters (role default,
 * availability) are scoped to the caller's own WorkerProfile.
 */

export interface SearchCaller {
  workerProfile: WorkerProfile | null;
  isSuperAdmin: boolean;
}

/** First sort key per option; ties go to the soonest shift. PAY is rate x hours, like the cards show. */
const SORT_SQL: Record<(typeof SHIFT_SORTS)[number], Prisma.Sql> = {
  SOONEST: Prisma.sql`s."startAt" ASC`,
  RATE: Prisma.sql`s."hourlyRate" DESC`,
  PAY: Prisma.sql`s."hourlyRate" * EXTRACT(EPOCH FROM (s."endAt" - s."startAt")) DESC`,
  REWARD: Prisma.sql`s."rewardBoostCents" DESC`,
  NEAREST: Prisma.sql`"distanceKm" ASC NULLS LAST`,
  NEWEST: Prisma.sql`s."createdAt" DESC`,
};

/** Distance origin: explicit postal code > worker lat/lng > worker postal code FSA. */
function resolveOrigin(caller: SearchCaller, postalCode: string | undefined): LatLng | null {
  if (postalCode) {
    const c = fsaCentroid(postalCode);
    if (!c) {
      throw AppError.validation("We don't recognise that postal code", [
        { path: "postalCode", message: "Enter a valid Canadian postal code (e.g. M5V 3L9)" },
      ]);
    }
    return c;
  }
  const w = caller.workerProfile;
  if (!w) return null;
  if (w.latitude !== null && w.longitude !== null) return { lat: w.latitude, lng: w.longitude };
  return fsaCentroid(w.postalCode);
}

export async function searchShifts(caller: SearchCaller, q: SearchShiftsQuery) {
  const worker = caller.workerProfile;

  // Role: default to the worker's own role; "ALL" (or a non-worker caller) = no filter.
  const role = q.role === "ALL" ? null : (q.role ?? worker?.workerRole ?? null);

  if (q.fitsMyAvailability && !worker) {
    throw AppError.validation("'fitsMyAvailability' needs a worker profile", [
      { path: "fitsMyAvailability", message: "Only workers can filter by their availability" },
    ]);
  }

  const origin = resolveOrigin(caller, q.postalCode);
  if (q.radiusKm !== undefined && !origin) {
    throw AppError.validation("Add a postal code to your profile to search by distance", [
      { path: "radiusKm", message: "No location to measure distance from" },
    ]);
  }

  if (q.sort === "NEAREST" && !origin) {
    throw AppError.validation("Add a postal code to your profile to sort by distance", [
      { path: "sort", message: "No location to measure distance from" },
    ]);
  }

  const latCol = Prisma.sql`l."latitude"`;
  const lngCol = Prisma.sql`l."longitude"`;
  const distance = origin ? haversineSql(latCol, lngCol, origin) : Prisma.sql`NULL::float8`;

  const conditions: Prisma.Sql[] = [
    Prisma.sql`s."status" = 'OPEN'`,
    Prisma.sql`s."startAt" > now()`,
    Prisma.sql`o."status" = 'ACTIVE'`,
  ];
  if (role) conditions.push(Prisma.sql`s."roleRequired" = CAST(${role} AS "WorkerRole")`);
  if (q.from) conditions.push(Prisma.sql`s."startAt" >= ${q.from}`);
  if (q.to) conditions.push(Prisma.sql`s."startAt" <= ${q.to}`);
  if (q.minRate !== undefined) conditions.push(Prisma.sql`s."hourlyRate" >= ${q.minRate}`);
  if (q.emergency) conditions.push(Prisma.sql`s."startAt" <= now() + ${EMERGENCY_HOURS} * interval '1 hour'`);
  if (q.boosted) conditions.push(Prisma.sql`s."rewardBoostCents" > 0`);
  if (q.city) conditions.push(Prisma.sql`lower(l."city") = lower(${q.city})`);
  if (q.chainId) conditions.push(Prisma.sql`COALESCE(l."chainId", o."chainId") = ${q.chainId}`);
  if (q.radiusKm !== undefined && origin) {
    // Bounding-box prefilter (cheap), then the exact Haversine check.
    const box = boundingBox(origin, q.radiusKm);
    conditions.push(
      Prisma.sql`l."latitude" BETWEEN ${box.minLat} AND ${box.maxLat}`,
      Prisma.sql`l."longitude" BETWEEN ${box.minLng} AND ${box.maxLng}`,
      Prisma.sql`${distance} <= ${q.radiusKm}`,
    );
  }
  if (q.skills) {
    const arr = q.skills.split(",").map((s) => s.trim()).filter(Boolean);
    if (arr.length) conditions.push(Prisma.sql`s."requiredSkills" && ${arr}::text[]`);
  }
  if (q.software) {
    const arr = q.software.split(",").map((s) => s.trim()).filter(Boolean);
    if (arr.length) conditions.push(Prisma.sql`s."requiredSoftware" && ${arr}::text[]`);
  }
  if (q.languages) {
    const arr = q.languages.split(",").map((s) => s.trim()).filter(Boolean);
    if (arr.length) conditions.push(Prisma.sql`s."preferredLanguages" && ${arr}::text[]`);
  }
  if (q.fitsMyAvailability && worker) {
    // The whole shift fits inside one of the worker's availability windows.
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "Availability" a
      WHERE a."workerId" = ${worker.id}
        AND a."startAt" <= s."startAt" AND a."endAt" >= s."endAt")`);
  }

  const where = Prisma.join(conditions, " AND ");
  const orderBy = SORT_SQL[q.sort ?? (q.radiusKm !== undefined ? "NEAREST" : "SOONEST")];
  const offset = (q.page - 1) * q.pageSize;

  const rows = await prisma.$queryRaw<Array<{ id: string; distanceKm: number | null; total: bigint }>>`
    SELECT s."id", ${distance} AS "distanceKm", count(*) OVER () AS "total"
    FROM "Shift" s
    JOIN "PharmacyLocation" l ON l."id" = s."locationId"
    JOIN "Organization" o ON o."id" = s."organizationId"
    WHERE ${where}
    ORDER BY ${orderBy}, s."startAt" ASC, s."id" ASC
    LIMIT ${q.pageSize} OFFSET ${offset}`;

  const total = rows.length > 0 ? Number(rows[0]!.total) : 0;
  const ids = rows.map((r) => r.id);
  const [shifts, baseRewardCents] = await Promise.all([
    ids.length ? prisma.shift.findMany({ where: { id: { in: ids } }, include: shiftListingInclude }) : [],
    getWorkerBaseRewardCents(),
  ]);
  const byId = new Map(shifts.map((s) => [s.id, s]));
  const now = new Date();

  return {
    shifts: rows.flatMap((r) => {
      const s = byId.get(r.id);
      return s ? [serializeShift(s, { baseRewardCents, now, distanceKm: r.distanceKm })] : [];
    }),
    page: q.page,
    pageSize: q.pageSize,
    total,
    filters: { role: role ?? "ALL", radiusKm: q.radiusKm ?? null, hasOrigin: origin !== null },
  };
}

/**
 * Shift detail for the marketplace. Visible when it is assignable, or when the
 * caller (worker) already has an application on it, or to a super admin.
 * Anything else is a 404 (no existence leak).
 */
export async function getShiftForCaller(caller: SearchCaller, shiftId: string) {
  const [visible] = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT s."id" FROM "Shift" s
    JOIN "Organization" o ON o."id" = s."organizationId"
    WHERE s."id" = ${shiftId}
      AND (
        ${caller.isSuperAdmin}
        OR (s."status" = 'OPEN' AND s."startAt" > now() AND o."status" = 'ACTIVE')
        OR EXISTS (
          SELECT 1 FROM "Application" a
          WHERE a."shiftId" = s."id" AND a."workerId" = ${caller.workerProfile?.id ?? null}
        )
      )`;
  if (!visible) throw AppError.notFound("Shift not found");

  const [shift, baseRewardCents] = await Promise.all([
    prisma.shift.findUniqueOrThrow({ where: { id: shiftId }, include: shiftListingInclude }),
    getWorkerBaseRewardCents(),
  ]);
  const origin = resolveOrigin(caller, undefined);
  const loc = shift.location;
  const distanceKm =
    origin && loc.latitude !== null && loc.longitude !== null
      ? haversineKm(origin, { lat: loc.latitude, lng: loc.longitude })
      : null;
  return serializeShift(shift, { baseRewardCents, now: new Date(), distanceKm });
}
