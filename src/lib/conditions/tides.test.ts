import test from "node:test";
import assert from "node:assert/strict";
import type { TideDay } from "./tides.ts";
import {
  addDays,
  applyNws,
  buildOutlook,
  fetchTideOutlook,
  highestUpcoming,
  levelFor,
  mergeNwsEntries,
  parseCoastalAlerts,
  parseNwsTideForecast,
  stndToMllw,
  tideBannerLine,
  // @ts-expect-error TS5097: extension import is required at runtime by node --test
} from "./tides.ts";

// Trimmed from the live api.weather.gov/alerts/active?point=37.7749,-122.4194 response on 2026-12-27
// (Coastal Flood Watch/Advisory text; the paragraphs not used by the parser are cut). The line breaks
// are the real ones.
const SENT = "2026-12-26T23:28:00-08:00"; // Saturday
const DETAILS = `* WHEN...For the Coastal Flood Advisory, until 6 PM PST Tuesday.
For the Coastal Flood Watch, from 6 PM PST Tuesday through 10 AM
PST Friday.

* ADDITIONAL DETAILS...At the San Francisco tidal gauge, high tide
is expected to be 1.2 ft above normal (7.0 ft MLLW) at 1:20 PM
Sunday, 1.0 ft above normal (6.8 ft MLLW) at 3:19 AM Monday, 1.2
ft above normal (7.0 ft MLLW) at 2:20 PM Monday, 1.2 ft above
normal (7.0 ft MLLW) at 4:04 AM Tuesday, 1.2 ft above normal
(7.0 ft MLLW) at 3:29 PM Tuesday, 2.2 ft above normal (8.0 ft
MLLW) at 4:49 AM Wednesday, 2.2 ft above normal (8.0 ft MLLW) at
5:35 AM Thursday, 2.2 ft above normal (8.0 ft MLLW) at 6:16 AM
Friday, and 1.7 ft above normal (7.5 ft MLLW) at 7:02 AM
Saturday. These predictions include up to 2.4 ft of surge that
will enhance the astronomical tide and flooding threat. High
tide varies up to 90 minutes earlier or later along the Pacific
Coast and through the San Francisco Bay, respectively.`;
const feature = (event: string, sent: string, onset: string, ends: string, description: string) => ({
  properties: { event, sent, effective: sent, onset, ends, expires: "2026-12-27T16:00:00-08:00", description },
});
const WATCH = feature("Coastal Flood Watch", SENT, "2026-12-29T18:00:00-08:00", "2027-01-01T10:00:00-08:00", DETAILS);
const ADVISORY = feature("Coastal Flood Advisory", SENT, "2026-12-26T23:28:00-08:00", "2026-12-29T18:00:00-08:00", DETAILS);
const SURF = feature("High Surf Advisory", SENT, SENT, "2026-12-27T16:00:00-08:00", DETAILS);

test("parseNwsTideForecast: real wrapped text, weekdays resolve in order and cross into the new year", () => {
  const r = parseNwsTideForecast(DETAILS, SENT);
  assert.deepEqual(
    r.map((e: { date: string; time: string; ft: number }) => `${e.date} ${e.time} ${e.ft}`),
    [
      "2026-12-27 13:20 7",
      "2026-12-28 03:19 6.8",
      "2026-12-28 14:20 7",
      "2026-12-29 04:04 7",
      "2026-12-29 15:29 7",
      "2026-12-30 04:49 8",
      "2026-12-31 05:35 8",
      "2027-01-01 06:16 8",
      "2027-01-02 07:02 7.5",
    ],
  );
});

test("parseNwsTideForecast: first entry on the same weekday as sent resolves to the sent date (Pacific, not UTC)", () => {
  // 9 PM Sunday Dec 27 PST is already Monday in UTC.
  const d = "At the San Francisco tidal gauge, high tide is expected to be 2.0 ft above normal (7.9 ft MLLW) at 11:05 PM Sunday, 2.2 ft above normal (8.0 ft MLLW) at 12:10 PM Monday.";
  const r = parseNwsTideForecast(d, "2026-12-27T21:00:00-08:00");
  assert.deepEqual(r, [
    { date: "2026-12-27", time: "23:05", ft: 7.9 },
    { date: "2026-12-28", time: "12:10", ft: 8 },
  ]);
});

