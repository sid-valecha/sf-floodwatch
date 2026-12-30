import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { _resetConditions, serveConditions } from "./conditions.ts";
// @ts-expect-error TS5097
import { _resetTides, serveTides } from "./tides.ts";
// @ts-expect-error TS5097
import { _resetTransit, serveTransit } from "./transit.ts";
// @ts-expect-error TS5097
import { createKicker, once } from "./keyed.ts";
// @ts-expect-error TS5097
import { emptyReportsPayload, refreshMayBeDue } from "./reports.ts";
// @ts-expect-error TS5097
import { fetchMergedAlerts, mergeAlertFeatures } from "../conditions/alerts.ts";
// @ts-expect-error TS5097
import { getLevel } from "../spend/refresh.ts";
// @ts-expect-error TS5097
import { MemoryStore } from "../spend/store.ts";
import type { ConditionsPayload, RoadIncident } from "../conditions/types";
import type { TideOutlook } from "../conditions/tides";

const payload = (tag: string): ConditionsPayload => ({
  fetchedAt: tag, alerts: [], alertsGeoJSON: { type: "FeatureCollection", features: [] }, hourly: [], rain: null,
  tide: { stationId: tag, stationName: tag, waterLevelFt: null, waterLevelTime: null, nextHigh: null }, failed: [],
});
const incident = (tag: string): RoadIncident => ({ id: tag, type: "t", location: tag, area: "", createdAt: "2026-12-30T00:00:00Z", lng: 0, lat: 0, neighborhood: null, url: "u" });

function conditionsDeps(clock: { t: number }, calls: string[]) {
  const bg: (() => Promise<unknown>)[] = [];
  return {
    bg,
    deps: {
      now: () => clock.t,
      schedule: (fn: () => Promise<unknown>) => void bg.push(fn),
      getConditions: async (c: { id: string }) => (calls.push(`cond:${c.id}`), payload(c.id)),
      fetchChp: async (c: { id: string }) => (calls.push(`chp:${c.id}`), [incident(c.id)]),
      warn: () => {},
    },
  };
}

test("conditions: SF then LA then SF each get their own data and caches", async () => {
  _resetConditions();
  const clock = { t: 1_000_000 };
  const calls: string[] = [];
  const { deps, bg } = conditionsDeps(clock, calls);
  const sf1 = await serveConditions("sf", deps);
  const la1 = await serveConditions("la", deps);
  assert.equal(sf1.tide.stationId, "sf");
  assert.equal(la1.tide.stationId, "la");
  for (const f of bg.splice(0)) await f(); // CHP refreshes run after the response
  const sf2 = await serveConditions("sf", deps);
  const la2 = await serveConditions("la", deps);
  assert.equal(sf2.tide.stationId, "sf");
  assert.equal(la2.tide.stationId, "la");
  assert.deepEqual(sf2.roadIncidents!.map((i) => i.id), ["sf"]);
  assert.deepEqual(la2.roadIncidents!.map((i) => i.id), ["la"]);
  assert.deepEqual(calls.filter((c) => c.startsWith("cond:")), ["cond:sf", "cond:la"], "second round served from each city's own cache");
  assert.equal(bg.length, 0, "fresh CHP caches schedule nothing");
});

test("conditions: concurrent requests share one in-flight fetch per city, never across cities", async () => {
  _resetConditions();
  const calls: string[] = [];
  const { deps } = conditionsDeps({ t: 5 }, calls);
  await Promise.all([serveConditions("sf", deps), serveConditions("sf", deps), serveConditions("la", deps), serveConditions("la", deps)]);
  assert.deepEqual(calls.filter((c) => c.startsWith("cond:")).sort(), ["cond:la", "cond:sf"]);
});

test("conditions: LA CHP failure keeps LA's last good incidents and does not touch SF's", async () => {
  _resetConditions();
  const clock = { t: 0 };
  const bg: (() => Promise<unknown>)[] = [];
  let laFails = false;
  const deps = {
    now: () => clock.t,
    schedule: (fn: () => Promise<unknown>) => void bg.push(fn),
    getConditions: async (c: { id: string }) => payload(c.id),
    fetchChp: async (c: { id: string }) => {
      if (c.id === "la" && laFails) throw new Error("down");
      return [incident(c.id)];
    },
    warn: () => {},
  };
  await serveConditions("sf", deps);
  await serveConditions("la", deps);
  for (const f of bg.splice(0)) await f();
  clock.t += 10 * 60_000;
  laFails = true;
  await serveConditions("sf", deps);
  await serveConditions("la", deps);
  for (const f of bg.splice(0)) await f();
  const sf = await serveConditions("sf", deps);
  const la = await serveConditions("la", deps);
  assert.deepEqual(sf.roadIncidents!.map((i) => i.id), ["sf"]);
  assert.deepEqual(la.roadIncidents!.map((i) => i.id), ["la"], "kept the previous LA data");
});

