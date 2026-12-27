// Spend/state store. RedisStore (Upstash REST over plain fetch) is shared across instances;
// MemoryStore has the same semantics for one instance only. `shared` tells callers which one they have.
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { POLICY } from "./policy.ts";

export interface ReserveArgs {
  cityKey: string;
  globalKey: string;
  cityLimit: number;
  globalLimit: number;
  amount: number;
}

export interface SpendStore {
  readonly shared: boolean;
  readonly kind: "redis" | "memory";
  get(key: string): Promise<string | null>;
  mget(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  /** SET NX EX: true when this caller created the key. */
  setNx(key: string, value: string, ttlSec: number): Promise<boolean>;
  /** Delete only if the value still equals `token` (lock release). */
  delIfEquals(key: string, token: string): Promise<boolean>;
  /** Atomically add `amount` to both counters unless either would exceed its limit. */
  reserve(a: ReserveArgs): Promise<boolean>;
  /** Give back part of a reservation (never below zero). */
  release(cityKey: string, globalKey: string, amount: number): Promise<void>;
}

const RESERVE_LUA = `
local c = tonumber(redis.call('GET', KEYS[1]) or '0')
local g = tonumber(redis.call('GET', KEYS[2]) or '0')
local n = tonumber(ARGV[1])
if c + n > tonumber(ARGV[2]) or g + n > tonumber(ARGV[3]) then return 0 end
redis.call('INCRBY', KEYS[1], n)
redis.call('INCRBY', KEYS[2], n)
redis.call('EXPIRE', KEYS[1], ARGV[4])
redis.call('EXPIRE', KEYS[2], ARGV[4])
return 1`;

const RELEASE_LUA = `
local n = tonumber(ARGV[1])
for i = 1, 2 do
  if redis.call('EXISTS', KEYS[i]) == 1 then
    local v = tonumber(redis.call('GET', KEYS[i])) - n
    if v < 0 then v = 0 end
    redis.call('SET', KEYS[i], v, 'KEEPTTL')
  end
end
return 1`;

const DEL_IF_EQUALS_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

export class RedisStore implements SpendStore {
  readonly shared = true;
  readonly kind = "redis" as const;
  private base: string;
  private token: string;
  private fetchImpl: typeof fetch;
  private timeoutMs: number;
  constructor(url: string, token: string, fetchImpl: typeof fetch = fetch, timeoutMs = 2000) {
    this.base = url.replace(/\/+$/, "");
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  private async cmd(args: (string | number)[]): Promise<unknown> {
    const res = await this.fetchImpl(this.base, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    const j = (await res.json()) as { result?: unknown; error?: string };
    if (j.error) throw new Error(`redis: ${j.error.slice(0, 120)}`);
    return j.result;
  }

  async get(key: string) {
    return ((await this.cmd(["GET", key])) as string | null) ?? null;
  }
  async mget(keys: string[]) {
    if (!keys.length) return [];
    return (await this.cmd(["MGET", ...keys])) as (string | null)[];
  }
  async set(key: string, value: string, ttlSec: number) {
    await this.cmd(["SET", key, value, "EX", ttlSec]);
  }
  async setNx(key: string, value: string, ttlSec: number) {
    return (await this.cmd(["SET", key, value, "NX", "EX", ttlSec])) === "OK";
  }
  async delIfEquals(key: string, token: string) {
    return Number(await this.cmd(["EVAL", DEL_IF_EQUALS_LUA, 1, key, token])) === 1;
  }
  async reserve(a: ReserveArgs) {
    const r = await this.cmd(["EVAL", RESERVE_LUA, 2, a.cityKey, a.globalKey, a.amount, a.cityLimit, a.globalLimit, POLICY.dayKeyTtlSec]);
    return Number(r) === 1;
  }
  async release(cityKey: string, globalKey: string, amount: number) {
    await this.cmd(["EVAL", RELEASE_LUA, 2, cityKey, globalKey, amount]);
  }
}

export class MemoryStore implements SpendStore {
  readonly kind = "memory" as const;
  readonly shared: boolean;
  private m = new Map<string, { v: string; exp: number }>();
  private now: () => number;
  /** `shared: true` is for tests that simulate several instances over one store. */
  constructor(now: () => number = Date.now, shared = false) {
    this.now = now;
    this.shared = shared;
  }

  private read(key: string): string | null {
    const e = this.m.get(key);
    if (!e) return null;
    if (e.exp <= this.now()) {
      this.m.delete(key);
      return null;
    }
    return e.v;
  }
  private put(key: string, v: string, ttlSec: number) {
    this.m.set(key, { v, exp: this.now() + ttlSec * 1000 });
  }

  async get(key: string) {
    return this.read(key);
  }
  async mget(keys: string[]) {
    return keys.map((k) => this.read(k));
  }
  async set(key: string, value: string, ttlSec: number) {
    this.put(key, value, ttlSec);
  }
  async setNx(key: string, value: string, ttlSec: number) {
    if (this.read(key) !== null) return false;
    this.put(key, value, ttlSec);
    return true;
  }
  async delIfEquals(key: string, token: string) {
    if (this.read(key) !== token) return false;
    this.m.delete(key);
    return true;
  }
  async reserve(a: ReserveArgs) {
    const c = Number(this.read(a.cityKey) ?? 0);
    const g = Number(this.read(a.globalKey) ?? 0);
    if (c + a.amount > a.cityLimit || g + a.amount > a.globalLimit) return false;
    this.put(a.cityKey, String(c + a.amount), POLICY.dayKeyTtlSec);
    this.put(a.globalKey, String(g + a.amount), POLICY.dayKeyTtlSec);
    return true;
  }
  async release(cityKey: string, globalKey: string, amount: number) {
    for (const k of [cityKey, globalKey]) {
      const e = this.m.get(k);
      if (e && e.exp > this.now()) e.v = String(Math.max(0, Number(e.v) - amount));
    }
  }
}

/** Redis when configured (either env pair), otherwise a per-instance MemoryStore. */
export function storeFromEnv(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): SpendStore {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  // A half-configured Redis fails closed (every call errors) instead of silently falling back to memory.
  if (url || token) return new RedisStore(url ?? "", token ?? "", fetchImpl);
  return new MemoryStore(now);
}