test("parseNwsTideForecast: junk and ambiguous entries are dropped, never guessed", () => {
  assert.deepEqual(parseNwsTideForecast("", SENT), []);
  assert.deepEqual(parseNwsTideForecast("Flooding is possible. No tide numbers here.", SENT), []);
  assert.deepEqual(parseNwsTideForecast(DETAILS, "not a date"), []);
  // Not the San Francisco gauge
  assert.deepEqual(
    parseNwsTideForecast("At the Monterey tidal gauge, high tide is expected to be 1.2 ft above normal (7.0 ft MLLW) at 1:20 PM Sunday.", SENT),
    [],
  );
  // Impossible clock, missing weekday, same weekday but earlier time than the previous entry
  const d =
    "At the San Francisco tidal gauge, high tide is expected to be 1.2 ft above normal (7.0 ft MLLW) at 13:20 PM Sunday, 1.0 ft above normal (6.8 ft MLLW) at 3:19 AM, " +
    "1.2 ft above normal (7.0 ft MLLW) at 2:20 PM Monday, 1.2 ft above normal (7.0 ft MLLW) at 1:00 PM Monday, 1.0 ft above normal (abc ft MLLW) at 4:00 AM Tuesday.";
  assert.deepEqual(parseNwsTideForecast(d, SENT), [{ date: "2026-12-28", time: "14:20", ft: 7 }]);
});

test("levelFor uses the higher of prediction and NWS forecast", () => {
  assert.equal(levelFor(5.71, 7.04), "normal");
  assert.equal(levelFor(5.71, 7.04, 8.0), "above");
  assert.equal(levelFor(5.71, 7.04, 6.8), "near");
  assert.equal(levelFor(7.5, 7.04, 6.0), "above");
});

const PRED = [
  { t: "2026-12-29 04:10", v: "5.5", type: "H" },
  { t: "2026-12-30 05:20", v: "5.71", type: "H" },
  { t: "2026-12-30 17:00", v: "4.0", type: "H" },
  { t: "2026-12-31 06:00", v: "5.9", type: "H" },
  { t: "2027-01-03 06:00", v: "5.9", type: "H" },
];

test("applyNws: Wed Dec 30 is above the flood level because of the NWS forecast, with the prediction kept separate", () => {
  const days = applyNws(buildOutlook(PRED, 7.04), parseCoastalAlerts([WATCH, ADVISORY, SURF]), 7.04);
  const wed = days.find((d: { date: string }) => d.date === "2026-12-30")!;
  assert.equal(wed.peakFt, 5.71);
  assert.equal(wed.nwsFt, 8);
  assert.equal(wed.level, "above");
  assert.equal(wed.highs[0].nwsFt, 8); // 4:49 NWS vs 5:20 NOAA: same tide
  assert.equal(wed.highs[1].nwsFt, undefined);
  assert.equal(wed.alert, "Coastal Flood Watch");
  const jan3 = days.find((d: { date: string }) => d.date === "2027-01-03")!;
  assert.equal(jan3.alert, undefined);
  assert.equal(jan3.level, "normal");
});

test("alert without parseable numbers: covered days are flagged, never plain normal", () => {
  const noNums = feature("Coastal Flood Advisory", SENT, "2026-12-29T00:00:00-08:00", "2026-12-31T06:00:00-08:00", "* WHAT...Minor coastal flooding.");
  const alerts = parseCoastalAlerts([noNums]);
  assert.equal(alerts.length, 1);
  assert.deepEqual(alerts[0].entries, []);
  const outlook = { days: applyNws(buildOutlook(PRED, 7.04), alerts, 7.04), minorFloodFt: 7.04, failed: false, surge: "ok" as const, coastalAlerts: alerts };
  const flagged = outlook.days.filter((d: { alert?: string }) => d.alert).map((d: { date: string }) => d.date);
  assert.deepEqual(flagged, ["2026-12-29", "2026-12-30", "2026-12-31"]);
  for (const d of outlook.days) if (d.alert) assert.equal(d.nwsFt, undefined);
  assert.match(tideBannerLine(outlook, "2026-12-27", "10:00")!, /coastal flood alert.*surge is not in the tide predictions/i);
  assert.equal(tideBannerLine({ ...outlook, days: outlook.days.map((d: TideDay) => ({ ...d, alert: undefined })) }, "2026-12-27", "10:00"), null);
});

test("newest sent wins when alerts disagree on a day; other alert types are ignored", () => {
  const older = feature("Coastal Flood Advisory", "2026-12-26T10:00:00-08:00", SENT, "2026-12-29T18:00:00-08:00",
    "At the San Francisco tidal gauge, high tide is expected to be 1.0 ft above normal (6.8 ft MLLW) at 1:20 PM Sunday, 1.2 ft above normal (7.0 ft MLLW) at 3:00 AM Monday.");
  const newer = feature("Coastal Flood Watch", "2026-12-26T23:28:00-08:00", SENT, "2026-12-29T18:00:00-08:00",
    "At the San Francisco tidal gauge, high tide is expected to be 2.2 ft above normal (8.0 ft MLLW) at 1:25 PM Sunday.");
  const m = mergeNwsEntries(parseCoastalAlerts([newer, older, SURF]));
  assert.deepEqual(m.get("2026-12-27"), [{ time: "13:25", ft: 8 }]);
  assert.deepEqual(m.get("2026-12-28"), [{ time: "03:00", ft: 7 }]); // only the older one covers Monday
  assert.equal(parseCoastalAlerts([SURF]).length, 0);
});

