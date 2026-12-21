/**
 * Build data/fsa/fsa-centroids.json from the GeoNames Canada postal-code dump.
 * Offline: reads a local file you downloaded and writes one JSON file. No DB access.
 *
 *   npx tsx scripts/import-fsa-centroids.ts /path/to/CA.txt
 *
 * Source + licence: data/fsa/README.md (GeoNames, CC BY 4.0).
 * CA.txt columns (tab-separated): 0 country, 1 postal code (FSA), 2 place, ...,
 * 9 latitude, 10 longitude, 11 accuracy.
 */
import fs from "node:fs";

const FSA_PATTERN = /^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z]$/;

function main() {
  const input = process.argv[2];
  if (!input) {
    console.error("Usage: npx tsx scripts/import-fsa-centroids.ts /path/to/CA.txt");
    process.exit(1);
  }

  const sums = new Map<string, { lat: number; lng: number; n: number }>();
  let skipped = 0;
  for (const line of fs.readFileSync(input, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split("\t");
    const fsa = (cols[1] ?? "").trim().toUpperCase().slice(0, 3);
    const lat = Number(cols[9]);
    const lng = Number(cols[10]);
    const plausible = lat > 41 && lat < 84 && lng > -142 && lng < -52; // Canada
    if (cols[0] !== "CA" || !FSA_PATTERN.test(fsa) || !plausible) {
      skipped += 1;
      continue;
    }
    const s = sums.get(fsa) ?? { lat: 0, lng: 0, n: 0 };
    s.lat += lat;
    s.lng += lng;
    s.n += 1;
    sums.set(fsa, s);
  }

  const round = (v: number) => Math.round(v * 10_000) / 10_000;
  const centroids: Record<string, [number, number]> = {};
  for (const fsa of [...sums.keys()].sort()) {
    const s = sums.get(fsa)!;
    centroids[fsa] = [round(s.lat / s.n), round(s.lng / s.n)];
  }

  const out = new URL("../data/fsa/fsa-centroids.json", import.meta.url);
  const body = {
    source:
      "GeoNames postal-code dump for Canada (https://download.geonames.org/export/zip/CA.zip), " +
      "CC BY 4.0 — Postal code data © GeoNames (geonames.org)",
    generatedAt: new Date().toISOString(),
    count: Object.keys(centroids).length,
    centroids,
  };
  fs.writeFileSync(out, JSON.stringify(body, null, 0) + "\n");
  console.log(`Wrote ${body.count} FSAs to ${out.pathname} (skipped ${skipped} rows).`);
}

main();
