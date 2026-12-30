import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getCity, LIVE_CITY_IDS, parseCity } from "./index.ts";
// @ts-expect-error TS5097
import { getRegion, PLACE_REGIONS, regionFromPath, REGIONS } from "./regions.ts";
// @ts-expect-error TS5097
import { regionAt } from "./region-lookup.ts";
// @ts-expect-error TS5097
import { getServerCity } from "./server.ts";
// @ts-expect-error TS5097
import { CITIES, paidCities } from "../reports/cities.ts";
// @ts-expect-error TS5097
import { centroidPoint, centroidsFor, geocodeUrl } from "../reports/place.ts";
// @ts-expect-error TS5097
import { dailyCaps, POLICY } from "../spend/policy.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));

test("regions: every tab has a config, a path and a server entry; LA is off", () => {
  assert.deepEqual([...LIVE_CITY_IDS].sort(), REGIONS.map((r: { id: string }) => r.id).sort());
  for (const r of REGIONS) {
    assert.equal(getCity(r.id).path, r.path);
    assert.equal(regionFromPath(r.path), r.id);
    assert.equal(parseCity(r.id), r.id);
    assert.equal(getServerCity(r.id).id, r.id);
  }
  assert.equal(parseCity(null), "bay");
  assert.equal(parseCity("la"), null);
  assert.equal(regionFromPath("/nope"), "bay");
});

test("regions: known places fall in the right region, neighbors outside the Bay in none", () => {
  const cases: [number, number, string | null][] = [
    [-121.8863, 37.3382, "south-bay"], [-122.3255, 37.563, "peninsula"], [-122.0808, 37.6688, "east-bay"], [-122.2669, 38.0333, "east-bay"],
    [-122.5889, 37.9871, "north-bay"], [-122.4194, 37.7749, "sf"], [-121.5683, 37.0058, "south-bay"], [-122.0308, 36.9741, null], [-121.4016, 36.8525, null],
  ];
  for (const [x, y, want] of cases) assert.equal(regionAt(x, y), want, `${x},${y}`);
});

test("data pack: every place has stats, a centroid and a region", () => {
  const stats = json("public/data/bay/neighborhood-stats.json");
  const names: string[] = json("public/data/bay/neighborhoods.geojson").features.map((f: { properties: { nhood: string } }) => f.properties.nhood);
  assert.equal(new Set(names).size, names.length, "names are unique");
  assert.ok(names.length > 120);
  for (const n of names) {
    assert.ok(stats[n] && PLACE_REGIONS.includes(stats[n].region), `stats for ${n}`);
    assert.ok(centroidsFor("bay")[n], `centroid for ${n}`);
  }
  assert.equal(CITIES.bay.neighborhoods.length, names.length);
  assert.deepEqual(Object.values(CITIES.bay.areas!).flat().sort(), [...names].sort());
});

test("reports: one paid feed for the Bay, inside X's query limit and the unchanged global budget", () => {
  assert.deepEqual(paidCities({}).map((c: { id: string }) => c.id), ["bay"]);
  assert.ok(CITIES.bay.query.length <= 512);
  assert.deepEqual(dailyCaps(true, "bay"), { xGlobal: 1000, xCity: 1000, grokGlobal: 600, grokCity: 600 });
  assert.equal(dailyCaps(false, "bay").xCity, Math.floor(POLICY.xPostsPerDayGlobal / 3));
});

test("geocoding: a street is looked up in its own city", () => {
  assert.match(decodeURIComponent(geocodeUrl("Main St", "bay", "Hayward")), /Main St, Hayward, CA/);
  assert.match(decodeURIComponent(geocodeUrl("Folsom St", "bay", "Mission")), /Folsom St, San Francisco, CA/);
  assert.match(decodeURIComponent(geocodeUrl("White Rd", "bay", "Alum Rock (San Jose)")), /White Rd, San Jose, CA/);
  assert.ok(centroidPoint("Hayward", "x", "bay"));
});

test("content: no region text promises safety, and every hotspot has a source", () => {
  for (const id of PLACE_REGIONS) {
    const c = getCity(id);
    const text = JSON.stringify({ ...c, description: c.description }).replace(/https?:[^"]+/g, "").replace("not an official safety tool", "");
    assert.doesNotMatch(text, /\bsafe\b|will flood/i, id);
    if (id !== "sf") assert.ok(c.hotspots.length >= 3 && c.hotspots.every((h: { source?: string }) => /^https?:\/\//.test(h.source ?? "")), id);
    assert.ok(getRegion(id).title.endsWith("Flood Watch"));
  }
});

test("news incidents: valid region, place in that region, source link, and a time", () => {
  for (const r of json("data/bay/incidents.json")) {
    assert.ok(PLACE_REGIONS.includes(r.region), r.id);
    assert.equal(regionAt(r.lng, r.lat), r.region, `${r.id} pin is outside ${r.region}`);
    assert.match(r.url, /^https:\/\//);
    assert.ok(Date.parse(r.createdAt) >= Date.parse("2026-12-29T00:00:00-08:00"), r.id);
    assert.doesNotMatch(r.summary, /\bsafe\b|will flood/i);
  }
});

test("flood zones: every zone in a region's file is inside the area that loads it", () => {
  for (const id of PLACE_REGIONS) {
    const [[w, s], [e, n]] = getRegion(id).floodBounds!;
    const check = (c: unknown): void => {
      const pts = c as unknown[];
      if (typeof pts[0] !== "number") return pts.forEach(check);
      const [lng, lat] = pts as number[];
      assert.ok(lng >= w && lng <= e && lat >= s && lat <= n, `${id}: ${lng},${lat}`);
    };
    for (const f of json(`public/data/bay/fema-${id}.geojson`).features) check(f.geometry.coordinates);
  }
  // Gilroy sits outside the South Bay tab's frame, which is how its zones went missing.
  assert.ok(getRegion("south-bay").floodBounds![0][1] < 37.0);
});
