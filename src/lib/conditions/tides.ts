// Tide outlook: NOAA hi/lo predictions (SF 9414290, MLLW, astronomical only) plus NWS coastal flood
// forecasts (which include surge), against the NWS minor coastal flood level.
// Pure helpers are unit-tested; fetchTideOutlook never throws.
// SF is the default city; other cities pass their ServerCity.
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { fetchMergedAlerts } from "./alerts.ts";
// @ts-expect-error TS5097
import { tablePredictions } from "./tide-table.ts";
// @ts-expect-error TS5097
import { getServerCity, type ServerCity } from "../cities/server.ts";

export const TIDE_STATION = "9414290";
export const TIDE_STATION_URL = `https://tidesandcurrents.noaa.gov/stationhome.html?id=${TIDE_STATION}`;
/** Fallback if the NOAA flood level / datum lookups fail: 13.02 - 5.98 ft (STND -> MLLW). */
export const FALLBACK_MINOR_FLOOD_FT = 7.04;
export const OUTLOOK_DAYS = 10;
const NEAR_MARGIN_FT = 0.5;
const TIMEOUT_MS = 6000;
const API = "https://api.tidesandcurrents.noaa.gov";
const UA = "flood-map/1.0";
const PT = "America/Los_Angeles";
/** An NWS high tide forecast within this many minutes of a NOAA high is treated as the same tide. */
const MATCH_MIN = 120;

export type TideLevel = "normal" | "near" | "above";
export interface TideHigh {
  time: string; // "HH:MM" 24h, SF local
  ft: number; // NOAA astronomical prediction
  /** NWS forecast (incl. surge) for the same tide, when one is within 2h. */
  nwsFt?: number;
}
export interface NwsTideEntry {
  date: string; // YYYY-MM-DD, SF local
  time: string; // "HH:MM" 24h
  ft: number; // MLLW, includes surge
}
export interface TideDay {
  date: string; // YYYY-MM-DD, SF local
  highs: TideHigh[];
  /** Highest NOAA prediction (astronomical only). */
  peakFt: number;
  /** Highest NWS forecast that day (incl. surge); absent when NWS gave no number for the day. */
  nwsFt?: number;
  /** Every NWS forecast high that day. */
  nwsHighs?: { time: string; ft: number }[];
  /** NWS coastal flood alert covering this day (event name), whether or not it gave numbers. */
  alert?: string;
  /** Uses the higher of prediction and NWS forecast. */
  level: TideLevel;
}
export interface CoastalAlert {
  event: string;
  sent: string;
  /** PT dates (YYYY-MM-DD) the alert covers, inclusive; null if unknown. */
  start: string | null;
  end: string | null;
  entries: NwsTideEntry[];
}
export interface TideOutlook {
  days: TideDay[];
  minorFloodFt: number;
  failed: boolean;
  /** "unavailable": the NWS alerts lookup failed, so surge information is missing. */
  surge: "ok" | "unavailable";
  /** Active NWS coastal flood alerts for the city (numbers or not). */
  coastalAlerts: { event: string; sent: string; start: string | null; end: string | null }[];
}
export interface RawPrediction {
  t: string; // "YYYY-MM-DD HH:MM"
  v: string;
  type: string; // "H" | "L"
}

/** NWS thresholds are in station datum (STND); predictions are MLLW. */
export function stndToMllw(stndFt: number, mllwStndFt: number): number {
  return Math.round((stndFt - mllwStndFt) * 100) / 100;
}

export function levelFor(peakFt: number, minorFloodFt: number, nwsFt?: number): TideLevel {
  if (nwsFt != null && Number.isFinite(nwsFt)) peakFt = Math.max(peakFt, nwsFt);
  if (peakFt >= minorFloodFt) return "above";
  if (peakFt >= minorFloodFt - NEAR_MARGIN_FT) return "near";
  return "normal";
}

/** Group high-tide predictions by SF local day. Days with no highs are omitted. */
export function buildOutlook(predictions: RawPrediction[], minorFloodFt: number): TideDay[] {
  const byDay = new Map<string, TideHigh[]>();
  for (const p of predictions) {
    if (p.type !== "H") continue;
    const ft = Number(p.v);
    const [date, time] = p.t.split(" ");
    if (!date || !time || !Number.isFinite(ft)) continue;
    const list = byDay.get(date) ?? [];
    list.push({ time, ft });
    byDay.set(date, list);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, highs]) => {
      highs.sort((a, b) => (a.time < b.time ? -1 : 1));
      const peakFt = Math.max(...highs.map((h) => h.ft));
      return { date, highs, peakFt, level: levelFor(peakFt, minorFloodFt) };
    });
}

