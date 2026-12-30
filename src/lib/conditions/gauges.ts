// River and creek gauges from the NOAA National Water Prediction Service (OFFICIAL). Only gauges that are at or above
// a flood category now, or forecast to reach flood stage, are kept. Pure parser + one fetch; no next/* imports.
import type { PlaceRegion } from "../cities/regions";

export const NWPS_URL =
  "https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin=-123.6&bbox.ymin=36.89&bbox.xmax=-121.2&bbox.ymax=38.88&srid=EPSG_4326";
const UA = "flood-map/1.0";
const TIMEOUT_MS = 28_000; // several hundred gauges in one response; 3-17 s seen
const MAX_AGE_MS = 6 * 3600_000;

/** NWS flood categories, lowest first. "action" = near flood stage. */
export const GAUGE_CATEGORIES = ["action", "minor", "moderate", "major"] as const;
export type GaugeCategory = (typeof GAUGE_CATEGORIES)[number];

export interface RiverGauge {
  id: string;
  name: string;
  lng: number;
  lat: number;
  region: PlaceRegion;
  /** Current category; null when it is below every flood category and only the forecast is elevated. */
  category: GaugeCategory | null;
  stageFt: number;
  observedAt: string; // ISO
  /** NWS forecast that reaches flood stage (minor or worse), when there is one. */
  forecast?: { category: GaugeCategory; stageFt: number; time: string };
  url: string;
}

const isCategory = (c: unknown): c is GaugeCategory => (GAUGE_CATEGORIES as readonly unknown[]).includes(c);
export const gaugeRank = (c: GaugeCategory | null | undefined) => (c ? GAUGE_CATEGORIES.indexOf(c) + 1 : 0);

interface RawStatus {
  primary?: number;
  primaryUnit?: string;
  floodCategory?: string;
  validTime?: string;
}
interface RawGauge {
  lid?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
  status?: { observed?: RawStatus; forecast?: RawStatus };
}

/** Raw gauge list -> elevated gauges in the Bay Area, worst first. Stale readings are dropped, never shown as current. */
export function parseGauges(raw: RawGauge[], nowMs: number, regionOf: (lng: number, lat: number) => PlaceRegion | null): RiverGauge[] {
  const out: RiverGauge[] = [];
  for (const g of raw) {
    const o = g.status?.observed;
    const f = g.status?.forecast;
    if (!g.lid || !g.name || typeof g.latitude !== "number" || typeof g.longitude !== "number" || !o) continue;
    const at = Date.parse(o.validTime ?? "");
    if (!Number.isFinite(at) || nowMs - at > MAX_AGE_MS || typeof o.primary !== "number" || o.primary <= -900 || o.primaryUnit !== "ft") continue;
    const category = isCategory(o.floodCategory) ? o.floodCategory : null;
    const fAt = Date.parse(f?.validTime ?? "");
    const forecast =
      f && isCategory(f.floodCategory) && f.floodCategory !== "action" && fAt > nowMs && typeof f.primary === "number" && f.primary > -900
        ? { category: f.floodCategory, stageFt: f.primary, time: new Date(fAt).toISOString() }
        : undefined;
    if (!category && !forecast) continue;
    const region = regionOf(g.longitude, g.latitude);
    if (!region) continue;
    out.push({
      id: g.lid,
      name: g.name.replace(/\s+/g, " ").replace(/\bNR\b/g, "near").trim(),
      lng: g.longitude,
      lat: g.latitude,
      region,
      category,
      stageFt: o.primary,
      observedAt: new Date(at).toISOString(),
      ...(forecast ? { forecast } : {}),
      url: `https://water.noaa.gov/gauges/${g.lid.toLowerCase()}`,
    });
  }
  return out.sort(
    (a, b) => gaugeRank(b.category) - gaugeRank(a.category) || gaugeRank(b.forecast?.category) - gaugeRank(a.forecast?.category) || a.name.localeCompare(b.name),
  );
}

export async function fetchGauges(regionOf: (lng: number, lat: number) => PlaceRegion | null, fetchFn: typeof fetch = fetch): Promise<RiverGauge[]> {
  const res = await fetchFn(NWPS_URL, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`NWPS ${res.status}`);
  const j = (await res.json()) as { gauges?: RawGauge[] };
  if (!Array.isArray(j.gauges)) throw new Error("bad NWPS payload");
  return parseGauges(j.gauges, Date.now(), regionOf);
}
