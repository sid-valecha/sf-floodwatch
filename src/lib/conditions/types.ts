import type { PlaceRegion } from "../cities/regions";

export interface NwsAlert {
  /** NWS alert id; used to de-duplicate alerts seen from several points. */
  id?: string;
  event: string;
  headline: string | null;
  severity: string | null;
  ends: string | null;
  url: string;
  /** Affected area (NWS areaDesc). Only set for cities that show it. */
  area?: string;
  /** Polygon of a storm-based alert, for cities where it covers only part of the city. */
  geometry?: GeoJSON.Geometry;
}

export interface HourlyPoint {
  time: string; // ISO
  precipChance: number | null; // 0-100
  shortForecast: string;
}

export interface RainSummary {
  peakChance: number;
  peakTime: string | null;
  /** First and last hour in the next 6h with chance >= 30 */
  windowStart: string | null;
  windowEnd: string | null;
  text: string;
}

export interface TideInfo {
  stationId: string;
  stationName: string;
  waterLevelFt: number | null;
  waterLevelTime: string | null; // local PT "YYYY-MM-DD HH:MM"
  nextHigh: { time: string; heightFt: number } | null; // time ISO (UTC)
}

export type ConditionsSource = "nws-alerts" | "nws-alerts-partial" | "nws-forecast" | "noaa-water-level" | "noaa-predictions";

export interface ConditionsPayload {
  fetchedAt: string;
  alerts: NwsAlert[];
  alertsGeoJSON: GeoJSON.FeatureCollection;
  hourly: HourlyPoint[];
  rain: RainSummary | null;
  tide: TideInfo;
  failed: ConditionsSource[];
  /** CHP roadway flooding incidents in SF. Optional; absent/empty when the CHP feed is down. */
  roadIncidents?: RoadIncident[];
}

/** Road flooding (OFFICIAL): a CHP incident, or a Caltrans closure when `agency` says so. */
export interface RoadIncident {
  id: string;
  agency?: "caltrans";
  type: string;
  location: string;
  area: string;
  createdAt: string; // ISO
  lng: number;
  lat: number;
  latestDetail?: string;
  /** Containing neighborhood (point-in-polygon, set server-side); null if outside all. */
  neighborhood: string | null;
  /** Bay Area region (by county), set by /api/live. */
  region?: PlaceRegion;
  url: string;
}
