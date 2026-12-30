import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { parseGauges } from "./gauges.ts";
// @ts-expect-error TS5097
import { parseLookup } from "./alerts.ts";
// @ts-expect-error TS5097
import { parseNwsTideForecast } from "./tides.ts";
// @ts-expect-error TS5097
import { _resetLive, serveLive } from "../serve/live.ts";

const NOW = Date.parse("2026-12-30T19:30:00Z");
const g = (lid: string, cat: string, o: object = {}, f: object = {}) => ({
  lid, name: `Creek  ${lid} NR Town`, latitude: 37.3, longitude: -121.9,
  status: { observed: { primary: 5, primaryUnit: "ft", floodCategory: cat, validTime: "2026-12-30T18:45:00Z", ...o }, forecast: { primary: -999, floodCategory: "fcst_not_current", validTime: "0001-01-01T00:00:00Z", ...f } },
});

test("gauges: only elevated, current readings are kept, worst first", () => {
  const out = parseGauges(
    [
      g("CALM", "no_flooding"),
      g("ACT", "action"),
      g("MOD", "moderate"),
      g("OLD", "major", { validTime: "2026-12-30T10:00:00Z" }), // 9.5 h old
      g("BAD", "major", { primary: -999 }),
      g("FCST", "no_flooding", {}, { primary: 9.3, floodCategory: "minor", validTime: "2026-12-31T00:00:00Z" }),
      g("PAST", "no_flooding", {}, { primary: 9.3, floodCategory: "minor", validTime: "2026-12-30T00:00:00Z" }),
    ],
    NOW,
    () => "south-bay",
  );
  assert.deepEqual(out.map((x: { id: string }) => x.id), ["MOD", "ACT", "FCST"]);
  assert.equal(out[0].name, "Creek MOD near Town");
  assert.equal(out[2].category, null);
  assert.equal(out[2].forecast!.category, "minor");
  assert.equal(parseGauges([g("X", "major")], NOW, () => null).length, 0, "outside the nine counties");
});

test("alert lookup: a list of zones is one request with no box filter", () => {
  assert.deepEqual(parseLookup("zones:CAC081,CAZ508"), { query: "zone=CAC081,CAZ508", box: null });
});

test("tides: NWS 'on December 31st' wording parses, and January rolls to the next year", () => {
  const text = "At the San Francisco tidal gauge, high tide\nis expected to be 2.0 ft above normal (7.8 ft MLLW) at 5:35 AM\non December 31st. These predictions include up to 2.0 ft of surge.";
  assert.deepEqual(parseNwsTideForecast(text, "2026-12-30T09:09:00-08:00"), [{ date: "2026-12-31", time: "05:35", ft: 7.8 }]);
  assert.deepEqual(parseNwsTideForecast(text.replace("December 31st", "January 1st"), "2026-12-30T09:09:00-08:00"), [{ date: "2027-01-01", time: "05:35", ft: 7.8 }]);
  assert.deepEqual(parseNwsTideForecast(text.replace("December 31st", "March 1st"), "2026-12-30T09:09:00-08:00"), []);
});

test("live: one source down never hides the other, and old data is not shown as current", async () => {
  _resetLive();
  let now = NOW;
  let chpUp = true;
  const later: (() => Promise<unknown>)[] = [];
  const deps = {
    now: () => now, schedule: (fn: () => Promise<unknown>) => void later.push(fn), warn: () => {},
    fetchCalls: async () => [],
    fetchChp: async () => { if (!chpUp) throw new Error("down"); return [{ id: "a" }] as never[]; },
    fetchGauges: async () => { throw new Error("down"); },
  };
  const first = await serveLive(deps);
  assert.equal(first.roadIncidents.length, 1);
  assert.deepEqual(first.failed, ["gauges"]);
  chpUp = false;
  now += 50 * 60_000;
  await serveLive(deps);
  await Promise.all(later.splice(0).map((f) => f()));
  assert.deepEqual((await serveLive(deps)).failed, ["chp", "gauges"]);
});
