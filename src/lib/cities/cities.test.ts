import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { CITY_IDS, getCity, parseCity } from "./index.ts";
// @ts-expect-error TS5097
import { getServerCity } from "./server.ts";
// @ts-expect-error TS5097
import { CITIES, paidCities } from "../reports/cities.ts";
// @ts-expect-error TS5097
import { cacheKey, centroidPoint, centroidsFor, geocodeCache, geocodeUrl, isGeocodeCached } from "../reports/place.ts";
// @ts-expect-error TS5097
import { scoreNeighborhood } from "../risk.ts";
import type { NeighborhoodStats } from "../risk";

const LA = getCity("la");
const SF = getCity("sf");
const read = (f: string) => readFileSync(new URL(`../../../data/la/${f}`, import.meta.url), "utf8");

test("parseCity: default bay, case-insensitive, anything else is unknown", () => {
  assert.equal(parseCity(null), "bay");
  assert.equal(parseCity("la"), null, "LA is switched off");
  assert.equal(parseCity("SF"), "sf");
  assert.equal(parseCity("sf"), "sf");
  assert.equal(parseCity("nyc"), null);
  assert.equal(parseCity(""), null);
  assert.ok(CITY_IDS.includes("sf") && CITY_IDS.includes("la"));
});

test("LA client config contains no San Francisco string, phone, link or alert service", () => {
  const dump = JSON.stringify(LA).replaceAll('"sfpuc":false', ""); // the flag name itself is fine; values are not
  for (const bad of [/San Francisco/i, /\bSF\b/, /sf\.gov/i, /sfpuc/i, /sfwater/i, /alertsf/i, /888-?777/, /415-701/, /\bBART\b/i, /Embarcadero/i, /Kansas/, /122\.4/, /37\.7/, /9414290/]) {
    assert.doesNotMatch(dump, bad, `LA config matches ${bad}`);
  }
  // Every link and phone in the help section came from data/la/resources.json.
  const resources = read("resources.json");
  const urls = new Set<string>();
  const h = LA.help;
  for (const l of [...h.alerts.actions, ...h.sandbags.links, ...h.extras.map((x) => x.link), ...h.maps]) urls.add(l.url);
  urls.add(h.report.page);
  for (const u of urls) assert.ok(resources.includes(u), `${u} is not in resources.json`);
  assert.ok(resources.includes(h.report.phoneNote), "direct 311 number");
  assert.ok(resources.includes("800-675-HELP (4357)"), "County dispatch number");
  assert.ok(h.extras.some((x) => x.text?.includes("800-675-HELP (4357)")));
});

test("LA server config contains no San Francisco point, station or dispatch", () => {
  const dump = JSON.stringify(getServerCity("la"));
  for (const bad of [/37\.7/, /-122\./, /GGCC/, /9414290/, /San Francisco/, /\/data\/neighborhoods\.geojson/]) assert.doesNotMatch(dump, bad);
  const la = getServerCity("la");
  assert.deepEqual(la.nwsPoints, ["34.0522,-118.2437", "34.0195,-118.4912", "33.7701,-118.1937", "34.1866,-118.4487", "zone:CAC037@-118.92,33.70,-118.06,34.34"]);
  assert.equal(la.tide.station, "9410660");
  assert.equal(la.tide.fallbackMinorFt, 7);
  assert.deepEqual(la.chp.dispatchCodes, ["LACC"]);
  assert.equal(la.chp.neighborhoodsFile, "public/data/la/neighborhoods.geojson");
  assert.equal(getServerCity("sf").tide.fallbackMinorFt, 7.04);
});

