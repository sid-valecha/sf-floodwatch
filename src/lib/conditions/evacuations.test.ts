import assert from "node:assert/strict";
import test from "node:test";
import { fetchEvacuations, parseEvacuations, type RawZone } from "./evacuations.ts";

const NOW = Date.parse("2026-12-31T22:00:00-08:00");
const look = { place: () => "Morgan Hill", region: () => "south-bay" as const };
const zone = (a: Partial<RawZone["attributes"]>, x = -121.7): RawZone => ({
  attributes: { COUNTY: "SANTA CLARA", ZONE_ID: "US-CA-XSC-SCC-165-B", STATUS: "Evacuation Order", NOTES: "Life-threatening flooding. LEAVE NOW.", EDIT_DATE: NOW - 30 * 3600_000, ...a },
  centroid: { x, y: 37.07 },
});

test("an order in effect is shown with its zone, whatever its age", () => {
  const [r, ...rest] = parseEvacuations([zone({})], NOW, look);
  assert.equal(rest.length, 0);
  assert.equal(r.summary, "Evacuation order (zone SCC-165-B): Life-threatening flooding. LEAVE NOW.");
  assert.equal(r.evacuation, true);
  assert.equal(r.neighborhood, "Morgan Hill");
});

test("warnings, lifted orders and fire orders are left out", () => {
  const out = parseEvacuations([zone({ STATUS: "Evacuation Warning" }), zone({ STATUS: "Clear" }), zone({ NOTES: "Brush fire. Leave now." })], NOW, look);
  assert.deepEqual(out, []);
});

test("zones under the same order become one report", () => {
  const out = parseEvacuations([zone({ ZONE_ID: "US-CA-XSC-SCC-2" }), zone({ ZONE_ID: "US-CA-XSC-SCC-1" })], NOW, look);
  assert.equal(out.length, 1);
  assert.match(out[0].summary, /zones SCC-1, SCC-2/);
});

test("an error sent as HTTP 200 is a failure, not 'no orders'", async () => {
  const bad = (async () => Response.json({ error: { message: "Invalid query" } })) as unknown as typeof fetch;
  await assert.rejects(fetchEvacuations(NOW, look, bad), /Invalid query/);
});
