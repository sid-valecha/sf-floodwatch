// Per-city serving logic for /api/tides.
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getServerCity, type ServerCityId } from "../cities/server.ts";
// @ts-expect-error TS5097
import { fetchTideOutlook, type TideOutlook } from "../conditions/tides.ts";
// @ts-expect-error TS5097
import { isFresh, once, type Entry } from "./keyed.ts";

const TTL_MS = 30 * 60_000;
const FAIL_TTL_MS = 60_000;

export interface TidesDeps {
  now: () => number;
  /** YYYYMMDD in Pacific time. */
  today: () => string;
  fetchOutlook?: (today: string, city: ReturnType<typeof getServerCity>) => Promise<TideOutlook>;
}

const cache = new Map<string, Entry<TideOutlook>>();
const inflight = new Map<string, Promise<TideOutlook>>();

export async function serveTides(id: ServerCityId, deps: TidesDeps): Promise<TideOutlook> {
  const today = deps.today();
  const key = `${id}:${today}`; // a new Pacific day is a new entry
  const hit = cache.get(key);
  if (isFresh(hit, deps.now())) return hit.data;
  const city = getServerCity(id);
  const fetchOutlook = deps.fetchOutlook ?? ((t, c) => fetchTideOutlook(t, fetch, c));
  const data = await once(inflight, key, () =>
    fetchOutlook(today, city).catch(
      (): TideOutlook => ({ days: [], minorFloodFt: city.tide.fallbackMinorFt, failed: true, surge: "unavailable", coastalAlerts: [] }),
    ),
  );
  cache.set(key, { at: deps.now(), ttl: data.failed || data.surge !== "ok" ? FAIL_TTL_MS : TTL_MS, data });
  return data;
}

/** Test hook. */
export function _resetTides() {
  cache.clear();
  inflight.clear();
}
