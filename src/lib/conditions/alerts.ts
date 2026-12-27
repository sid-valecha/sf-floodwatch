// Active NWS alerts for one or more points, merged and de-duplicated by alert id.
// No next/* imports so node --test can load it. `fetchFn` is injected in tests.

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
    points.map(async (point) => {
      const res = await fetchFn(`https://api.weather.gov/alerts/active?point=${point}`, {
        headers: { "User-Agent": UA, Accept: "application/geo+json, application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { features?: unknown };
      if (!Array.isArray(j.features)) throw new Error("bad alerts payload");
      return j.features as AlertFeature[];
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
