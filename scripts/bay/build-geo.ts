// Builds data/bay/counties.geojson and public/data/bay/neighborhoods.geojson.
// Usage: node --experimental-strip-types --no-warnings scripts/bay/build-geo.ts <rawDir>
//   <rawDir>/tw-county.geojson                   TIGERweb tigerWMS_Current layer 82 (Counties), maxAllowableOffset=0.0002
//   <rawDir>/cb/place/cb_2023_06_place_500k.*    Census cartographic boundary CA places
//   <rawDir>/sj-planning.geojson                 City of San Jose Planning Areas (layer 544)
//   <rawDir>/oak-plan.geojson                    City of Oakland Plan Areas
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097
import { type Feature, type Poly, type Ring, inPrepared, polysOf, prepare, roundRing, signedArea, simplifyRing } from "../la/geo-utils.ts";
// @ts-expect-error TS5097
import { readShp } from "./shp.ts";
// @ts-expect-error TS5097
import { COUNTIES } from "./regions.ts";

const raw = process.argv[2];
if (!raw) throw new Error("usage: build-geo.ts <rawDir>");
mkdirSync("public/data/bay", { recursive: true });
mkdirSync("data/bay", { recursive: true });

const COUNTY_TOL = Number(process.env.COUNTY_TOL ?? 0.0008);
const NHOOD_TOL = Number(process.env.NHOOD_TOL ?? 0.00011); // ~12 m
const MIN_AREA = 2e-7; // deg^2 ~ 2,000 m2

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
const geom = (s: Poly[]) => (s.length === 1 ? { type: "Polygon", coordinates: s[0] } : { type: "MultiPolygon", coordinates: s });
const polyArea = (s: Poly[]) => s.reduce((a, p) => a + Math.abs(signedArea(p[0])) - p.slice(1).reduce((b, h) => b + Math.abs(signedArea(h)), 0), 0);

// ---- Counties ----
// Legal county boundaries from TIGERweb (include bay water to the county line and ocean out to the 3 nm limit), so shoreline
// highways, bridges and piers always resolve to a county. The land-only cartographic boundary file is tighter than the road network.
const counties = (JSON.parse(readFileSync(`${raw}/tw-county.geojson`, "utf8")).features as Feature[]).filter((f) => COUNTIES[String(f.properties.COUNTY)]);
const countyFeats: Feature[] = [];
for (const c of counties) {
  const info = COUNTIES[String(c.properties.COUNTY)];
  const s = simplifyPolys(polysOf(c), COUNTY_TOL, 1e-6);
  countyFeats.push({ type: "Feature", properties: { county: info.county, region: info.region }, geometry: geom(s) });
}
writeFileSync("data/bay/counties.geojson", JSON.stringify({ type: "FeatureCollection", features: countyFeats }) + "\n");
console.log("counties", countyFeats.length);

// ---- Interior point helper (representative point inside polygon) ----
function repPoint(polys: Poly[]): [number, number] {
  const ps = prepare(polys);
  let best = polys[0];
  for (const p of polys) if (Math.abs(signedArea(p[0])) > Math.abs(signedArea(best[0]))) best = p;
  const ring = best[0];
  let sx = 0, sy = 0, a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const w = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    a += w; sx += (ring[i][0] + ring[i + 1][0]) * w; sy += (ring[i][1] + ring[i + 1][1]) * w;
  }
  const c: [number, number] = [sx / (3 * a), sy / (3 * a)];
  if (inPrepared(c[0], c[1], ps)) return c;
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let bestP: [number, number] = [ring[0][0], ring[0][1]], bestD = -1;
  for (let i = 1; i < 30; i++) for (let j = 1; j < 30; j++) {
    const x = x0 + ((x1 - x0) * i) / 30, y = y0 + ((y1 - y0) * j) / 30;
    if (!inPrepared(x, y, ps)) continue;
    const d = Math.hypot(x - c[0], y - c[1]);
    if (bestD < 0 || d < bestD) { bestD = d; bestP = [x, y]; }
  }
  return bestP;
}
const countyPrep = countyFeats.map((f) => ({ f, ps: prepare(polysOf(f)) }));
const countyAt = (x: number, y: number) => countyPrep.find((c) => inPrepared(x, y, c.ps))?.f.properties as { county: string; region: string } | undefined;

// ---- Neighborhoods ----
interface Item { name: string; region: string; county: string; polys: Poly[]; src: string }
const items: Item[] = [];
const places = readShp(`${raw}/cb/place/cb_2023_06_place_500k`);
const SKIP = new Set(["San Francisco", "San Jose", "Oakland"]);
for (const p of places) {
  const rp = repPoint(p.polys);
  const c = countyAt(rp[0], rp[1]);
  if (!c || c.region === "sf") continue;
  const name = p.properties.NAME;
  if (SKIP.has(name)) continue;
  items.push({ name, region: c.region, county: c.county, polys: p.polys, src: p.properties.NAMELSAD });
}
const sj = JSON.parse(readFileSync(`${raw}/sj-planning.geojson`, "utf8")).features as Feature[];
for (const f of sj) {
  items.push({ name: `${String(f.properties.PLANNINGAREA).replace(/\s+/g, " ").trim()} (San Jose)`, region: "south-bay", county: "Santa Clara", polys: polysOf(f), src: "San Jose Planning Area" });
}
const oak = JSON.parse(readFileSync(`${raw}/oak-plan.geojson`, "utf8")).features as Feature[];
for (const f of oak) {
  items.push({ name: `${String(f.properties.OAKLAND_PE).replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim()} (Oakland)`, region: "east-bay", county: "Alameda", polys: polysOf(f), src: "Oakland Plan Area" });
}
// Disambiguate duplicate names (e.g. Mountain View CDP vs city) and names clashing with SF.
const sfFeats = JSON.parse(readFileSync("public/data/neighborhoods.geojson", "utf8")).features as Feature[];
const taken = new Set(sfFeats.map((f) => String(f.properties.nhood)));
const count = new Map<string, number>();
for (const it of items) count.set(it.name, (count.get(it.name) ?? 0) + 1);
for (const it of items) if ((count.get(it.name) ?? 0) > 1 || taken.has(it.name)) it.name = `${it.name} (${it.county})`;
const names = new Set<string>();
for (const it of items) { if (names.has(it.name) || taken.has(it.name)) throw new Error("dup " + it.name); names.add(it.name); }

const out: { f: Feature; area: number }[] = [];
for (const it of items) {
  let s = simplifyPolys(it.polys, NHOOD_TOL, MIN_AREA);
  if (!s.length) s = simplifyPolys(it.polys, NHOOD_TOL / 4, 0);
  if (!s.length) { console.warn("dropped", it.name); continue; }
  out.push({ f: { type: "Feature", properties: { nhood: it.name, region: it.region }, geometry: geom(s) }, area: polyArea(s) });
}
// Smallest first, so a first-match lookup prefers enclaves (e.g. CDP islands inside San Jose planning areas).
out.sort((a, b) => a.area - b.area);
const sfOut = sfFeats.map((f) => ({ type: "Feature", properties: { ...f.properties, region: "sf" }, geometry: f.geometry }));
writeFileSync("public/data/bay/neighborhoods.geojson", JSON.stringify({ type: "FeatureCollection", features: [...sfOut, ...out.map((o) => o.f)] }) + "\n");
console.log("neighborhoods", sfOut.length, "+", out.length);
