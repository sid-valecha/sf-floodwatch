// Per-neighborhood flood-zone coverage for LA by grid sampling (~40 m); same schema as public/data/neighborhood-stats.json.
// Run: node --experimental-strip-types --no-warnings scripts/la/neighborhood-stats.ts
// "coastal" = V/VE (coastal high hazard) zone covers >0.5% of the area, or a hotspot lies inside.
// LA has no SFPUC-style modeled layer, so sfpucPct is always 0; the FEMA file holds only SFHA zones
// (all "high"), so femaModPct is always 0.
import { readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097: the .ts extension is required by node --experimental-strip-types
import { type Feature, inPrepared, polysOf, prepare } from "./geo-utils.ts";

const load = (p: string) => JSON.parse(readFileSync(p, "utf8")).features as Feature[];
const HOTSPOTS: [number, number][] = (JSON.parse(readFileSync("data/la/hotspots.json", "utf8")) as { lng: number; lat: number; coastal: boolean }[]).filter((h) => h.coastal).map(
  (h) => [h.lng, h.lat],
);

const r1 = (n: number) => Math.round(n * 10) / 10;
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

const hoods = load("public/data/la/neighborhoods.geojson");
const fema = load("public/data/la/fema-flood.geojson");
const femaHigh = prepare(fema.filter((f) => f.properties.risk === "high").flatMap(polysOf));
// Inland SFHA (LA River, washes) is common in LA, so "coastal" keys off coastal-hazard (V/VE) zones, not any high zone.
const femaCoast = prepare(fema.filter((f) => f.properties.fld_zone === "V" || f.properties.fld_zone === "VE").flatMap(polysOf));
const femaMod = prepare(fema.filter((f) => f.properties.risk === "moderate").flatMap(polysOf));

const SPACING_M = 40;
const out: Record<string, unknown> = {};
const rows: Record<string, unknown>[] = [];

for (const f of hoods) {
  const name = String(f.properties.nhood);
  const nh = prepare(polysOf(f));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of nh) {
    minX = Math.min(minX, p.bbox[0]); minY = Math.min(minY, p.bbox[1]);
    maxX = Math.max(maxX, p.bbox[2]); maxY = Math.max(maxY, p.bbox[3]);
  }
  const midLat = (minY + maxY) / 2;
  const dLat = SPACING_M / 111320;
  const dLng = SPACING_M / (111320 * Math.cos((midLat * Math.PI) / 180));
  let n = 0, nH = 0, nM = 0, nC = 0, sx = 0, sy = 0;
  for (let y = minY + dLat / 2; y < maxY; y += dLat) {
    for (let x = minX + dLng / 2; x < maxX; x += dLng) {
      if (!inPrepared(x, y, nh)) continue;
      n++; sx += x; sy += y;
      if (inPrepared(x, y, femaHigh)) nH++;
      if (inPrepared(x, y, femaMod)) nM++;
      if (inPrepared(x, y, femaCoast)) nC++;
    }
  }
  let centroid: [number, number];
  if (n > 0) centroid = [r5(sx / n), r5(sy / n)];
  else {
    const ring = nh[0].poly[0];
    centroid = [r5(ring.reduce((a, c) => a + c[0], 0) / ring.length), r5(ring.reduce((a, c) => a + c[1], 0) / ring.length)];
  }
  const pct = (k: number) => (n ? r1((k / n) * 100) : 0);
  const femaHighPct = pct(nH);
  const hotspotIn = HOTSPOTS.some(([x, y]) => inPrepared(x, y, nh));
  const coastal = pct(nC) > 0.5 || hotspotIn;
  out[name] = { sfpucPct: 0, femaHighPct, femaModPct: pct(nM), centroid, bbox: [r5(minX), r5(minY), r5(maxX), r5(maxY)], coastal };
  rows.push({ nhood: name, samples: n, femaHighPct, femaModPct: pct(nM), coastal, hotspot: hotspotIn });
}

writeFileSync("public/data/la/neighborhood-stats.json", JSON.stringify(out, null, 1) + "\n");
console.table(rows.filter((r) => r.coastal));
console.log(`${Object.keys(out).length} neighborhoods written`);