/** YYYYMMDD + n days -> YYYYMMDD (pure UTC calendar math). */
export function addDays(ymd: string, n: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + n));
  return d.toISOString().slice(0, 10).replaceAll("-", "");
}

type FetchFn = typeof fetch;

async function getJson(url: string, fetchFn: FetchFn = fetch): Promise<unknown> {
  const r = await fetchFn(url, {
    headers: { "User-Agent": UA, Accept: "application/geo+json, application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function fetchMinorFloodFt(fetchFn: FetchFn, station: string, fallbackFt: number): Promise<number> {
  try {
    const base = `${API}/mdapi/prod/webapi/stations/${station}`;
    const [fl, dt] = (await Promise.all([
      getJson(`${base}/floodlevels.json?units=english`, fetchFn),
      getJson(`${base}/datums.json?units=english`, fetchFn),
    ])) as [{ nws_minor?: number }, { datums?: { name: string; value: number }[] }];
    const mllw = dt.datums?.find((d) => d.name === "MLLW")?.value;
    if (typeof fl.nws_minor !== "number" || typeof mllw !== "number") return fallbackFt;
    return stndToMllw(fl.nws_minor, mllw);
  } catch {
    return fallbackFt;
  }
}


// ---- NWS coastal flood forecast (includes surge) ----

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Highest tier first. */
export const COASTAL_EVENTS = ["Coastal Flood Warning", "Coastal Flood Watch", "Coastal Flood Advisory", "Coastal Flood Statement"];

/** YYYY-MM-DD in Pacific time for an ISO timestamp, or null if it does not parse. */
export function ptDate(iso: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toLocaleDateString("en-CA", { timeZone: PT });
}

/** YYYY-MM-DD + n days (pure UTC calendar math). */
function addIsoDays(ymd: string, n: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}
const dowOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();

const ENTRY_RE =
  /(\d+(?:\.\d+)?)\s*ft\s+above\s+normal\s*\(\s*(-?\d+(?:\.\d+)?)\s*ft\s+MLLW\s*\)\s*at\s+(\d{1,2}):(\d{2})\s*([AP])\.?M\.?\s+(?:(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)|on\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?)/gi;
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * Parse the "At the San Francisco tidal gauge, high tide is expected to be X ft above normal (Y ft MLLW)
 * at H:MM AM Weekday, ..." list from an NWS coastal flood description. Weekdays resolve to dates on or
 * after the alert's `sent` date (Pacific time): the first entry is the first matching weekday on/after
 * sent, and each later entry the first matching weekday on/after the previous entry. Anything that does
 * not parse cleanly, or whose order is ambiguous, is dropped; nothing is guessed.
 */
export function parseNwsTideForecast(description: string, sentIso: string, gaugeName = "San Francisco"): NwsTideEntry[] {
  const sentDate = ptDate(sentIso);
  if (!sentDate || typeof description !== "string") return [];
  const text = description.replace(/\s+/g, " ");
  const gauge = new RegExp(`${gaugeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^.]{0,40}?gauge`, "i").exec(text);
  if (!gauge) return [];
  let section = text.slice(gauge.index + gauge[0].length);
  const other = /\bAt the [^.]*?gauge/i.exec(section);
  if (other) section = section.slice(0, other.index);

  const out: NwsTideEntry[] = [];
  let prevDate = sentDate;
  let prevTime: string | null = null;
  for (const m of section.matchAll(ENTRY_RE)) {
    const surgeFt = Number(m[2]);
    const hour12 = Number(m[3]);
    const minute = Number(m[4]);
    if (!Number.isFinite(surgeFt) || surgeFt < -5 || surgeFt > 30) continue;
    if (hour12 < 1 || hour12 > 12 || minute > 59) continue;
    const time = `${String((hour12 % 12) + (m[5].toUpperCase() === "P" ? 12 : 0)).padStart(2, "0")}:${m[4]}`;
    let date: string;
    if (m[6]) {
      const wd = WEEKDAYS.indexOf(m[6].toLowerCase());
      date = addIsoDays(prevDate, (wd - dowOf(prevDate) + 7) % 7);
    } else {
      // "at 5:35 AM on December 31st" (wording first seen 2026-12-30). A date before `sent` is next year's (Dec -> Jan);
      // anything more than 10 days out is not a forecast we trust.
      const md = `${String(MONTH_NAMES.indexOf(m[7].toLowerCase()) + 1).padStart(2, "0")}-${m[8].padStart(2, "0")}`;
      const year = Number(sentDate.slice(0, 4));
      date = `${year}-${md}` < sentDate ? `${year + 1}-${md}` : `${year}-${md}`;
      if (date > addIsoDays(sentDate, 10) || date < prevDate) continue;
    }
    // Same weekday as the previous entry but not later in the day: could be a week on. Do not guess.
    if (prevTime !== null && date === prevDate && time <= prevTime) continue;
    out.push({ date, time, ft: surgeFt });
    prevDate = date;
    prevTime = time;
  }
  return out;
}

type AlertFeature = { properties?: Record<string, unknown> };

/** Active alerts payload -> Coastal Flood Warning/Watch/Advisory/Statement alerts, with any parsed numbers. */
export function parseCoastalAlerts(features: AlertFeature[], gaugeName = "San Francisco"): CoastalAlert[] {
  const out: CoastalAlert[] = [];
  for (const f of features) {
    const p = f?.properties;
    if (!p || typeof p.event !== "string" || !COASTAL_EVENTS.includes(p.event)) continue;
    const sent = String(p.sent ?? p.effective ?? "");
    if (!Number.isFinite(Date.parse(sent))) continue;
    const start = ptDate(String(p.onset ?? p.effective ?? sent));
    const endIso = p.ends ?? p.expires;
    out.push({
      event: p.event,
      sent,
      start,
      end: typeof endIso === "string" ? ptDate(endIso) : null,
      entries: parseNwsTideForecast(String(p.description ?? ""), sent, gaugeName),
    });
  }
  return out;
}

/** Per date, the entries of the newest-sent alert that has numbers for that date win (ties: higher ft). */
export function mergeNwsEntries(alerts: CoastalAlert[]): Map<string, { time: string; ft: number }[]> {
  const winner = new Map<string, { sent: number; entries: { time: string; ft: number }[] }>();
  for (const a of alerts) {
    const sent = Date.parse(a.sent);
    const byDate = new Map<string, { time: string; ft: number }[]>();
    for (const e of a.entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), { time: e.time, ft: e.ft }]);
    for (const [date, entries] of byDate) {
      const cur = winner.get(date);
      const maxFt = (l: { ft: number }[]) => Math.max(...l.map((x) => x.ft));
      if (!cur || sent > cur.sent || (sent === cur.sent && maxFt(entries) > maxFt(cur.entries))) {
        winner.set(date, { sent, entries: entries.sort((x, y) => (x.time < y.time ? -1 : 1)) });
      }
    }
  }
  return new Map([...winner].map(([d, w]) => [d, w.entries]));
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Overlay NWS forecasts (surge) and alert coverage on the NOAA prediction days. */
export function applyNws(days: TideDay[], alerts: CoastalAlert[], minorFloodFt: number): TideDay[] {
  const merged = mergeNwsEntries(alerts);
  return days.map((d) => {
    const nws = merged.get(d.date);
    const covering = COASTAL_EVENTS.find((ev) =>
      alerts.some((a) => a.event === ev && a.start != null && a.end != null && a.start <= d.date && d.date <= a.end),
    );
    const day: TideDay = { ...d };
    if (covering) day.alert = covering;
    if (nws && nws.length) {
      day.nwsHighs = nws;
      day.nwsFt = Math.max(...nws.map((e) => e.ft));
      day.highs = d.highs.map((h) => {
        let best: { ft: number; diff: number } | null = null;
        for (const e of nws) {
          const diff = Math.abs(minutes(e.time) - minutes(h.time));
          if (diff <= MATCH_MIN && (!best || diff < best.diff)) best = { ft: e.ft, diff };
        }
        return best ? { ...h, nwsFt: best.ft } : h;
      });
    }
    day.level = levelFor(d.peakFt, minorFloodFt, day.nwsFt);
    return day;
  });
}

// ---- Headline / banner helpers (pure; callers pass "now" in Pacific time) ----

export type TideSource = "nws" | "prediction";
export interface UpcomingHigh {
  date: string;
  time: string;
  ft: number;
  source: TideSource;
}
export const SOURCE_LABEL: Record<TideSource, string> = {
  nws: "NWS forecast incl. surge",
  prediction: "Tide prediction only",
};

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${MON[m - 1]} ${d}`;
}
export function timeLabel(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

/** Both sources' highs at or after now (nowYmd "YYYY-MM-DD", nowHm "HH:MM", both Pacific), chronological. */
export function upcomingHighs(days: TideDay[], nowYmd: string, nowHm: string): UpcomingHigh[] {
  const out: UpcomingHigh[] = [];
  for (const d of days) {
    if (d.date < nowYmd) continue;
    const ok = (t: string) => d.date > nowYmd || t >= nowHm;
    for (const h of d.highs) if (ok(h.time)) out.push({ date: d.date, time: h.time, ft: h.ft, source: "prediction" });
    for (const h of d.nwsHighs ?? []) if (ok(h.time)) out.push({ date: d.date, time: h.time, ft: h.ft, source: "nws" });
  }
  return out.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0));
}

/** Highest upcoming high tide across both sources (on a tie the earliest wins; NWS beats a prediction of the same height). */
export function highestUpcoming(days: TideDay[], nowYmd: string, nowHm: string): UpcomingHigh | null {
  let best: UpcomingHigh | null = null;
  for (const h of upcomingHighs(days, nowYmd, nowHm)) {
    if (!best || h.ft > best.ft || (h.ft === best.ft && h.source === "nws" && best.source !== "nws")) best = h;
  }
  return best;
}

/** Banner line from the tide outlook, or null when nothing upcoming is near/above the flood level. */
export function tideBannerLine(outlook: TideOutlook, nowYmd: string, nowHm: string): string | null {
  if (outlook.failed || outlook.days.length === 0) return null;
  // Lead with the peak when it reaches the flood level; otherwise the next one that comes near it.
  const peak = highestUpcoming(outlook.days, nowYmd, nowHm);
  const next =
    peak && peak.ft >= outlook.minorFloodFt
      ? peak
      : upcomingHighs(outlook.days, nowYmd, nowHm).find((h) => levelFor(h.ft, outlook.minorFloodFt) !== "normal");
  if (next) {
    const lvl = levelFor(next.ft, outlook.minorFloodFt) === "above" ? "at/above" : "near";
    return `High tide ${next.ft.toFixed(1)} ft, ${dayLabel(next.date)} ${timeLabel(next.time)} (${SOURCE_LABEL[next.source]}): ${lvl} the ${outlook.minorFloodFt.toFixed(2)} ft flood level`;
  }
  const alertDay = outlook.days.find((d) => d.date >= nowYmd && d.alert && d.nwsFt == null);
  if (alertDay) return `NWS coastal flood alert (${alertDay.alert}): surge is not in the tide predictions`;
  return null;
}

/** `today` is YYYYMMDD in Pacific time. Never throws. */
export async function fetchTideOutlook(
  today: string,
  fetchFn: FetchFn = fetch,
  city: ServerCity = getServerCity("sf"),
): Promise<TideOutlook> {
  const station = city.tide.station;
  const [minorFloodFt, merged] = await Promise.all([
    fetchMinorFloodFt(fetchFn, station, city.tide.fallbackMinorFt),
    fetchMergedAlerts(city.nwsPoints, fetchFn, TIMEOUT_MS),
  ]);
  // Any point that failed means we may be missing an alert, so say surge info is unavailable (never "ok").
  const alerts = parseCoastalAlerts(merged.features as AlertFeature[], city.tide.gauge);
  const surge: TideOutlook["surge"] = merged.failedPoints === 0 ? "ok" : "unavailable";
  const coastalAlerts = alerts.map(({ event, sent, start, end }) => ({ event, sent, start, end }));
  const outlook = (predictions: RawPrediction[]): TideOutlook => ({
    days: applyNws(buildOutlook(predictions, minorFloodFt), alerts, minorFloodFt), minorFloodFt, failed: false, surge, coastalAlerts,
  });
  try {
    const url =
      `${API}/api/prod/datagetter?product=predictions&station=${station}` +
      `&begin_date=${today}&end_date=${addDays(today, OUTLOOK_DAYS - 1)}` +
      `&datum=MLLW&interval=hilo&units=english&time_zone=lst_ldt&format=json`;
    const j = (await getJson(url, fetchFn)) as { predictions?: RawPrediction[] };
    if (!Array.isArray(j.predictions) || j.predictions.length === 0) throw new Error("no predictions");
    return outlook(j.predictions);
  } catch {
    // NOAA is down: the stored table holds the same predictions.
    const stored = tablePredictions(station, today, addDays(today, OUTLOOK_DAYS - 1));
    if (stored.length) return outlook(stored);
    return { days: [], minorFloodFt, failed: true, surge, coastalAlerts };
  }
}
