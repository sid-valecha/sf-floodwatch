// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { fetchMergedAlerts } from "./alerts.ts";
// @ts-expect-error TS5097
import { nextHighFromTable } from "./tide-table.ts";
// @ts-expect-error TS5097
import { getServerCity, type ServerCity } from "../cities/server.ts";
import type {
  ConditionsPayload,
  ConditionsSource,
  HourlyPoint,
  NwsAlert,
  RainSummary,
  TideInfo,
} from "./types";

const UA = "flood-map/1.0"; // generic on purpose: never put personal contact details in outbound requests
const TIMEOUT_MS = 6000;

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/geo+json, application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${res.status} ${url.split("?")[0]}`);
  return (await res.json()) as T;
}

/** Warning > Watch > Advisory > Statement; flood events before wind/surf/other within a tier. */
export function alertRank(event: string): number {
  const tier = /warning/i.test(event) ? 0 : /watch/i.test(event) ? 1 : /advisory/i.test(event) ? 2 : /statement/i.test(event) ? 3 : 4;
  return tier * 2 + (/flood/i.test(event) ? 0 : 1);
}

/** Stable sort by alertRank. */
export function sortAlerts<T extends { event: string }>(alerts: T[]): T[] {
  return alerts
    .map((a, i) => ({ a, i }))
    .sort((x, y) => alertRank(x.a.event) - alertRank(y.a.event) || x.i - y.i)
    .map((x) => x.a);
}

async function fetchAlerts(city: ServerCity, fetchFn: typeof fetch = fetch) {
  const merged = await fetchMergedAlerts(city.nwsPoints, fetchFn, TIMEOUT_MS);
  // Every point failed: same as the old single-point failure.
  if (merged.failedPoints === merged.totalPoints) throw new Error(`NWS alerts failed at all ${merged.totalPoints} point(s)`);
  const alerts: NwsAlert[] = merged.features.map((f) => {
    const p = f.properties ?? {};
    const a: NwsAlert = {
      event: String(p.event ?? "Alert"),
      headline: (p.headline as string) ?? null,
      severity: (p.severity as string) ?? null,
      ends: ((p.ends ?? p.expires) as string) ?? null,
      url: city.forecastUrl,
    };
    const id = p.id ?? f.id;
    if (typeof id === "string") a.id = id;
    if (city.showAlertArea && typeof p.areaDesc === "string" && p.areaDesc) a.area = p.areaDesc;
    if (f.geometry) a.geometry = f.geometry;
    return a;
  });
  const features = merged.features
    .filter((f) => f.geometry)
    .map((f) => ({
      type: "Feature" as const,
      geometry: f.geometry as GeoJSON.Geometry,
      properties: { event: f.properties?.event, headline: f.properties?.headline, severity: f.properties?.severity },
    }));
  return {
    alerts: sortAlerts(alerts),
    alertsGeoJSON: { type: "FeatureCollection", features } as GeoJSON.FeatureCollection,
    partial: merged.failedPoints > 0,
  };
}

interface Period {
  startTime: string;
  endTime: string;
  shortForecast: string;
  probabilityOfPrecipitation?: { value: number | null };
}

async function fetchHourly(city: ServerCity): Promise<HourlyPoint[]> {
  const pt = await getJSON<{ properties: { forecastHourly: string } }>(`https://api.weather.gov/points/${city.forecastPoint ?? city.nwsPoints[0]}`);
  const fc = await getJSON<{ properties: { periods: Period[] } }>(pt.properties.forecastHourly);
  const now = Date.now();
  return fc.properties.periods
    .filter((p) => Date.parse(p.endTime) > now)
    .slice(0, 6)
    .map((p) => ({
      time: p.startTime,
      precipChance: p.probabilityOfPrecipitation?.value ?? null,
      shortForecast: p.shortForecast,
    }));
}

function hourLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "America/Los_Angeles" });
}

