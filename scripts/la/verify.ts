// Verifies the LA data pack. Run: node --experimental-strip-types --no-warnings scripts/la/verify.ts
import { readFileSync, statSync } from "node:fs";
// @ts-expect-error TS5097: the .ts extension is required by node --experimental-strip-types
import { type Feature, inPrepared, polysOf, prepare, selfIntersects, signedArea } from "./geo-utils.ts";

let failures = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`); if (!ok) failures++; };
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

const N = "public/data/la/neighborhoods.geojson";
const F = "public/data/la/fema-flood.geojson";
check(statSync(N).size < 700_000, `neighborhoods.geojson ${statSync(N).size} bytes < 700000`);
check(statSync(F).size < 1_500_000, `fema-flood.geojson ${statSync(F).size} bytes < 1500000`);

const BOUNDS = { minX: -119.2, maxX: -117.8, minY: 33.5, maxY: 34.5 };
function validate(label: string, feats: Feature[]) {
  let bad = 0, rings = 0, selfX = 0, unclosed = 0, zeroArea = 0, outside = 0;
  for (const f of feats) {
    if (f.geometry.type !== "Polygon" && f.geometry.type !== "MultiPolygon") bad++;
    for (const poly of polysOf(f)) {
      for (const ring of poly) {
        rings++;
        const a = ring[0], b = ring[ring.length - 1];
        if (ring.length < 4 || a[0] !== b[0] || a[1] !== b[1]) unclosed++;
        if (signedArea(ring) === 0) zeroArea++;
        if (selfIntersects(ring)) selfX++;
        for (const [x, y] of ring) if (!(x >= BOUNDS.minX && x <= BOUNDS.maxX && y >= BOUNDS.minY && y <= BOUNDS.maxY)) outside++;
      }
    }
  }
  check(bad === 0 && unclosed === 0 && zeroArea === 0, `${label}: ${feats.length} features, ${rings} rings, polygon types ok, closed, non-degenerate`);
  check(selfX === 0, `${label}: no self-intersecting rings (${selfX})`);
  check(outside === 0, `${label}: all coordinates within lng -119.2..-117.8, lat 33.5..34.5 (${outside} outside)`);
}

const nGj = json(N), fGj = json(F);
check(nGj.type === "FeatureCollection" && fGj.type === "FeatureCollection", "both files are FeatureCollections");
const hoods = nGj.features as Feature[];
const fema = fGj.features as Feature[];
validate("neighborhoods", hoods);
validate("fema", fema);

const names = hoods.map((f) => String(f.properties.nhood));
check(names.every(Boolean) && new Set(names).size === names.length, "every neighborhood has a unique nhood name");
check(fema.every((f) => ["A", "AE", "AO", "AH", "V", "VE"].includes(String(f.properties.fld_zone)) && f.properties.risk === "high" && typeof f.properties.static_bfe === "string"),
  "fema: only A/AE/AO/AH/V/VE, risk=high, static_bfe string");

// Overlap sample: points inside neighborhoods should rarely be in 2+ polygons.
const prep = hoods.map((f) => ({ name: String(f.properties.nhood), p: prepare(polysOf(f)) }));
let multi = 0, sampled = 0;
for (const h of prep) {
  const b = h.p.reduce((a, q) => [Math.min(a[0], q.bbox[0]), Math.min(a[1], q.bbox[1]), Math.max(a[2], q.bbox[2]), Math.max(a[3], q.bbox[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  for (let i = 0; i < 40; i++) {
    const x = b[0] + ((i * 0.6180339 * 7 + 0.13) % 1) * (b[2] - b[0]);
    const y = b[1] + ((i * 0.7548776 * 5 + 0.29) % 1) * (b[3] - b[1]);
    if (!inPrepared(x, y, h.p)) continue;
    sampled++;
    if (prep.filter((o) => inPrepared(x, y, o.p)).length > 1) multi++;
  }
}
check(multi / sampled < 0.01, `overlap sample: ${multi}/${sampled} points fall in 2+ neighborhoods (< 1%)`);

const stats = json("public/data/la/neighborhood-stats.json") as Record<string, { centroid: number[]; bbox: number[]; sfpucPct: number; femaHighPct: number; femaModPct: number; coastal: boolean }>;
const cent = json("data/la/centroids.json") as Record<string, number[]>;
const nameSet = new Set(names);
check(Object.keys(stats).length === names.length && Object.keys(stats).every((k) => nameSet.has(k)), "stats keys == neighborhood names");
check(Object.keys(cent).length === names.length && Object.keys(cent).every((k) => nameSet.has(k)), "centroid keys == neighborhood names");
check(Object.values(stats).every((s) => ["sfpucPct", "femaHighPct", "femaModPct", "centroid", "bbox", "coastal"].every((k) => k in s)), "stats entries have the SF schema keys");
check(prep.every((h) => cent[h.name] && cent[h.name].every(Number.isFinite)), "every centroid is finite");
// Centroid of the largest polygon lies inside its neighborhood for most (concave shapes may not).
const inside = prep.filter((h) => inPrepared(cent[h.name][0], cent[h.name][1], h.p)).length;
console.log(`INFO  ${inside}/${prep.length} area centroids fall inside their own polygon (concave shapes can miss)`);

const where = (lng: number, lat: number) => prep.filter((h) => inPrepared(lng, lat, h.p)).map((h) => h.name);
const expect = (label: string, lng: number, lat: number, want: string) => {
  const got = where(lng, lat);
  check(got.length === 1 && got[0] === want, `${label} (${lat}, ${lng}) -> ${JSON.stringify(got)} expected ${want}`);
};
expect("Downtown LA (City Hall)", -118.2437, 34.0537, "Downtown");
expect("Venice (Windward Ave)", -118.4745, 33.9850, "Venice");
expect("Downtown Long Beach (Pine Ave)", -118.1937, 33.7690, "Downtown (Long Beach)");
expect("Santa Monica Pier", -118.4962, 34.0092, "Santa Monica");
expect("Pasadena City Hall", -118.1445, 34.1478, "Pasadena");

const hs = json("data/la/hotspots.json") as { name: string; lng: number; lat: number; source: string }[];
check(hs.length >= 6 && hs.length <= 12 && hs.every((h) => /^https:\/\//.test(h.source)), `hotspots: ${hs.length} entries, each with an https source`);
for (const h of hs) console.log(`INFO  hotspot ${h.name} -> ${JSON.stringify(where(h.lng, h.lat))}`);
for (const f of ["data/la/resources.json", "data/la/city.json"]) json(f);
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
