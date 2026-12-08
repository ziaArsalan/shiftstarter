# FSA centroid data (radius search)

Decision **Q-D3 (b)**, 2026-12-03: radius search uses the centroid of the Canadian postal-code
**Forward Sortation Area** (FSA, the first 3 characters, e.g. `M5V`). No PostGIS, no external
geocoding service. Loaded by `src/lib/geo.ts`.

## Files

| File | What it is |
|---|---|
| `fsa-centroids.json` | **Full table, generated.** Not committed yet; create it with the importer below. When present, `geo.ts` uses it. |
| `fsa-centroids.dev.json` | **Small development fixture** (a few FSAs in major cities). The coordinates are **approximate and hand-entered**, good enough for local testing and unit tests only. `geo.ts` uses it only when the full file is missing, and logs a warning. |

## Source for the full table

- **GeoNames postal-code dump for Canada**: <https://download.geonames.org/export/zip/CA.zip>.
  `CA.txt` inside has one row per FSA with a latitude/longitude (tab-separated; column 2 = FSA,
  columns 10/11 = lat/lng).
- **Licence:** Creative Commons Attribution 4.0 (<https://creativecommons.org/licenses/by/4.0/>).
  Attribution: "Postal code data © GeoNames (geonames.org), CC BY 4.0". Keep this README with
  the generated file.
- Alternative official source if ever needed: Statistics Canada, 2021 Census FSA boundary file
  (Open Government Licence – Canada). It needs a centroid computation step, which the importer
  does not do.

## Regenerate

```bash
# 1. download and unzip CA.zip somewhere OUTSIDE the repo, e.g. ~/Downloads/geonames-ca/
# 2. from server/:
npx tsx scripts/import-fsa-centroids.ts ~/Downloads/geonames-ca/CA.txt
#    -> writes data/fsa/fsa-centroids.json (about 1,600 FSAs)
```

The importer checks each FSA with the same pattern `geo.ts` uses, averages duplicate rows, and
rounds to 4 decimals (about 11 m, far finer than an FSA).

## Existing rows

`PharmacyLocation` and `WorkerProfile` coordinates are filled from the FSA when a postal code is
saved without explicit lat/lng (create/update). Rows saved before M3a keep `latitude/longitude =
null` until they are next saved. Those locations do not appear in radius-filtered results, but
they still appear when no radius is set.
