// Generates data/la/centroids.json (nhood -> [lng, lat]) from public/data/la/neighborhoods.geojson.
// Area-weighted centroid of each neighborhood's largest polygon (same method as scripts/centroids.ts).
// Run: node --experimental-strip-types --no-warnings scripts/la/centroids.ts
import { readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error TS5097: the .ts extension is required by node --experimental-strip-types
import { type Feature, type Ring, polysOf } from "./geo-utils.ts";

const gj = JSON.parse(readFileSync("public/data/la/neighborhoods.geojson", "utf8"));

function ringCentroid(ring: Ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  a /= 2;
  return { area: Math.abs(a), c: [cx / (6 * a), cy / (6 * a)] as [number, number] };
}

const out: Record<string, [number, number]> = {};
for (const f of gj.features as Feature[]) {
  let best = { area: -1, c: [0, 0] as [number, number] };
  for (const p of polysOf(f)) {
    const r = ringCentroid(p[0]);
    if (r.area > best.area) best = r;
  }
  out[String(f.properties.nhood)] = [Number(best.c[0].toFixed(5)), Number(best.c[1].toFixed(5))];
}
writeFileSync("data/la/centroids.json", JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${Object.keys(out).length} centroids`);
