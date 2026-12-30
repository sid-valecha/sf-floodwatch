// Per-city serving logic for /api/transit. Only SF has a source (BART); LA returns an empty payload and never calls out.
import type { ServerCityId } from "../cities/server.ts";
import type { TransitAlert } from "../transit/bart";
import type { TransitPayload } from "../transit/sources";
// @ts-expect-error TS5097
import { isFresh, once, type Entry } from "./keyed.ts";

const TTL_MS = 2 * 60_000;
const FAIL_TTL_MS = 30_000;

interface Cached {
  advisories: TransitAlert[];
  elevators: TransitAlert[];
  failed: string[];
}

export interface TransitDeps {
  now: () => number;
  schedule: (fn: () => Promise<unknown>) => void;
  fetchBart: () => Promise<{ advisories: TransitAlert[] | null; elevators: TransitAlert[] | null }>;
  pending: () => string[];
  warn?: (msg: string) => void;
}

const cache = new Map<string, Entry<Cached>>();
const inflight = new Map<string, Promise<void>>();

/** Cities with a transit source. */
const HAS_TRANSIT: Record<ServerCityId, boolean> = {
  bay: true,
  sf: true,
  peninsula: true,
  "south-bay": true,
  "east-bay": true,
  "north-bay": true,
  la: false,
};

function refresh(id: string, deps: TransitDeps): Promise<void> {
  return once(inflight, id, () =>
    deps
      .fetchBart()
      .then((r) => {
        const failed: string[] = [];
        if (!r.advisories) failed.push("BART");
        if (!r.elevators) failed.push("BART elevators");
        const prev = cache.get(id)?.data;
        cache.set(id, {
          at: deps.now(),
          ttl: failed.length ? FAIL_TTL_MS : TTL_MS,
          data: { advisories: r.advisories ?? prev?.advisories ?? [], elevators: r.elevators ?? prev?.elevators ?? [], failed },
        });
      })
      .catch((e) => {
        (deps.warn ?? console.warn)(`[transit] BART failed: ${String(e?.message ?? e)}`);
        const prev = cache.get(id)?.data;
        cache.set(id, {
          at: deps.now(),
          ttl: FAIL_TTL_MS,
          data: { advisories: prev?.advisories ?? [], elevators: prev?.elevators ?? [], failed: ["BART"] },
        });
      }),
  );
}

export async function serveTransit(id: ServerCityId, deps: TransitDeps): Promise<TransitPayload> {
  if (!HAS_TRANSIT[id]) return { alerts: [], fetchedAt: new Date(deps.now()).toISOString(), failed: [], pending: [] };
  if (!cache.has(id)) await refresh(id, deps); // cold start: wait so we never show a false "no advisories"
  else if (!isFresh(cache.get(id), deps.now())) deps.schedule(() => refresh(id, deps)); // stale-while-revalidate
  const c = cache.get(id);
  return {
    alerts: c ? [...c.data.advisories, ...c.data.elevators] : [],
    fetchedAt: new Date(c?.at ?? deps.now()).toISOString(),
    failed: c?.data.failed ?? ["BART"],
    pending: deps.pending(),
  };
}

/** Test hook. */
export function _resetTransit() {
  cache.clear();
  inflight.clear();
}
