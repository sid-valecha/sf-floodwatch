// Small helpers so every in-memory cache, in-flight promise and kick timer is keyed by city.
// Never keep one module-level `let cache` for a city-specific value: the next city would be served the wrong data.

export interface Entry<T> {
  at: number;
  ttl: number;
  data: T;
}

export const isFresh = <T>(e: Entry<T> | undefined, now: number): e is Entry<T> => !!e && now - e.at < e.ttl;

/** Share one in-flight promise per key. Cleared when it settles. */
export function once<T>(map: Map<string, Promise<T>>, key: string, fn: () => Promise<T>): Promise<T> {
  let p = map.get(key);
  if (!p) {
    p = fn().finally(() => {
      map.delete(key);
    });
    map.set(key, p);
  }
  return p;
}

/**
 * At most one run per key at a time, and at most one start per `minGapMs` per key.
 * Returns the promise when it started a run, else null.
 */
export function createKicker(minGapMs: number, now: () => number = Date.now) {
  const last = new Map<string, number>();
  const running = new Map<string, Promise<unknown>>();
  return (key: string, run: () => Promise<unknown>): Promise<unknown> | null => {
    const t = now();
    if (running.has(key) || t - (last.get(key) ?? -Infinity) < minGapMs) return null;
    last.set(key, t);
    const p = run().finally(() => {
      running.delete(key);
    });
    running.set(key, p);
    return p;
  };
}
