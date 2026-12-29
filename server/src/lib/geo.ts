import fs from "node:fs";
import { Prisma } from "@prisma/client";

/**
 * Radius search helpers (Q-D3 option (b), decided 2026-12-03): coordinates come
 * from a Canadian postal-code FSA centroid table (first 3 characters of the
 * postal code). No PostGIS, no external geocoder. Distances are approximate by
 * design — an FSA can span a few km in a city and much more in rural areas.
 *
 * Search = bounding-box prefilter (index-friendly lat/lng BETWEEN) followed by
 * an exact Haversine filter, both in SQL. See modules/shifts/search.service.ts.
 *
 * Data: server/data/fsa/ (see its README for source and licence).
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/** Mean Earth radius in km (IUGG). */
export const EARTH_RADIUS_KM = 6371.0088;

/** Km per degree of latitude (and of longitude at the equator). */
const KM_PER_DEGREE = (Math.PI * EARTH_RADIUS_KM) / 180;

// Canadian FSA: letter (no D F I O Q U W Z) + digit + letter (no D F I O Q U).
const FSA_PATTERN = /^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z]$/;

/**
 * Extract and validate the FSA from a postal code ("m5v 3l9", "M5V3L9", "M5V").
 * Returns null when the input is not a plausible Canadian postal code / FSA.
 */
export function normalizeFsa(postalCode: string | null | undefined): string | null {
  if (!postalCode) return null;
  const compact = postalCode.toUpperCase().replace(/[\s-]+/g, "");
  if (compact.length !== 3 && compact.length !== 6) return null;
  const fsa = compact.slice(0, 3);
  if (!FSA_PATTERN.test(fsa)) return null;
  if (compact.length === 6 && !/^[0-9][A-Z][0-9]$/.test(compact.slice(3))) return null;
  return fsa;
}

/** "m5v3l9" -> "M5V 3L9". Null when it is not a Canadian postal code; the first half alone is fine. */
export function formatPostalCode(postalCode: string): string | null {
  const fsa = normalizeFsa(postalCode);
  if (!fsa) return null;
  const rest = postalCode.toUpperCase().replace(/[\s-]+/g, "").slice(3);
  return rest ? `${fsa} ${rest}` : fsa;
}

// ---------------------------------------------------------------------------
// FSA centroid table
// ---------------------------------------------------------------------------

interface FsaFile {
  source?: string;
  centroids: Record<string, [number, number]>;
}

// Same relative depth from src/lib/geo.ts and dist/lib/geo.js -> server/data/fsa.
const DATA_DIR = new URL("../../data/fsa/", import.meta.url);
const FULL_FILE = new URL("fsa-centroids.json", DATA_DIR);
const DEV_FILE = new URL("fsa-centroids.dev.json", DATA_DIR);

let table: Map<string, LatLng> | null = null;
let tableSource = "none";

function loadTable(): Map<string, LatLng> {
  if (table) return table;
  // Prefer the full generated table; fall back to the small dev fixture.
  const file = fs.existsSync(FULL_FILE) ? FULL_FILE : fs.existsSync(DEV_FILE) ? DEV_FILE : null;
  const map = new Map<string, LatLng>();
  if (file) {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as FsaFile;
    for (const [fsa, pair] of Object.entries(parsed.centroids)) {
      const [lat, lng] = pair;
      if (FSA_PATTERN.test(fsa) && Number.isFinite(lat) && Number.isFinite(lng)) {
        map.set(fsa, { lat, lng });
      }
    }
    tableSource = file === FULL_FILE ? "full" : "dev-fixture";
    if (tableSource === "dev-fixture") {
      console.warn(
        `[geo] Using the DEV FSA fixture (${map.size} FSAs). Generate data/fsa/fsa-centroids.json ` +
          "with scripts/import-fsa-centroids.ts before QA/production.",
      );
    }
  } else {
    console.warn("[geo] No FSA centroid data found; radius search is unavailable.");
  }
  table = map;
  return map;
}

/** Which table is loaded: "full", "dev-fixture" or "none". */
export function fsaTableSource(): string {
  loadTable();
  return tableSource;
}

/** Centroid for a postal code's FSA, or null when unknown / invalid. */
export function fsaCentroid(postalCode: string | null | undefined): LatLng | null {
  const fsa = normalizeFsa(postalCode);
  if (!fsa) return null;
  return loadTable().get(fsa) ?? null;
}

/**
 * Coordinates to store for an address: explicit lat/lng win; otherwise the FSA
 * centroid of the postal code; otherwise null.
 */
export function resolveCoordinates(input: {
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): LatLng | null {
  if (
    input.latitude !== undefined &&
    input.latitude !== null &&
    input.longitude !== undefined &&
    input.longitude !== null
  ) {
    return { lat: input.latitude, lng: input.longitude };
  }
  return fsaCentroid(input.postalCode);
}

// ---------------------------------------------------------------------------
// Distance math
// ---------------------------------------------------------------------------

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in km (Haversine). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Lat/lng box that fully contains the circle of `radiusKm` around `origin`.
 * Used as a cheap prefilter before the exact Haversine check. Near the poles or
 * across the antimeridian the longitude range widens to the full [-180, 180].
 */
export function boundingBox(origin: LatLng, radiusKm: number): BoundingBox {
  if (!(radiusKm >= 0)) throw new RangeError("radiusKm must be a non-negative number");
  const dLat = radiusKm / KM_PER_DEGREE;
  const minLat = Math.max(-90, origin.lat - dLat);
  const maxLat = Math.min(90, origin.lat + dLat);

  // Longitude span grows with latitude; use the widest point of the box.
  const widestLat = Math.max(Math.abs(minLat), Math.abs(maxLat));
  const cos = Math.cos(toRad(widestLat));
  if (cos < 1e-6) return { minLat, maxLat, minLng: -180, maxLng: 180 };
  const dLng = radiusKm / (KM_PER_DEGREE * cos);
  const minLng = origin.lng - dLng;
  const maxLng = origin.lng + dLng;
  if (dLng >= 180 || minLng < -180 || maxLng > 180) {
    return { minLat, maxLat, minLng: -180, maxLng: 180 };
  }
  return { minLat, maxLat, minLng, maxLng };
}

/**
 * SQL expression: Haversine distance in km from `origin` to the row's
 * (latCol, lngCol). NULL when the row has no coordinates. Values are bound
 * parameters; column identifiers come from the caller (trusted, not user input).
 */
export function haversineSql(latCol: Prisma.Sql, lngCol: Prisma.Sql, origin: LatLng): Prisma.Sql {
  return Prisma.sql`(2 * ${EARTH_RADIUS_KM}::float8 * asin(least(1, sqrt(
    power(sin(radians(${latCol} - ${origin.lat}::float8) / 2), 2)
    + cos(radians(${origin.lat}::float8)) * cos(radians(${latCol}))
      * power(sin(radians(${lngCol} - ${origin.lng}::float8) / 2), 2)
  ))))`;
}