test("highestUpcoming names the source; banner line comes from the outlook", () => {
  const out = { days: applyNws(buildOutlook(PRED, 7.04), parseCoastalAlerts([WATCH]), 7.04), minorFloodFt: 7.04, failed: false, surge: "ok" as const, coastalAlerts: [] };
  const h = highestUpcoming(out.days, "2026-12-27", "10:00")!;
  assert.deepEqual(h, { date: "2026-12-30", time: "04:49", ft: 8, source: "nws" });
  assert.equal(highestUpcoming(out.days, "2027-02-01", "00:00"), null);
  assert.match(tideBannerLine(out, "2026-12-27", "10:00")!, /^High tide 8\.0 ft, Wed Dec 30 4:49am \(NWS forecast incl\. surge\): at\/above the 7\.04 ft flood level$/);
  // No concern: quiet outlook hides the line
  const quiet = { days: buildOutlook(PRED, 7.04), minorFloodFt: 7.04, failed: false, surge: "ok" as const, coastalAlerts: [] };
  assert.equal(tideBannerLine(quiet, "2026-12-27", "10:00"), null);
  assert.equal(tideBannerLine({ ...quiet, failed: true }, "2026-12-27", "10:00"), null);
});

function fakeFetch(opts: { alerts?: unknown; alertsFail?: boolean }) {
  const urls: string[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    assert.equal((init?.headers as Record<string, string>)["User-Agent"], "flood-map/1.0");
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.includes("api.weather.gov")) return opts.alertsFail ? new Response("x", { status: 503 }) : ok(opts.alerts);
    if (url.includes("floodlevels")) return ok({ nws_minor: 13.02 });
    if (url.includes("datums")) return ok({ datums: [{ name: "MLLW", value: 5.98 }] });
    return ok({ predictions: PRED });
  }) as typeof fetch;
  return { f, urls };
}

test("fetchTideOutlook: merges NWS surge; alerts failure is reported as surge unavailable", async () => {
  const ok = fakeFetch({ alerts: { features: [WATCH, ADVISORY, SURF] } });
  const a = await fetchTideOutlook("20261227", ok.f);
  assert.equal(a.surge, "ok");
  assert.equal(a.failed, false);
  assert.equal(a.days.find((d: { date: string }) => d.date === "2026-12-30")!.level, "above");
  assert.deepEqual(a.coastalAlerts.map((x: { event: string }) => x.event), ["Coastal Flood Watch", "Coastal Flood Advisory"]);
  assert.ok(ok.urls.includes("https://api.weather.gov/alerts/active?point=37.7749,-122.4194"));

  const bad = await fetchTideOutlook("20261227", fakeFetch({ alertsFail: true }).f);
  assert.equal(bad.surge, "unavailable");
  assert.equal(bad.failed, false);
  assert.equal(bad.days.find((d: { date: string }) => d.date === "2026-12-30")!.level, "normal");
});


test("stndToMllw converts NWS minor (STND) to MLLW", () => {
  assert.equal(stndToMllw(13.02, 5.98), 7.04);
});

test("levelFor thresholds", () => {
  assert.equal(levelFor(7.04, 7.04), "above");
  assert.equal(levelFor(7.5, 7.04), "above");
  assert.equal(levelFor(6.6, 7.04), "near");
  assert.equal(levelFor(6.4, 7.04), "normal");
});

test("buildOutlook groups highs per day, ignores lows, picks peak and level", () => {
  const p = [
    { t: "2026-11-25 04:10", v: "0.5", type: "L" },
    { t: "2026-11-25 10:49", v: "7.029", type: "H" },
    { t: "2026-11-25 23:30", v: "5.2", type: "H" },
    { t: "2026-11-24 09:00", v: "6.7", type: "H" },
    { t: "2026-11-26 09:00", v: "bad", type: "H" },
    { t: "2026-11-27 09:00", v: "4.0", type: "H" },
  ];
  const d = buildOutlook(p, 7.04);
  assert.deepEqual(d.map((x: { date: string }) => x.date), ["2026-11-24", "2026-11-25", "2026-11-27"]);
  assert.equal(d[1].peakFt, 7.029);
  assert.equal(d[1].level, "near");
  assert.deepEqual(d[1].highs.map((h: { time: string }) => h.time), ["10:49", "23:30"]);
  assert.equal(d[0].level, "near");
  assert.equal(d[2].level, "normal");
  assert.equal(buildOutlook(p, 7.0)[1].level, "above");
});

test("addDays crosses month boundary", () => {
  assert.equal(addDays("20261125", 9), "20261204");
});
