// Builds public/data/la/neighborhoods.geojson and public/data/la/fema-flood.geojson from raw downloads.
// Usage: node --experimental-strip-types --no-warnings scripts/la/build-geo.ts <rawDir>
//   <rawDir>/csa.geojson   LA County "Community Boundaries (CSA)" layer, whole layer, outSR=4326
//   <rawDir>/fema/p*.json  FEMA NFHL layer 28 (Flood Hazard Zones) pages, outSR=4326
// Raw files are treated as data only. See data/la/SOURCES.md for the exact download URLs.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097: the .ts extension is required by node --experimental-strip-types
import { type Feature, type Poly, type Ring, inPrepared, polysOf, prepare, ringBbox, roundRing, signedArea, simplifyRing } from "./geo-utils.ts";

const raw = process.argv[2];
if (!raw) throw new Error("usage: build-geo.ts <rawDir>");
mkdirSync("public/data/la", { recursive: true });

const NHOOD_TOL = 0.00008; // ~9 m
const FEMA_TOL = 0.00005; // ~5 m
const MIN_NHOOD_POLY_AREA = 2e-7; // deg^2, ~2,000 m^2
const MIN_FEMA_POLY_AREA = 6e-9; // deg^2, ~70 m^2

// Whole-city / community CSA labels kept besides "Los Angeles - *" and "Long Beach - *".
const EXTRA = new Map<string, string>([
  ["City of Santa Monica", "Santa Monica"],
  ["City of Malibu", "Malibu"],
  ["City of Pasadena", "Pasadena"],
  ["Unincorporated - Altadena", "Altadena"],
  ["Unincorporated - Marina del Rey", "Marina del Rey"],
  ["City of Culver City", "Culver City"],
  ["City of El Segundo", "El Segundo"],
  ["City of Manhattan Beach", "Manhattan Beach"],
  ["City of Hermosa Beach", "Hermosa Beach"],
  ["City of Redondo Beach", "Redondo Beach"],
  ["City of Beverly Hills", "Beverly Hills"],
  ["City of West Hollywood", "West Hollywood"],
  ["City of Burbank", "Burbank"],
  ["City of Glendale", "Glendale"],
]);
const DROP = new Set(["Los Angeles - Angeles National Forest"]);

function nameOf(label: string): string | null {
  if (DROP.has(label)) return null;
  if (EXTRA.has(label)) return EXTRA.get(label)!;
  if (label.startsWith("Los Angeles - ")) return label.slice("Los Angeles - ".length);
  if (label.startsWith("Long Beach - ")) return `${label.slice("Long Beach - ".length)} (Long Beach)`;
  return null;
}

function simplifyPolys(polys: Poly[], tol: number, minArea: number): Poly[] {
  const out: Poly[] = [];
  for (const poly of polys) {
    const outer = simplifyRing(poly[0], tol);
    if (!outer || Math.abs(signedArea(outer)) < minArea) continue;
    const holes: Ring[] = [];
    for (const h of poly.slice(1)) {
      const s = simplifyRing(h, tol);
      if (s && Math.abs(signedArea(s)) >= minArea) holes.push(roundRing(s));
    }
    out.push([roundRing(outer), ...holes]);
  }
  return out;
}

// ---- Neighborhoods ----
const csa = JSON.parse(readFileSync(`${raw}/csa.geojson`, "utf8")).features as Feature[];
const byName = new Map<string, Poly[]>();
for (const f of csa) {
  if (f.properties.Feat_Type !== "Land") continue;
  const name = nameOf(String(f.properties.LABEL));
  if (!name) continue;
  byName.set(name, [...(byName.get(name) ?? []), ...polysOf(f)]);
}
const hoods: Feature[] = [];
for (const [name, polys] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
  let s = simplifyPolys(polys, NHOOD_TOL, MIN_NHOOD_POLY_AREA);
  if (s.length === 0) s = simplifyPolys(polys, NHOOD_TOL / 4, 0); // tiny neighborhood: keep it anyway
  if (s.length === 0) { console.warn(`dropped ${name}`); continue; }
  hoods.push({
    type: "Feature",
    properties: { nhood: name },
    geometry: s.length === 1 ? { type: "Polygon", coordinates: s[0] } : { type: "MultiPolygon", coordinates: s },
  });
}
writeFileSync("public/data/la/neighborhoods.geojson", JSON.stringify({ type: "FeatureCollection", features: hoods }) + "\n");
console.log(`neighborhoods: ${hoods.length}`);

// ---- FEMA SFHA, clipped to features that touch a neighborhood ----
const hoodPrep = prepare(hoods.flatMap(polysOf));
const touches = (polys: Poly[]) => {
  for (const poly of polys) {
    for (const [x, y] of poly[0]) if (inPrepared(x, y, hoodPrep)) return true;
    // Large zone with no vertex inside: test the centre of its bbox.
    const [a, b, c, d] = ringBbox(poly[0]);
    if (inPrepared((a + c) / 2, (b + d) / 2, hoodPrep)) return true;
  }
  return false;
};
const ZONES = new Set(["A", "AE", "AO", "AH", "V", "VE"]);
const femaFeatures: Feature[] = [];
const seen = new Set<string>();
for (const file of readdirSync(`${raw}/fema`).filter((n) => /^p\d+\.json$/.test(n))) {
  for (const f of JSON.parse(readFileSync(`${raw}/fema/${file}`, "utf8")).features as Feature[]) {
    const p = f.properties;
    const zone = String(p.FLD_ZONE);
    if (!ZONES.has(zone) || seen.has(String(p.FLD_AR_ID))) continue;
    seen.add(String(p.FLD_AR_ID));
    const polys = polysOf(f);
    if (!polys.length || !touches(polys)) continue;
    const s = simplifyPolys(polys, FEMA_TOL, MIN_FEMA_POLY_AREA);
    if (!s.length) continue;
    const bfe = Number(p.STATIC_BFE);
    femaFeatures.push({
      type: "Feature",
      // Same property names/values as the SF file: fld_zone, risk, static_bfe (string, -9999.0 = none).
      properties: { fld_zone: zone, risk: "high", static_bfe: (Number.isFinite(bfe) ? bfe : -9999).toFixed(1) },
      geometry: s.length === 1 ? { type: "Polygon", coordinates: s[0] } : { type: "MultiPolygon", coordinates: s },
    });
  }
}
writeFileSync("public/data/la/fema-flood.geojson", JSON.stringify({ type: "FeatureCollection", features: femaFeatures }) + "\n");
console.log(`fema features: ${femaFeatures.length}`);