test("LA has no SFPUC, drains, transit or sandbag pins; SF keeps all of them", () => {
  assert.deepEqual([LA.layers.sfpuc, LA.layers.drains, LA.layers.transit, LA.layers.sandbagPins], [false, false, false, false]);
  assert.deepEqual([SF.layers.sfpuc, SF.layers.drains, SF.layers.transit, SF.layers.sandbagPins], [true, true, true, true]);
  assert.deepEqual(LA.sandbags.sites, []);
  assert.equal(LA.labels.hotspots, "Known flood spots");
  assert.ok(LA.hotspots.length >= 6 && LA.hotspots.every((h) => /^https:\/\//.test(h.source ?? "")), "every LA hotspot has a source link");
  assert.equal(SF.title, "SF Flood Watch");
  assert.equal(LA.title, "LA Flood Watch");
  assert.equal(SF.path, "/sf");
});

test("LA reports are not paid by default", () => {
  assert.deepEqual(paidCities({}).map((c: { id: string }) => c.id), ["bay"]);
  assert.deepEqual(paidCities({ PAID_CITIES: "sf" }).map((c: { id: string }) => c.id), ["sf"]);
  assert.deepEqual(paidCities({ PAID_CITIES: "la" }).map((c: { id: string }) => c.id), ["la"]);
  assert.equal(CITIES.la.nwsPoints!.length, 5);
  assert.ok(CITIES.la.neighborhoods.includes("Venice") || CITIES.la.neighborhoods.length > 100);
  assert.ok(!CITIES.la.neighborhoods.includes("Mission"));
  assert.ok(!/San Francisco|\bSoMa\b/.test(CITIES.la.query));
});

test("geocoding: LA query says Los Angeles with LA's viewbox; keys never collide with SF's", () => {
  const url = decodeURIComponent(geocodeUrl("Sepulveda Blvd & Venice Blvd", "la"));
  assert.match(url, /Sepulveda Blvd & Venice Blvd, Los Angeles, CA/);
  assert.match(url, /viewbox=-118\.95,34\.35,-118\.05,33\.70&bounded=1/);
  assert.doesNotMatch(url, /San Francisco|-122\./);
  const sfUrl = decodeURIComponent(geocodeUrl("Mission St & 16th St", "sf"));
  assert.match(sfUrl, /Mission St & 16th St, San Francisco, CA/);
  assert.match(sfUrl, /viewbox=-122\.52,37\.83,-122\.35,37\.70&bounded=1/);
  assert.equal(cacheKey("Mission St & 16th St"), "mission st & 16th st, san francisco, ca"); // SF's seeded keys still match
  assert.notEqual(cacheKey("Main St", "sf"), cacheKey("Main St", "la"));
  const seededSf = [...geocodeCache.keys()][0];
  assert.ok(seededSf.endsWith(", san francisco, ca"));
  assert.equal(isGeocodeCached(seededSf.replace(/, san francisco, ca$/, ""), "sf"), true);
  assert.equal(isGeocodeCached(seededSf.replace(/, san francisco, ca$/, ""), "la"), false);
});

test("placement: LA centroids are LA's and an unknown city places nothing", () => {
  const la = centroidPoint("Altadena", "post-1", "la")!;
  assert.ok(la[0] < -118 && la[0] > -119 && la[1] > 34 && la[1] < 34.5);
  assert.equal(centroidPoint("Altadena", "post-1", "sf"), null);
  assert.equal(centroidPoint("Mission", "post-1", "la"), null);
  assert.equal(centroidPoint("Mission", "post-1", "nowhere"), null);
  assert.ok(Object.keys(centroidsFor("sf")).includes("Mission"));
  assert.deepEqual(centroidsFor("nowhere"), {});
});

const stats = (o: Partial<NeighborhoodStats>): NeighborhoodStats => ({
  sfpucPct: 0, femaHighPct: 0, femaModPct: 0, centroid: [-118.4, 34], bbox: [-118.41, 33.99, -118.39, 34.01], coastal: false, ...o,
});
const NOW = Date.parse("2026-12-30T12:00:00-08:00");
const laOpts = { sfpuc: false, coastalOnlyCoastal: true, femaLabel: LA.risk.femaLabel, femaDetail: LA.risk.femaDetail };
const cond = (alerts: string[], tideFt: number | null) => ({
  rainPeakChance: 90, rainWindow: null, rainInchesNext6h: null, alerts: alerts.map((event) => ({ event })),
  nextHighTide: tideFt == null ? null : { time: new Date(NOW + 3600_000).toISOString(), ft: tideFt },
});

test("LA risk: no SFPUC factor at all (not a +0), FEMA labelled as flood zone", () => {
  const r = scoreNeighborhood("Altadena", stats({ femaHighPct: 12 }), cond([], null), [], NOW, [], laOpts);
  assert.ok(!r.factors.some((f: { label: string; detail: string }) => /SFPUC|Storm flood zone/.test(f.label + f.detail)));
  const fema = r.factors.find((f: { label: string }) => f.label === "FEMA flood zone")!;
  assert.equal(fema.points, 2);
  assert.match(fema.detail, /^12% in FEMA high-risk flood zone$/);
  // SF default is unchanged: both factors, SF wording.
  const sf = scoreNeighborhood("Mission", stats({ sfpucPct: 20, femaHighPct: 12 }), cond([], null), [], NOW);
  assert.deepEqual(sf.factors.slice(0, 2).map((f: { label: string }) => f.label), ["Storm flood zone", "Coastal flood zone"]);
});

test("LA risk: coastal flood alerts and tides count only for coastal neighborhoods", () => {
  const alerts = ["Coastal Flood Advisory"];
  const inland = scoreNeighborhood("Van Nuys", stats({ coastal: false }), cond(alerts, 7.5), [], NOW, [], laOpts);
  assert.ok(!inland.factors.some((f: { label: string }) => f.label === "NWS flood alert" || f.label === "Tide"));
  const coast = scoreNeighborhood("Venice", stats({ coastal: true }), cond(alerts, 7.5), [], NOW, [], laOpts);
  assert.ok(coast.factors.some((f: { label: string }) => f.label === "NWS flood alert"));
  assert.equal(coast.factors.find((f: { label: string }) => f.label === "Tide")!.points, 2);
  // A real Flood Watch still applies inland.
  const watch = scoreNeighborhood("Van Nuys", stats({ coastal: false }), cond(["Flood Watch", "Coastal Flood Advisory"], null), [], NOW, [], laOpts);
  assert.equal(watch.factors.find((f: { label: string }) => f.label === "NWS flood alert")!.detail, "NWS Flood Watch in effect");
  // SF default: a coastal alert counts everywhere (unchanged).
  const sfInland = scoreNeighborhood("Mission", stats({ coastal: false }), cond(alerts, null), [], NOW);
  assert.ok(sfInland.factors.some((f: { label: string }) => f.label === "NWS flood alert"));
});