export function summarizeRain(hourly: HourlyPoint[]): RainSummary | null {
  if (!hourly.length) return null;
  let peak = hourly[0];
  for (const h of hourly) if ((h.precipChance ?? 0) > (peak.precipChance ?? 0)) peak = h;
  const peakChance = peak.precipChance ?? 0;
  const wet = hourly.filter((h) => (h.precipChance ?? 0) >= 30);
  const windowStart = wet[0]?.time ?? null;
  const windowEnd = wet.length ? wet[wet.length - 1].time : null;
  let text: string;
  if (!wet.length) text = `Rain risk low next 6h (peak ${peakChance}%)`;
  else if (windowStart === windowEnd) text = `Rain ${peakChance}% around ${hourLabel(windowStart!)}`;
  else text = `Rain peak ${peakChance}%, ${hourLabel(windowStart!)}–${hourLabel(windowEnd!)}`;
  return { peakChance, peakTime: peak.time, windowStart, windowEnd, text };
}

async function fetchWaterLevel(city: ServerCity) {
  const d = await getJSON<{ metadata?: { name: string }; data?: { t: string; v: string }[]; error?: { message: string } }>(
    `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_level&date=latest&datum=MLLW&units=english&time_zone=lst_ldt&station=${city.tide.station}&format=json&application=flood-map`,
  );
  const row = d.data?.[0];
  if (!row) throw new Error(d.error?.message ?? "no water level data");
  const level = row.v !== "" && row.v != null ? Number(row.v) : NaN;
  if (!Number.isFinite(level)) throw new Error("bad water level value");
  return { name: d.metadata?.name ?? city.tide.stationName, level, time: row.t };
}

async function fetchNextHigh(city: ServerCity) {
  // Predictions are fixed astronomy, so the stored NOAA table is as good as the live service and cannot go down.
  const stored = nextHighFromTable(city.tide.station, Date.now());
  if (stored) return stored;
  const d = await getJSON<{ predictions?: { t: string; v: string; type: string }[]; error?: { message: string } }>(
    `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&interval=hilo&begin_date=${new Date().toISOString().slice(0, 10).replace(/-/g, "")}&range=48&datum=MLLW&units=english&time_zone=gmt&station=${city.tide.station}&format=json&application=flood-map`,
  );
  if (!d.predictions) throw new Error(d.error?.message ?? "no predictions");
  const now = Date.now();
  for (const p of d.predictions) {
    const iso = p.t.replace(" ", "T") + ":00Z"; // gmt timestamps
    if (p.type === "H" && Date.parse(iso) > now) return { time: iso, heightFt: Number(p.v) };
  }
  return null;
}

// Caps the two-step NWS points -> hourly chain at one timeout overall (it runs in parallel with the other calls).
function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("deadline exceeded")), ms))]);
}

export async function getConditions(city: ServerCity = getServerCity("sf"), fetchFn: typeof fetch = fetch): Promise<ConditionsPayload> {
  const [a, h, w, n] = await Promise.allSettled([fetchAlerts(city, fetchFn), withDeadline(fetchHourly(city), TIMEOUT_MS), fetchWaterLevel(city), fetchNextHigh(city)]);
  const failed: ConditionsSource[] = [];
  if (a.status === "rejected") failed.push("nws-alerts");
  else if (a.value.partial) failed.push("nws-alerts-partial");
  if (h.status === "rejected") failed.push("nws-forecast");
  if (w.status === "rejected") failed.push("noaa-water-level");
  if (n.status === "rejected") failed.push("noaa-predictions");
  for (const r of [a, h, w, n]) {
    if (r.status === "rejected") console.warn("[conditions] upstream failed:", String(r.reason?.message ?? r.reason));
  }

  const hourly = h.status === "fulfilled" ? h.value : [];
  const tide: TideInfo = {
    stationId: city.tide.station,
    stationName: w.status === "fulfilled" ? w.value.name : city.tide.stationName,
    waterLevelFt: w.status === "fulfilled" ? w.value.level : null,
    waterLevelTime: w.status === "fulfilled" ? w.value.time : null,
    nextHigh: n.status === "fulfilled" ? n.value : null,
  };
  return {
    fetchedAt: new Date().toISOString(),
    alerts: a.status === "fulfilled" ? a.value.alerts : [],
    alertsGeoJSON: a.status === "fulfilled" ? a.value.alertsGeoJSON : { type: "FeatureCollection", features: [] },
    hourly,
    rain: summarizeRain(hourly),
    tide,
    failed,
  };
}
