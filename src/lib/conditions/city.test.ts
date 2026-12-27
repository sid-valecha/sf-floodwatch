import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getServerCity } from "../cities/server.ts";
// @ts-expect-error TS5097
import { applyNws, buildOutlook, fetchTideOutlook, parseCoastalAlerts, parseNwsTideForecast } from "./tides.ts";
// @ts-expect-error TS5097
import { parseChpFlooding } from "./chp.ts";
// @ts-expect-error TS5097
import { getConditions } from "./fetch.ts";

const LA = getServerCity("la");
const SF = getServerCity("sf");
const SENT = "2026-12-29T09:00:00-08:00"; // Tuesday

const LA_TEXT = "* ADDITIONAL DETAILS...At the Los Angeles tidal gauge, high tide is expected to be 1.1 ft above normal (7.4 ft MLLW) at 6:10 AM Wednesday, and 1.0 ft above normal (7.2 ft MLLW) at 7:02 AM Thursday.";

test("NWS tide parser looks for the city's own gauge name", () => {
  assert.deepEqual(parseNwsTideForecast(LA_TEXT, SENT, "Los Angeles"), [
    { date: "2026-12-30", time: "06:10", ft: 7.4 },
    { date: "2026-12-31", time: "07:02", ft: 7.2 },
  ]);
  // SF's parser on LA text, and LA's on SF text, find nothing: no cross-city numbers.
  assert.deepEqual(parseNwsTideForecast(LA_TEXT, SENT), []);
  const sfText = "At the San Francisco tidal gauge, high tide is expected to be 1.2 ft above normal (7.0 ft MLLW) at 1:20 PM Wednesday.";
  assert.deepEqual(parseNwsTideForecast(sfText, SENT, "Los Angeles"), []);
  assert.equal(parseNwsTideForecast(sfText, SENT).length, 1);
});

test("LA alert text without parseable gauge numbers takes the 'alert without numbers' path", () => {
  const f = { properties: { event: "Coastal Flood Advisory", sent: SENT, effective: SENT, onset: SENT, ends: "2026-12-31T10:00:00-08:00", description: "Minor coastal flooding is possible near high tide along the coast." } };
  const alerts = parseCoastalAlerts([f], "Los Angeles");
  assert.equal(alerts.length, 1);
  assert.deepEqual(alerts[0].entries, []);
  const pred = [{ t: "2026-12-30 06:10", v: "5.9", type: "H" }];
  const days = applyNws(buildOutlook(pred, 7), alerts, 7);
  assert.equal(days[0].alert, "Coastal Flood Advisory");
  assert.equal(days[0].nwsFt, undefined);
});

test("fetchTideOutlook for LA: station 9410660, all four NWS points, NOAA minor level, 7.00 fallback", async () => {
  const urls: string[] = [];
  const mk = (fail: boolean) =>
    (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
      if (url.includes("api.weather.gov")) return ok({ features: [{ properties: { id: "a", event: "Coastal Flood Advisory", sent: SENT, onset: SENT, ends: "2026-12-31T10:00:00-08:00", description: LA_TEXT } }] });
      if (fail && (url.includes("floodlevels") || url.includes("datums"))) return new Response("x", { status: 500 });
      if (url.includes("floodlevels")) return ok({ nws_minor: 10.83 });
      if (url.includes("datums")) return ok({ datums: [{ name: "MLLW", value: 3.83 }] });
      return ok({ predictions: [{ t: "2026-12-30 06:10", v: "5.9", type: "H" }, { t: "2026-12-31 07:02", v: "5.8", type: "H" }] });
    }) as typeof fetch;
  const a = await fetchTideOutlook("20261229", mk(false), LA);
  assert.equal(a.minorFloodFt, 7);
  assert.equal(a.surge, "ok");
  assert.equal(a.coastalAlerts.length, 1, "the same alert seen at four points is one alert");
  assert.equal(a.days[0].nwsFt, 7.4);
  assert.equal(urls.filter((u) => u.includes("api.weather.gov/alerts/active?point=")).length, 4);
  for (const p of LA.nwsPoints.slice(0, 4)) assert.ok(urls.includes(`https://api.weather.gov/alerts/active?point=${p}`));
  assert.ok(urls.some((u) => u.includes("stations/9410660/floodlevels.json")));
  assert.ok(urls.some((u) => u.includes("station=9410660")));
  assert.ok(!urls.some((u) => u.includes("9414290") || u.includes("37.7749")), "no SF station or point in LA requests");
  const b = await fetchTideOutlook("20261229", mk(true), LA);
  assert.equal(b.minorFloodFt, 7, "fallback 7.00 ft when NOAA lookups fail");
});

