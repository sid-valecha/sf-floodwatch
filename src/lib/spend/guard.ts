// Reserve-before-spend guard over a SpendStore. Reservations hit the city and global counters atomically.
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { counterKeys, dailyCaps, globalLimitFor, type Kind, type Level } from "./policy.ts";
import type { SpendStore } from "./store";

export interface Guard {
  /** Reserve `n` against both counters; false when either would go over. Throws if the store is unreachable. */
  reserve(kind: Kind, n: number): Promise<boolean>;
  /** Give back unused units after a SUCCESSFUL response. Never call after a timeout or error. */
  refund(kind: Kind, n: number): Promise<void>;
  /** used/limit per budget, for logs and the slow-down rule. */
  usage(): Promise<{ x: [number, number]; xGlobal: [number, number]; grok: [number, number]; grokGlobal: [number, number] }>;
}

export function makeGuard(store: SpendStore, cityId: string, now: () => number, level: () => Level | null): Guard {
  const limits = (kind: Kind) => {
    const c = dailyCaps(store.shared, cityId);
    const [city, global] = kind === "x" ? [c.xCity, c.xGlobal] : [c.grokCity, c.grokGlobal];
    return { city, global: globalLimitFor(level(), global) };
  };
  return {
    async reserve(kind, n) {
      if (n <= 0) return true;
      const k = counterKeys(kind, cityId, now());
      const l = limits(kind);
      return store.reserve({ ...k, cityLimit: l.city, globalLimit: l.global, amount: n });
    },
    async refund(kind, n) {
      if (n <= 0) return;
      const k = counterKeys(kind, cityId, now());
      await store.release(k.cityKey, k.globalKey, n);
    },
    async usage() {
      const t = now();
      const x = counterKeys("x", cityId, t);
      const g = counterKeys("grok", cityId, t);
      const [xc, xg, gc, gg] = (await store.mget([x.cityKey, x.globalKey, g.cityKey, g.globalKey])).map((v) => Number(v ?? 0));
      const lx = limits("x");
      const lg = limits("grok");
      return { x: [xc, lx.city], xGlobal: [xg, lx.global], grok: [gc, lg.city], grokGlobal: [gg, lg.global] };
    },
  };
}
