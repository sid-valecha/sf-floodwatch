// Per-city serving logic for /api/conditions (cache, in-flight, CHP stale-while-revalidate).
// No next/* imports so node --test can load it; the route injects `schedule` (next/server `after`).
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getServerCity, type ServerCity, type ServerCityId } from "../cities/server.ts";
import type { ConditionsPayload, RoadIncident } from "../conditions/types";
// @ts-expect-error TS5097
import { isFresh, once, type Entry } from "./keyed.ts";

const TTL_MS = 5 * 60_000;
const PARTIAL_TTL_MS = 30_000;
/** Alerts and forecast older than this are never served as current. */
const MAX_STALE_MS = 15 * 60_000;
const CHP_TTL_MS = 2 * 60_000;
const CHP_FAIL_TTL_MS = 30_000;

export interface ConditionsDeps {
  now: () => number;
  /** Run in the background after the response (next/server `after`). */
  schedule: (fn: () => Promise<unknown>) => void;
  getConditions: (city: ServerCity) => Promise<ConditionsPayload>;
  fetchChp: (city: ServerCity) => Promise<RoadIncident[]>;
  warn?: (msg: string) => void;
}

const cache = new Map<string, Entry<ConditionsPayload>>();
const inflight = new Map<string, Promise<ConditionsPayload>>();
/** When the entry's data was really fetched (an entry kept through an outage gets a new `at`, not a new `okAt`). */
const okAt = new Map<string, number>();
const chpCache = new Map<string, Entry<RoadIncident[]>>();
const chpInflight = new Map<string, Promise<void>>();

/** Background refresh, de-duplicated per city. Never rejects. On failure keeps serving the previous data. */
function refreshChp(id: ServerCityId, deps: ConditionsDeps): Promise<void> {
  return once(chpInflight, id, () =>
    deps
      .fetchChp(getServerCity(id))
      .then((data) => {
        chpCache.set(id, { at: deps.now(), ttl: CHP_TTL_MS, data });
      })
      .catch((e) => {
        (deps.warn ?? console.warn)(`[conditions] CHP feed failed (${id}): ${String(e?.message ?? e)}`);
        chpCache.set(id, { at: deps.now(), ttl: CHP_FAIL_TTL_MS, data: chpCache.get(id)?.data ?? [] });
      }),
  );
}

/** Stale-while-revalidate: cached incidents (or [] on cold start) immediately; CHP never adds latency. */
function getRoadIncidents(id: ServerCityId, deps: ConditionsDeps): RoadIncident[] {
  const c = chpCache.get(id);
  if (!isFresh(c, deps.now())) deps.schedule(() => refreshChp(id, deps));
  return c?.data ?? [];
}

/** Alerts or forecast missing: what ratings and the banner cannot do without. */
const lacksCore = (d: ConditionsPayload) => d.failed.some((f) => f.startsWith("nws-"));

function refreshConditions(id: ServerCityId, deps: ConditionsDeps): Promise<ConditionsPayload> {
  return once(inflight, id, async () => {
    const data = await deps.getConditions(getServerCity(id));
    const now = deps.now();
    const prev = cache.get(id);
    // A blip must not wipe out good alerts: keep the last full answer for a short while.
    if (lacksCore(data) && prev && !lacksCore(prev.data) && now - (okAt.get(id) ?? -Infinity) < MAX_STALE_MS) {
      cache.set(id, { at: now, ttl: PARTIAL_TTL_MS, data: prev.data });
      return prev.data;
    }
    // Full successes cache 5 min; partial results only 30 s so one upstream blip doesn't stick; total failure isn't cached.
    if (!(data.failed.includes("nws-alerts") && data.failed.includes("nws-forecast"))) {
      cache.set(id, { at: now, ttl: data.failed.length === 0 ? TTL_MS : PARTIAL_TTL_MS, data });
      okAt.set(id, now);
    }
    return data;
  });
}

export async function serveConditions(id: ServerCityId, deps: ConditionsDeps): Promise<ConditionsPayload> {
  const roadIncidents = getRoadIncidents(id, deps);
  const hit = cache.get(id);
  const fresh: boolean = isFresh(hit, deps.now());
  if (hit && fresh) return { ...hit.data, roadIncidents };
  // Expired but recent: answer now, refresh behind the response, so a slow source never makes visitors wait.
  if (hit && !lacksCore(hit.data) && deps.now() - (okAt.get(id) ?? -Infinity) < MAX_STALE_MS) {
    deps.schedule(() => refreshConditions(id, deps).catch(() => {}));
    return { ...hit.data, roadIncidents };
  }
  return { ...(await refreshConditions(id, deps)), roadIncidents };
}

/** Test hook. */
export function _resetConditions() {
  cache.clear();
  okAt.clear();
  inflight.clear();
  chpCache.clear();
  chpInflight.clear();
}