const outlook = (tag: string): TideOutlook => ({ days: [], minorFloodFt: tag === "la" ? 7 : 7.04, failed: false, surge: "ok", coastalAlerts: [] });

test("tides: per-city cache and day key; failure falls back to the city's own flood level", async () => {
  _resetTides();
  const calls: string[] = [];
  const deps = {
    now: () => 10,
    today: () => "20261230",
    fetchOutlook: async (_t: string, c: { id: string }) => (calls.push(c.id), outlook(c.id)),
  };
  assert.equal((await serveTides("sf", deps)).minorFloodFt, 7.04);
  assert.equal((await serveTides("la", deps)).minorFloodFt, 7);
  assert.equal((await serveTides("sf", deps)).minorFloodFt, 7.04);
  assert.deepEqual(calls, ["sf", "la"]);

  _resetTides();
  const bad = { ...deps, fetchOutlook: async () => { throw new Error("x"); } };
  const la = await serveTides("la", bad);
  assert.deepEqual([la.failed, la.minorFloodFt], [true, 7]);
  const sf = await serveTides("sf", bad);
  assert.deepEqual([sf.failed, sf.minorFloodFt], [true, 7.04]);
});

test("transit: LA returns an empty payload and never calls BART; SF still does", async () => {
  _resetTransit();
  let bart = 0;
  const deps = {
    now: () => 1000,
    schedule: () => {},
    fetchBart: async () => (bart++, { advisories: [], elevators: [] }),
    pending: () => ["Muni"],
    warn: () => {},
  };
  const la = await serveTransit("la", deps);
  assert.deepEqual([la.alerts, la.failed, la.pending], [[], [], []]);
  assert.equal(bart, 0);
  const sf = await serveTransit("sf", deps);
  assert.equal(bart, 1);
  assert.deepEqual(sf.pending, ["Muni"]);
  assert.deepEqual(sf.failed, []);
  await serveTransit("la", deps);
  assert.equal(bart, 1);
});

test("kicker and once: keyed per city", async () => {
  let t = 0;
  const kick = createKicker(20_000, () => t);
  const ran: string[] = [];
  const run = (id: string) => async () => void ran.push(id);
  assert.ok(kick("sf", run("sf")));
  assert.ok(kick("la", run("la")), "LA is not blocked by SF's kick");
  assert.equal(kick("sf", run("sf")), null, "SF is rate limited");
  t = 20_000;
  await new Promise((r) => setTimeout(r, 0)); // let the first runs settle
  assert.ok(kick("sf", run("sf2")));
  const map = new Map<string, Promise<string>>();
  let n = 0;
  const f = (v: string) => async () => (n++, v);
  const [a, b, c] = await Promise.all([once(map, "sf", f("sf")), once(map, "sf", f("zzz")), once(map, "la", f("la"))]);
  assert.deepEqual([a, b, c, n], ["sf", "sf", "la", 2]);
  assert.equal(map.size, 0);
});

test("reports: a city without live data gets an empty snapshot with a note, never SF's data", () => {
  const p = emptyReportsPayload("X reports are not on for Los Angeles yet.", Date.parse("2026-12-30T00:00:00Z"));
  assert.deepEqual(p.reports, []);
  assert.equal(p.mode, "snapshot");
  assert.equal(p.fetchedAt, "2026-12-30T00:00:00.000Z");
  assert.match(p.note!, /not on for Los Angeles/);
});

// ---- NWS multi-point merge ----

const feat = (id: string | undefined, event: string, areaDesc = "x") => ({ id: id ? `https://api.weather.gov/alerts/${id}` : undefined, properties: { id, event, areaDesc } });
const respond = (features: unknown[]) => new Response(JSON.stringify({ features }), { status: 200 });
const byPoint = (map: Record<string, unknown[] | "fail" | "throw" | "badjson">) =>
  (async (input: string | URL | Request) => {
    const point = new URL(String(input)).searchParams.get("point")!;
    const v = map[point];
    if (v === "fail") return new Response("no", { status: 503 });
    if (v === "throw") throw new Error("network");
    if (v === "badjson") return new Response("{}", { status: 200 });
    return respond(v as unknown[]);
  }) as typeof fetch;

test("fetchMergedAlerts: de-duplicates by alert id across points and keeps each area", async () => {
  const f = byPoint({
    a: [feat("1", "Flood Watch", "Los Angeles County"), feat("2", "High Surf Advisory", "Malibu Coast")],
    b: [feat("2", "High Surf Advisory", "Malibu Coast"), feat("3", "Coastal Flood Advisory", "Santa Monica Mountains")],
    c: [],
    d: [feat(undefined, "Special Weather Statement"), feat(undefined, "Special Weather Statement")],
  });
  const m = await fetchMergedAlerts(["a", "b", "c", "d"], f);
  assert.deepEqual(m.features.map((x: { properties?: Record<string, unknown> }) => x.properties?.event), [
    "Flood Watch", "High Surf Advisory", "Coastal Flood Advisory", "Special Weather Statement", "Special Weather Statement",
  ], "id-less alerts are kept, never merged by guess");
  assert.equal(m.failedPoints, 0);
  assert.equal(mergeAlertFeatures([[feat("9", "A")], [feat("9", "A")]]).length, 1);
});

