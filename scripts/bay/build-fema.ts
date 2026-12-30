// Builds public/data/bay/fema-<region>.geojson (SFHA zones A/AE/AO/AH/V/VE) from <rawDir>/fema-<region>/p*.json (Esri JSON pages).
// Usage: node --experimental-strip-types --no-warnings scripts/bay/build-fema.ts <rawDir>
import { copyFileSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097
import { type Feature, type Poly, type Ring, inPrepared, prepare, ringBbox, roundRing, signedArea, simplifyRing } from "../la/geo-utils.ts";
// @ts-expect-error TS5097
import { readShp } from "./shp.ts";
// @ts-expect-error TS5097
import { COUNTIES } from "./regions.ts";

const raw = process.argv[2];
if (!raw) throw new Error("usage: build-fema.ts <rawDir>");
const MAX_BYTES = 1.45e6;
const ZONES = new Set(["A", "AE", "AO", "AH", "V", "VE"]);
// Per-attempt [tolerance deg, min polygon area deg^2]; the first that fits MAX_BYTES wins.
const LADDER: [number, number][] = [[0.00010, 2e-8], [0.00015, 4e-8], [0.0002, 8e-8], [0.0003, 1.5e-7], [0.0004, 3e-7], [0.0006, 6e-7]];

const land = (readShp(`${raw}/cb/county/cb_2023_us_county_500k`) as any[]).filter((f) => f.properties.STATEFP === "06" && COUNTIES[f.properties.COUNTYFP]);

function esriPolys(g: { rings: number[][][] }): Poly[] {
  const polys: Poly[] = [], holes: Ring[] = [];
  for (const r of g.rings) (signedArea(r) < 0 ? polys.push([r]) : holes.push(r));
  for (const h of holes) {
    const host = polys.find((p) => inRingPt(h[0][0], h[0][1], p[0])) ?? polys[0];
    if (host) host.push(h);
  }
  return polys;
}
function inRingPt(x: number, y: number, ring: Ring) { return inPrepared(x, y, [{ poly: [ring], bbox: ringBbox(ring) }]); }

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

copyFileSync("public/data/fema-flood.geojson", "public/data/bay/fema-sf.geojson");
console.log("fema-sf copied");

for (const region of ["peninsula", "south-bay", "east-bay", "north-bay"]) {
  const lp = prepare(land.filter((f) => COUNTIES[f.properties.COUNTYFP].region === region).flatMap((f) => f.polys));
  const dir = `${raw}/fema-${region}`;
  const seen = new Set<string>();
  const kept: { zone: string; bfe: string; polys: Poly[] }[] = [];
  let total = 0, dropWater = 0;
  for (const file of readdirSync(dir).filter((n) => /^p\d+\.json$/.test(n)).sort()) {
    for (const f of JSON.parse(readFileSync(`${dir}/${file}`, "utf8")).features) {
      const a = f.attributes;
      const zone = String(a.FLD_ZONE);
      if (!ZONES.has(zone)) continue;
      const id = String(a.FLD_AR_ID ?? a.OBJECTID);
      if (seen.has(id)) continue;
      seen.add(id); total++;
      if (!f.geometry?.rings) continue;
      const polys = esriPolys(f.geometry);
      // Keep only pieces that touch this region's land (a vertex or the bbox centre inside county land): drops other regions and open water.
      const mine = polys.filter((p) => {
        for (const [x, y] of p[0]) if (inPrepared(x, y, lp)) return true;
        const [x0, y0, x1, y1] = ringBbox(p[0]);
        return inPrepared((x0 + x1) / 2, (y0 + y1) / 2, lp);
      });
      if (!mine.length) { dropWater++; continue; }
      const bfe = Number(a.STATIC_BFE);
      kept.push({ zone, bfe: (Number.isFinite(bfe) ? bfe : -9999).toFixed(1), polys: mine });
    }
  }
  let result = "", n = 0, used = LADDER[0];
  for (const [tol, minA] of LADDER) {
    const feats: Feature[] = [];
    for (const k of kept) {
      const s = simplifyPolys(k.polys, tol, minA);
      if (!s.length) continue;
      feats.push({ type: "Feature", properties: { fld_zone: k.zone, risk: "high", static_bfe: k.bfe }, geometry: s.length === 1 ? { type: "Polygon", coordinates: s[0] } : { type: "MultiPolygon", coordinates: s } });
    }
    result = JSON.stringify({ type: "FeatureCollection", features: feats }) + "\n";
    n = feats.length; used = [tol, minA];
    if (result.length <= MAX_BYTES) break;
  }
  writeFileSync(`public/data/bay/fema-${region}.geojson`, result);
  console.log(region, `source features ${total}, outside region land/water ${dropWater}, written ${n}, tol ${used[0]}, minArea ${used[1]}, ${(result.length / 1024).toFixed(0)} KB`);
}
