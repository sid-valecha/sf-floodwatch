// Small JSON files the app imports, derived from the Bay geo data pack.
//   data/bay/counties.json  county outlines as importable JSON
//   data/bay/areas.json     place names grouped by area, for the X/Grok prompt
// Run: node --experimental-strip-types --no-warnings scripts/bay/derive.ts
import { readFileSync, writeFileSync } from "node:fs";
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
writeFileSync("data/bay/counties.json", JSON.stringify(read("data/bay/counties.geojson")) + "\n");
const LABEL: Record<string, string> = { sf: "San Francisco", peninsula: "Peninsula (San Mateo County)", "south-bay": "South Bay (Santa Clara County)", "east-bay": "East Bay (Alameda and Contra Costa)", "north-bay": "North Bay (Marin, Sonoma, Napa, Solano)" };
const areas: Record<string, string[]> = {};
for (const f of read("public/data/bay/neighborhoods.geojson").features) (areas[LABEL[f.properties.region]] ??= []).push(f.properties.nhood);
for (const k of Object.keys(areas)) areas[k].sort();
writeFileSync("data/bay/areas.json", JSON.stringify(areas, null, 1) + "\n");
console.log(Object.entries(areas).map(([k, v]) => `${k}: ${v.length}`).join("\n"));