test("fetchMergedAlerts: partial failure keeps what worked and reports it; total failure is visible", async () => {
  const m = await fetchMergedAlerts(["a", "b", "c", "d"], byPoint({ a: [feat("1", "Flood Watch")], b: "fail", c: "throw", d: "badjson" }));
  assert.equal(m.features.length, 1);
  assert.deepEqual([m.failedPoints, m.totalPoints], [3, 4]);
  const all = await fetchMergedAlerts(["a", "b"], byPoint({ a: "fail", b: "fail" }));
  assert.deepEqual([all.features.length, all.failedPoints, all.totalPoints], [0, 2, 2]);
});

const LA_PTS = ["34.0522,-118.2437", "34.0195,-118.4912", "33.7701,-118.1937", "34.1866,-118.4487"];
const laCity = { id: "la", name: "Los Angeles", query: "q", nwsPoint: LA_PTS[0], nwsPoints: LA_PTS, neighborhoods: [] };

test("storm level: merged across LA's four points; a failed point with no active event means watch, not quiet", async () => {
  const lvl = (map: Record<string, unknown[] | "fail">) => getLevel(laCity, { store: new MemoryStore(), fetchImpl: byPoint(map) } as never);
  const quiet = Object.fromEntries(LA_PTS.map((p) => [p, []]));
  assert.equal(await lvl(quiet), "quiet");
  assert.equal(await lvl({ ...quiet, [LA_PTS[2]]: [feat("5", "Flash Flood Warning")] }), "active", "an alert at only one point still counts");
  assert.equal(await lvl({ ...quiet, [LA_PTS[1]]: "fail" }), "watch", "one point down, nothing found: watch");
  assert.equal(await lvl({ ...quiet, [LA_PTS[1]]: "fail", [LA_PTS[3]]: [feat("6", "Flood Watch")] }), "watch");
  assert.equal(await lvl({ ...quiet, [LA_PTS[1]]: "fail", [LA_PTS[0]]: [feat("7", "Flood Warning")] }), "active", "never downgraded");
  assert.equal(await lvl(Object.fromEntries(LA_PTS.map((p) => [p, "fail"]))), "watch", "everything down: watch, never active");
  // SF keeps its single point.
  const sf = { id: "sf", name: "San Francisco", query: "q", nwsPoint: "37.7749,-122.4194", neighborhoods: [] };
  const seen: string[] = [];
  const spy = (async (u: string) => (seen.push(String(u)), respond([]))) as never;
  assert.equal(await getLevel(sf, { store: new MemoryStore(), fetchImpl: spy } as never), "quiet");
  assert.deepEqual(seen, ["https://api.weather.gov/alerts/active?point=37.7749,-122.4194"]);
});

test("conditions: an expired copy is served at once and refreshed behind the response", async () => {
  _resetConditions();
  const clock = { t: 1_000_000 };
  const { deps, bg } = conditionsDeps(clock, []);
  let n = 0;
  const d = { ...deps, getConditions: async () => payload(`v${++n}`) };
  await serveConditions("sf", d);
  bg.length = 0;
  clock.t += 6 * 60_000;
  assert.equal((await serveConditions("sf", d)).fetchedAt, "v1");
  for (const f of bg.splice(0)) await f();
  assert.equal((await serveConditions("sf", d)).fetchedAt, "v2");
});

test("conditions: an NWS blip keeps the last good alerts for 15 minutes, then reports the failure", async () => {
  _resetConditions();
  const clock = { t: 1_000_000 };
  const { deps, bg } = conditionsDeps(clock, []);
  let down = false;
  const d = { ...deps, getConditions: async () => (down ? { ...payload("bad"), failed: ["nws-alerts" as const] } : payload("good")) };
  await serveConditions("sf", d);
  down = true;
  clock.t += 6 * 60_000;
  await serveConditions("sf", d);
  for (const f of bg.splice(0)) await f();
  assert.equal((await serveConditions("sf", d)).fetchedAt, "good");
  clock.t += 10 * 60_000;
  assert.deepEqual((await serveConditions("sf", d)).failed, ["nws-alerts"]);
});

test("reports: a refresh check is skipped while nothing can be due", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const at = (min: number) => ({ ...emptyReportsPayload("", now - min * 60_000), mode: "live" as const });
  assert.equal(refreshMayBeDue({ payload: null, level: null, backoff: false }, now), true);
  assert.equal(refreshMayBeDue({ payload: at(2), level: "active", backoff: false }, now), false);
  assert.equal(refreshMayBeDue({ payload: at(10), level: "active", backoff: false }, now), true);
  assert.equal(refreshMayBeDue({ payload: at(60), level: "quiet", backoff: false }, now), false);
  assert.equal(refreshMayBeDue({ payload: null, level: "active", backoff: true }, now), false);
});
