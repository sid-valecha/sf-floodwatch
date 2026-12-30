// Sanity checks for the Bay data pack. Usage: node --experimental-strip-types --no-warnings scripts/bay/verify.ts
import { readFileSync, statSync } from "node:fs";
// @ts-expect-error TS5097
import { type Feature, inPrepared, polysOf, prepare } from "../la/geo-utils.ts";
const J = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const hoods: Feature[] = J("public/data/bay/neighborhoods.geojson").features;
const stats = J("public/data/bay/neighborhood-stats.json"), cents = J("data/bay/centroids.json");
const counties: Feature[] = J("data/bay/counties.geojson").features;
let bad = 0;
const fail = (m: string) => { bad++; console.log("FAIL", m); };
const names = hoods.map((f) => String(f.properties.nhood));
if (new Set(names).size !== names.length) fail("duplicate names");
const prep = hoods.map((f) => ({ f, ps: prepare(polysOf(f)) }));
for (const f of hoods) {
  const n = String(f.properties.nhood);
  if (!stats[n]) fail("no stats " + n);
  if (!cents[n]) fail("no centroid " + n);
  else if (!inPrepared(cents[n][0], cents[n][1], prep.find((p) => p.f === f)!.ps)) fail("centroid outside " + n);
  if (stats[n] && stats[n].region !== f.properties.region) fail("region mismatch " + n);
}
if (Object.keys(stats).length !== names.length || Object.keys(cents).length !== names.length) fail("count mismatch");
const cp = counties.map((f) => ({ r: f.properties.region, c: f.properties.county, ps: prepare(polysOf(f)) }));
const pts: [string, number, number][] = [["San Jose", 37.3382, -121.8863], ["San Mateo", 37.563, -122.3255], ["Hayward", 37.6688, -122.0808], ["Rodeo", 38.0333, -122.2669], ["Fairfax", 37.9871, -122.5889], ["SF", 37.7749, -122.4194], ["Gilroy", 37.0058, -121.5683]];
for (const [label, lat, lng] of pts) {
  const h = prep.find((p) => inPrepared(lng, lat, p.ps)); // file is ordered SF first, then smallest-first
  const c = cp.find((p) => inPrepared(lng, lat, p.ps));
  console.log(label.padEnd(10), "->", h ? `${h.f.properties.nhood} [${h.f.properties.region}]` : "NO NHOOD", "| county:", c ? `${c.c} [${c.r}]` : "NONE");
}
for (const p of ["data/bay/counties.geojson", "public/data/bay/neighborhoods.geojson", "public/data/bay/neighborhood-stats.json", "data/bay/centroids.json", ...["sf", "peninsula", "south-bay", "east-bay", "north-bay"].map((r) => `public/data/bay/fema-${r}.geojson`)]) {
  console.log(p, (statSync(p).size / 1024).toFixed(0) + " KB");
}
console.log(names.length, "neighborhoods,", counties.length, "counties,", bad, "failures");
