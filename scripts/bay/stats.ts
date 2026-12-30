// Builds public/data/bay/neighborhood-stats.json and data/bay/centroids.json by grid sampling.
// Usage: node --experimental-strip-types --no-warnings scripts/bay/stats.ts <rawDir>   (rawDir only for the cb county land used by the shoreline test)
// Rules:
//  - SF rows/centroids are copied unchanged from public/data/neighborhood-stats.json and src/lib/reports/centroids.json (+ region "sf").
//  - Others: grid spacing 40 m, grown so a place has at most ~40,000 samples (large places get coarser grids).
//  - sfpucPct = 0, femaModPct = 0 (only SFHA zones are in the FEMA files). femaHighPct = share of samples inside any SFHA polygon.
//  - coastal = place touches Bay/ocean shoreline AND (V/VE zone covers > 0.3% of samples OR tidal AE covers > 0.3%).
//    Shoreline test: a place boundary vertex has a point 400 m outward AND 1,200 m outward that is not Census land (wide open water, so
//    rivers and creeks do not count). Tidal AE = zone AE with static_bfe between 8.5 and 15 ft (Bay still-water elevations, NAVD88).
import { readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097
import { type Feature, type Poly, inPrepared, polysOf, prepare, signedArea } from "../la/geo-utils.ts";
// @ts-expect-error TS5097
import { readShp } from "./shp.ts";

const raw = process.argv[2];
if (!raw) throw new Error("usage: stats.ts <rawDir>");
const load = (p: string) => JSON.parse(readFileSync(p, "utf8")).features as Feature[];
const r1 = (n: number) => Math.round(n * 10) / 10;
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

export function repPoint(polys: Poly[]): [number, number] {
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
  if (a !== 0 && inPrepared(c[0], c[1], ps)) return [r5(c[0]), r5(c[1])];
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let bestP: [number, number] = [ring[0][0], ring[0][1]], bestD = -1;
  for (let i = 1; i < 60; i++) for (let j = 1; j < 60; j++) {
    const x = x0 + ((x1 - x0) * i) / 60, y = y0 + ((y1 - y0) * j) / 60;
    if (!inPrepared(x, y, ps)) continue;
    const d = Math.hypot(x - c[0], y - c[1]);
    if (bestD < 0 || d < bestD) { bestD = d; bestP = [x, y]; }
  }
  // tiny slivers: fall back to a vertex pulled toward the ring mean until inside
  if (bestD < 0) {
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    for (const [x, y] of ring) for (const t of [0.9, 0.99, 0.999]) { const px = x + (mx - x) * (1 - t), py = y + (my - y) * (1 - t); if (inPrepared(px, py, ps)) return [r5(px), r5(py)]; }
  }
  return [r5(bestP[0]), r5(bestP[1])];
}

const hoods = load("public/data/bay/neighborhoods.geojson");
const sfStats = JSON.parse(readFileSync("public/data/neighborhood-stats.json", "utf8"));
const sfCent = JSON.parse(readFileSync("src/lib/reports/centroids.json", "utf8"));

const allFema: Feature[] = [];
for (const r of ["peninsula", "south-bay", "east-bay", "north-bay"]) allFema.push(...load(`public/data/bay/fema-${r}.geojson`));
const femaHigh = prepare(allFema.flatMap(polysOf));
const femaCoast = prepare(allFema.filter((f) => f.properties.fld_zone === "V" || f.properties.fld_zone === "VE").flatMap(polysOf));
const femaTidalAE = prepare(allFema.filter((f) => f.properties.fld_zone === "AE" && Number(f.properties.static_bfe) >= 8.5 && Number(f.properties.static_bfe) <= 15).flatMap(polysOf));
const landPrep = prepare((readShp(`${raw}/cb/county/cb_2023_us_county_500k`) as any[]).filter((f) => f.properties.STATEFP === "06").flatMap((f) => f.polys));
const isLand = (x: number, y: number) => inPrepared(x, y, landPrep);

function touchesOpenWater(ring: number[][], midLat: number): boolean {
  const kLng = 111320 * Math.cos((midLat * Math.PI) / 180), kLat = 111320;
  const step = Math.max(1, Math.floor(ring.length / 300));
  for (let i = 0; i < ring.length; i += step) {
    const [x, y] = ring[i];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, ux = Math.cos(a), uy = Math.sin(a);
      const p1x = x + (400 * ux) / kLng, p1y = y + (400 * uy) / kLat;
      const p2x = x + (1200 * ux) / kLng, p2y = y + (1200 * uy) / kLat;
      if (!isLand(p1x, p1y) && !isLand(p2x, p2y)) return true;
    }
  }
  return false;
}

const stats: Record<string, unknown> = {};
const cents: Record<string, [number, number]> = {};
// On tidal water, but missed by the FEMA test below (levees, sloughs, or no mapped coastal zone).
const TIDAL_BY_HAND = new Set(["Marin City", "Mill Valley", "Benicia", "Suisun City", "Petaluma", "Union City", "San Carlos", "Belmont"]);
const log: Record<string, unknown>[] = [];
for (const f of hoods) {
  const name = String(f.properties.nhood), region = String(f.properties.region);
  if (region === "sf") {
    if (!sfStats[name] || !sfCent[name]) throw new Error("missing SF " + name);
    stats[name] = { ...sfStats[name], region: "sf" };
    cents[name] = sfCent[name];
    continue;
  }
  const nh = prepare(polysOf(f));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of nh) { minX = Math.min(minX, p.bbox[0]); minY = Math.min(minY, p.bbox[1]); maxX = Math.max(maxX, p.bbox[2]); maxY = Math.max(maxY, p.bbox[3]); }
  const midLat = (minY + maxY) / 2;
  const kLng = 111320 * Math.cos((midLat * Math.PI) / 180);
  const wM = (maxX - minX) * kLng, hM = (maxY - minY) * 111320;
  const spacing = Math.max(40, Math.sqrt((wM * hM) / 40000));
  const dLat = spacing / 111320, dLng = spacing / kLng;
  let n = 0, nH = 0, nC = 0, nT = 0;
  for (let y = minY + dLat / 2; y < maxY; y += dLat) for (let x = minX + dLng / 2; x < maxX; x += dLng) {
    if (!inPrepared(x, y, nh)) continue;
    n++;
    if (inPrepared(x, y, femaHigh)) nH++;
    if (inPrepared(x, y, femaCoast)) nC++;
    if (inPrepared(x, y, femaTidalAE)) nT++;
  }
  const pct = (k: number) => (n ? r1((k / n) * 100) : 0);
  const shore = (nC > 0 || nT > 0) && nh.some((p) => touchesOpenWater(p.poly[0], midLat));
  const coastal = TIDAL_BY_HAND.has(name) || (shore && (pct(nC) > 0.3 || pct(nT) > 0.3));
  const c = repPoint(polysOf(f));
  stats[name] = { sfpucPct: 0, femaHighPct: pct(nH), femaModPct: 0, centroid: c, bbox: [r5(minX), r5(minY), r5(maxX), r5(maxY)], coastal, region };
  cents[name] = c;
  log.push({ name, region, n, spacing: Math.round(spacing), high: pct(nH), vve: pct(nC), tidalAE: pct(nT), coastal });
}
writeFileSync("public/data/bay/neighborhood-stats.json", JSON.stringify(stats, null, 1) + "\n");
writeFileSync("data/bay/centroids.json", JSON.stringify(cents, null, 1) + "\n");
console.table((log as any[]).filter((r) => r.coastal));
console.log(Object.keys(stats).length, "stats rows;", (log as any[]).filter((r) => r.coastal).length, "coastal non-SF");
