// Active NWS alerts for one or more points, merged and de-duplicated by alert id.
// No next/* imports so node --test can load it. `fetchFn` is injected in tests.

// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { geometryTouchesBox, type Box } from "../geo.ts";

export interface AlertFeature {
  id?: string;
  geometry?: GeoJSON.Geometry | null;
  properties?: Record<string, unknown>;
}

export interface MergedAlerts {
  features: AlertFeature[];
  /** Points whose request failed (network, HTTP error, bad payload). */
  failedPoints: number;
  totalPoints: number;
}

/**
 * A lookup is either "lat,lon", or "zone:<UGC>@minLng,minLat,maxLng,maxLat". NWS files small storm-based polygons
 * (Flash Flood Warnings) under the county code, and they can fall between the city's points. A zone lookup keeps only
 * alerts that have a polygon touching the box; area-wide alerts still come from the points.
 */
export function parseLookup(l: string): { query: string; box: Box | null } {
  // Several county/forecast zones in one request; area-wide alerts and polygons are both kept.
  if (/^zones:[A-Z]{3}\d{3}(,[A-Z]{3}\d{3})*$/.test(l)) return { query: `zone=${l.slice(6)}`, box: null };
  const m = /^zone:([A-Z]{3}\d{3})@(.+)$/.exec(l);
  if (!m) return { query: `point=${l}`, box: null };
  return { query: `zone=${m[1]}`, box: m[2].split(",").map(Number) as unknown as Box };
}

const UA = "flood-map/1.0"; // generic on purpose: never put personal contact details in outbound requests

export const alertKey = (f: AlertFeature): string | null => {
  const id = f.properties?.id ?? f.id;
  return typeof id === "string" && id ? id : null;
};

/** Merge feature lists in order; the first copy of an alert id wins. Features without an id are all kept. */
export function mergeAlertFeatures(lists: AlertFeature[][]): AlertFeature[] {
  const seen = new Set<string>();
  const out: AlertFeature[] = [];
  for (const list of lists) {
    for (const f of list) {
      const k = alertKey(f);
      if (k) {
        if (seen.has(k)) continue;
        seen.add(k);
      }
      out.push(f);
    }
  }
  return out;
}

export async function fetchMergedAlerts(
  points: string[],
  fetchFn: typeof fetch = fetch,
  timeoutMs = 6000,
): Promise<MergedAlerts> {
  const results = await Promise.allSettled(
    points.map(async (lookup) => {
      const { query, box } = parseLookup(lookup);
      const res = await fetchFn(`https://api.weather.gov/alerts/active?${query}`, {
        headers: { "User-Agent": UA, Accept: "application/geo+json, application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { features?: unknown };
      if (!Array.isArray(j.features)) throw new Error("bad alerts payload");
      const list = j.features as AlertFeature[];
      return box ? list.filter((f) => !!f.geometry && geometryTouchesBox(f.geometry as { type: string; coordinates: unknown }, box)) : list;
    }),
  );
  const lists: AlertFeature[][] = [];
  let failedPoints = 0;
  for (const r of results) {
    if (r.status === "fulfilled") lists.push(r.value);
    else failedPoints++;
  }
  return { features: mergeAlertFeatures(lists), failedPoints, totalPoints: points.length };
}
