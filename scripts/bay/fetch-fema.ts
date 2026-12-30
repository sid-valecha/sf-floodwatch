// Downloads FEMA NFHL layer 28 SFHA polygons for one Bay Area region into <rawDir>/fema-<region>/p*.json.
// Usage: node --experimental-strip-types --no-warnings scripts/bay/fetch-fema.ts <rawDir> <region>
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

const ENVELOPES: Record<string, string> = {
  peninsula: "-122.52,37.10,-122.08,37.71",
  "south-bay": "-122.21,36.89,-121.20,37.50",
  "east-bay": "-122.43,37.45,-121.47,38.12",
  "north-bay": "-123.55,37.70,-121.50,38.90",
};
const [raw, region] = process.argv.slice(2);
const env = ENVELOPES[region];
if (!raw || !env) throw new Error("usage: fetch-fema.ts <rawDir> <region>");
// FEMA's own NFHL MapServer (https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query) resets connections under load;
// FEMA_SOURCE=mirror uses the ArcGIS Living Atlas "USA Flood Hazard Reduced Set" (same FLD_ZONE/STATIC_BFE fields).
const BASE = process.env.FEMA_SOURCE === "mirror"
  ? "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/USA_Flood_Hazard_Reduced_Set_gdb/FeatureServer/0/query"
  : "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query";
const WHERE = "FLD_ZONE IN ('A','AE','AO','AH','V','VE')";
const dir = `${raw}/fema-${region}`;
mkdirSync(dir, { recursive: true });

async function post(params: Record<string, string>, tries = 15): Promise<any> {
  const args = ["-s", "-m", "240", "-A", "flood-map/1.0"];
  for (const [k, v] of Object.entries({ f: "json", ...params })) args.push("--data-urlencode", `${k}=${v}`);
  args.push(BASE);
  for (let i = 0; i < tries; i++) {
    try {
      const { stdout } = await exec("curl", args, { maxBuffer: 512 * 1024 * 1024 });
      const j = JSON.parse(stdout);
      if (j.error) throw new Error(JSON.stringify(j.error));
      return j;
    } catch (e) {
      console.warn(region, "retry", i, String(e).slice(0, 100));
      await new Promise((r) => setTimeout(r, Math.min(90000, 10000 * (i + 1))));
    }
  }
  throw new Error("failed " + region);
}

const ids: number[] = (await post({ where: WHERE, geometry: env, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects", returnIdsOnly: "true" })).objectIds ?? [];
console.log(region, "ids", ids.length);
const PAGE = 100;
const pages: number[] = [];
for (let i = 0; i < ids.length; i += PAGE) pages.push(i);
let next = 0;
async function worker() {
  while (next < pages.length) {
    const i = pages[next++];
    const file = `${dir}/p${String(i).padStart(6, "0")}.json`;
    if (existsSync(file)) continue;
    const j = await post({
      objectIds: ids.slice(i, i + PAGE).join(","),
      outFields: "OBJECTID,FLD_AR_ID,FLD_ZONE,STATIC_BFE",
      outSR: "4326",
      returnGeometry: "true",
      geometryPrecision: "5",
      maxAllowableOffset: "0.0001",
    });
    writeFileSync(file, JSON.stringify(j));
    console.log(region, i, "/", ids.length);
  }
}
await Promise.all([worker(), worker()]);
console.log(region, "done");
