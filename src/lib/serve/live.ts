// /api/live: road flooding (CHP) and river gauges (NWPS) for the whole Bay. Each source has its own cache.
// Cold start waits for data so nobody sees a false "nothing"; after that it is stale-while-revalidate.
import type { RoadIncident } from "../conditions/types";
import type { RiverGauge } from "../conditions/gauges";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { isFresh, once, type Entry } from "./keyed.ts";

const TTL_MS = 2 * 60_000;
const FAIL_TTL_MS = 30_000;
/** After this long without a successful fetch, old data is dropped rather than shown as current. */
/** A cold start waits this long at most; a slower source finishes in the background and is reported as unavailable meanwhile. */
const COLD_WAIT_MS = 6000;
const MAX_STALE_MS = 45 * 60_000;

export interface LivePayload {
  roadIncidents: RoadIncident[];
  gauges: RiverGauge[];
  /** Sources that have no usable data right now. */
  failed: ("chp" | "gauges")[];
}
export interface LiveDeps {
  now: () => number;
  schedule: (fn: () => Promise<unknown>) => void;
  fetchChp: () => Promise<RoadIncident[]>;
  fetchGauges: () => Promise<RiverGauge[]>;
  warn?: (msg: string) => void;
}

const cache = new Map<string, Entry<unknown[]>>();
const okAt = new Map<string, number>();
const inflight = new Map<string, Promise<void>>();

function refresh(id: string, load: () => Promise<unknown[]>, deps: LiveDeps): Promise<void> {
  return once(inflight, id, () =>
    load()
      .then((data) => {
        cache.set(id, { at: deps.now(), ttl: TTL_MS, data });
        okAt.set(id, deps.now());
      })
      .catch((e) => {
        (deps.warn ?? console.warn)(`[live] ${id} failed: ${String(e?.message ?? e)}`);
        cache.set(id, { at: deps.now(), ttl: FAIL_TTL_MS, data: cache.get(id)?.data ?? [] });
      }),
  );
}

async function read<T>(id: string, load: () => Promise<T[]>, deps: LiveDeps): Promise<T[] | null> {
  if (!cache.has(id)) {
    const p = refresh(id, load, deps);
    deps.schedule(() => p); // keep the function alive until it lands
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([p, new Promise<void>((r) => (timer = setTimeout(r, COLD_WAIT_MS)))]);
    clearTimeout(timer);
  }
  if (cache.has(id) && !isFresh(cache.get(id), deps.now())) deps.schedule(() => refresh(id, load, deps));
  const last = okAt.get(id);
  if (last === undefined || deps.now() - last > MAX_STALE_MS) return null;
  return (cache.get(id)?.data ?? []) as T[];
}

export async function serveLive(deps: LiveDeps): Promise<LivePayload> {
  const [roads, gauges] = await Promise.all([read("chp", deps.fetchChp, deps), read("gauges", deps.fetchGauges, deps)]);
  const failed: LivePayload["failed"] = [];
  if (!roads) failed.push("chp");
  if (!gauges) failed.push("gauges");
  return { roadIncidents: roads ?? [], gauges: gauges ?? [], failed };
}

/** Test hook. */
export function _resetLive() {
  cache.clear();
  okAt.clear();
  inflight.clear();
}