const log = (id: string, latlon: string, type = "FLOOD-Roadway Flooding") =>
  `<Log ID = "${id}"><LogTime>"Dec 30 2026  4:08PM"</LogTime><LogType>"${type}"</LogType><Location>"loc ${id}"</Location><Area>"Central LA"</Area><LATLON>"${latlon}"</LATLON><LogDetails><details/></LogDetails></Log>`;
const XML = `<State><Center ID="LACC"><Dispatch ID = "LACC">
${log("in-hollywood", "34100000:118330000")}
${log("in-ocean", "33900000:118900000")}
${log("outside-antelope", "34650000:118150000")}
${log("traffic-only", "34100000:118330000", "1125-Traffic Hazard")}
</Dispatch><Dispatch ID = "GGCC">${log("sf-one", "37748000:122406000")}</Dispatch></Center></State>`;
// Stand-in neighborhood lookup: only Hollywood's box is a neighborhood.
const locate = (lng: number, lat: number) => (lng > -118.4 && lng < -118.3 && lat > 34 && lat < 34.2 ? "Hollywood" : null);

test("CHP for LA: LACC only, inside the LA box, polygon-matched; SF's GGCC and SF points are ignored", () => {
  const r = parseChpFlooding(XML, locate, LA.chp);
  assert.deepEqual(r.map((i: { id: string }) => i.id), ["in-hollywood"], "incidents outside every neighborhood polygon are dropped");
  assert.equal(r[0].neighborhood, "Hollywood");
  // SF still takes GGCC inside its box, with or without a neighborhood.
  assert.deepEqual(parseChpFlooding(XML).map((i: { id: string }) => i.id), ["sf-one"]);
  assert.deepEqual(parseChpFlooding(XML, () => null, SF.chp).map((i: { id: string }) => i.id), ["sf-one"]);
});

const feat = (id: string, event: string, areaDesc: string, geometry: unknown = null) => ({ id, geometry, properties: { id, event, headline: `${event} issued`, severity: "Minor", ends: null, areaDesc } });

test("getConditions for LA merges alerts from all points with their areas; SF alerts carry no area", async () => {
  const hits: string[] = [];
  const mk = (failPoint?: string) =>
    (async (input: string | URL | Request) => {
      const url = String(input);
      hits.push(url);
      if (url.includes("alerts/active")) {
        const point = new URL(url).searchParams.get("point")!;
        if (point === failPoint) return new Response("x", { status: 503 });
        return new Response(JSON.stringify({ features: [feat("shared", "Flood Watch", "Los Angeles County"), feat(`own-${point}`, "High Surf Advisory", `Coast near ${point}`)] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 500 }); // forecast, water level, predictions: not under test
    }) as typeof fetch;
  const la = await getConditions(LA, mk());
  assert.equal(la.alerts.length, 5, "one shared alert plus one per point");
  assert.ok(la.alerts.every((a: { area?: string }) => !!a.area));
  assert.equal(la.alerts[0].event, "Flood Watch");
  assert.equal(la.alerts[0].url, "https://www.weather.gov/lox/");
  assert.ok(!la.failed.includes("nws-alerts") && !la.failed.includes("nws-alerts-partial"));
  const part = await getConditions(LA, mk(LA.nwsPoints[2]));
  assert.equal(part.alerts.length, 4);
  assert.ok(part.failed.includes("nws-alerts-partial"));
  assert.ok(!part.failed.includes("nws-alerts"));
  const sf = await getConditions(SF, mk());
  assert.equal(sf.alerts.length, 2);
  assert.ok(sf.alerts.every((a: { area?: string; url: string }) => a.area === undefined && a.url.includes("37.7749")));
  assert.equal(sf.tide.stationId, "9414290");
  assert.equal(la.tide.stationId, "9410660");
  assert.ok(!hits.filter((u) => u.includes("alerts/active")).slice(0, 4).some((u) => u.includes("37.7749")));
});
