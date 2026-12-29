import { optionalPostalCode, postalCode } from "../src/lib/validation.js";
import { describe, expect, it } from "vitest";
import {
  boundingBox,
  fsaCentroid,
  fsaTableSource,
  haversineKm,
  haversineSql,
  normalizeFsa,
  resolveCoordinates,
} from "../src/lib/geo.js";

const TORONTO = { lat: 43.6532, lng: -79.3832 };
const OTTAWA = { lat: 45.4215, lng: -75.6972 };
const MONTREAL = { lat: 45.5017, lng: -73.5673 };

describe("normalizeFsa", () => {
  it.each([
    ["M5V 3L9", "M5V"],
    ["m5v3l9", "M5V"],
    ["  k1p-1j1 ", "K1P"],
    ["M5V", "M5V"],
  ])("extracts the FSA from %j", (input, fsa) => {
    expect(normalizeFsa(input)).toBe(fsa);
  });

  it.each([
    [null],
    [undefined],
    [""],
    ["12345"], // US ZIP
    ["D5V 3L9"], // D is never a first letter
    ["MXV 3L9"], // second char must be a digit
    ["M5V 3L"], // incomplete
    ["M5V3LL"], // LDU must be digit-letter-digit
    ["Z1A"], // Z is not used as a first letter
  ])("rejects %j", (input) => {
    expect(normalizeFsa(input as string | null | undefined)).toBeNull();
  });
});

describe("fsaCentroid", () => {
  it("loads a table (dev fixture or full)", () => {
    expect(["full", "dev-fixture"]).toContain(fsaTableSource());
  });

  it("returns a plausible Toronto coordinate for M5V", () => {
    const c = fsaCentroid("M5V 3L9");
    expect(c).not.toBeNull();
    expect(haversineKm(c!, TORONTO)).toBeLessThan(5);
  });

  it("returns null for unknown or invalid codes", () => {
    expect(fsaCentroid("not a code")).toBeNull();
    expect(fsaCentroid(null)).toBeNull();
  });
});

describe("resolveCoordinates", () => {
  it("prefers explicit lat/lng over the postal code", () => {
    expect(resolveCoordinates({ postalCode: "M5V 3L9", latitude: 1, longitude: 2 })).toEqual({
      lat: 1,
      lng: 2,
    });
  });

  it("falls back to the FSA centroid", () => {
    expect(resolveCoordinates({ postalCode: "K1P 1J1" })).toEqual(fsaCentroid("K1P"));
  });

  it("ignores a half-specified coordinate pair", () => {
    expect(resolveCoordinates({ postalCode: "K1P 1J1", latitude: 1, longitude: null })).toEqual(
      fsaCentroid("K1P"),
    );
  });
});

describe("haversineKm", () => {
  it("is zero for the same point", () => {
    expect(haversineKm(TORONTO, TORONTO)).toBe(0);
  });

  it("matches known city distances (±1%)", () => {
    // Toronto–Ottawa ≈ 352 km, Ottawa–Montréal ≈ 166 km (great circle).
    expect(haversineKm(TORONTO, OTTAWA)).toBeGreaterThan(348);
    expect(haversineKm(TORONTO, OTTAWA)).toBeLessThan(356);
    expect(haversineKm(OTTAWA, MONTREAL)).toBeGreaterThan(164);
    expect(haversineKm(OTTAWA, MONTREAL)).toBeLessThan(168);
  });

  it("is symmetric", () => {
    expect(haversineKm(TORONTO, OTTAWA)).toBeCloseTo(haversineKm(OTTAWA, TORONTO), 9);
  });
});

describe("boundingBox", () => {
  it("contains every point within the radius (no false negatives)", () => {
    const radius = 50;
    const box = boundingBox(TORONTO, radius);
    // Points on the circle (great-circle destination formula) in 32 directions
    // must all fall inside the box.
    const R = 6371.0088;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const toDeg = (r: number) => (r * 180) / Math.PI;
    for (let i = 0; i < 32; i++) {
      const brg = (i / 32) * 2 * Math.PI;
      const ang = (radius * 0.9999) / R;
      const lat1 = toRad(TORONTO.lat);
      const lng1 = toRad(TORONTO.lng);
      const lat2 = Math.asin(Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brg));
      const lng2 =
        lng1 +
        Math.atan2(Math.sin(brg) * Math.sin(ang) * Math.cos(lat1), Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2));
      const p = { lat: toDeg(lat2), lng: toDeg(lng2) };
      expect(haversineKm(TORONTO, p)).toBeLessThanOrEqual(radius);
      expect(p.lat).toBeGreaterThanOrEqual(box.minLat);
      expect(p.lat).toBeLessThanOrEqual(box.maxLat);
      expect(p.lng).toBeGreaterThanOrEqual(box.minLng);
      expect(p.lng).toBeLessThanOrEqual(box.maxLng);
    }
  });

  it("excludes far-away cities", () => {
    const box = boundingBox(TORONTO, 50);
    expect(OTTAWA.lat > box.maxLat || OTTAWA.lng > box.maxLng).toBe(true);
  });

  it("widens longitude with latitude", () => {
    const south = boundingBox({ lat: 43, lng: -79 }, 100);
    const north = boundingBox({ lat: 62, lng: -114 }, 100);
    expect(north.maxLng - north.minLng).toBeGreaterThan(south.maxLng - south.minLng);
  });

  it("clamps at the poles and spans all longitudes there", () => {
    const box = boundingBox({ lat: 89.9, lng: 0 }, 100);
    expect(box.maxLat).toBe(90);
    expect(box.minLng).toBe(-180);
    expect(box.maxLng).toBe(180);
  });

  it("rejects a negative radius", () => {
    expect(() => boundingBox(TORONTO, -1)).toThrow(RangeError);
  });
});

describe("haversineSql", () => {
  it("binds the origin as parameters (no string interpolation of values)", async () => {
    const { Prisma } = await import("@prisma/client");
    const sql = haversineSql(Prisma.sql`l."latitude"`, Prisma.sql`l."longitude"`, TORONTO);
    expect(sql.values).toContain(TORONTO.lat);
    expect(sql.values).toContain(TORONTO.lng);
    expect(sql.sql).not.toContain(String(TORONTO.lat));
    expect(sql.sql).toContain('l."latitude"');
  });
});

describe("postal codes typed in forms", () => {
  it.each([["m5v3l9", "M5V 3L9"], [" M5V-3L9 ", "M5V 3L9"], ["k1p", "K1P"]])("%s is saved as %s", (typed, saved) => {
    expect(postalCode.parse(typed)).toBe(saved);
  });
  it.each(["asd", "12345", "M5V 3L", "Z1A 1A1", "M5V 3L99"])("refuses %s", (typed) => {
    expect(postalCode.safeParse(typed).success).toBe(false);
    const res = optionalPostalCode.safeParse(typed);
    expect(res.error?.issues[0]?.message).toBe("Enter a valid Canadian postal code, like M5V 3L9.");
  });
  it("may be left out or cleared by workers, not by pharmacies", () => {
    expect(optionalPostalCode.parse(undefined)).toBeUndefined();
    expect(optionalPostalCode.parse("  ")).toBe("");
    expect(postalCode.safeParse("").success).toBe(false);
  });
});
