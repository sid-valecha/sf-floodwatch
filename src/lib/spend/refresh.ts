// One paid refresh for one city, guarded: level -> interval -> lock -> reserve -> X read -> Grok analysis -> shared payload.
// No next/* or JSON imports so node --test can load it; placement (geocoding) is injected.
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { POLICY, levelFromEvents, mayCitySpend, refreshIntervalMs, type Level } from "./policy.ts";
// @ts-expect-error TS5097
import { makeGuard, type Guard } from "./guard.ts";
// @ts-expect-error TS5097
import { extract, type Extraction } from "../reports/extract.ts";
// @ts-expect-error TS5097
import { GrokXSearchSource, XApiSource, type RawPost, type ReportsCity } from "../reports/sources.ts";
// @ts-expect-error TS5097
import { fetchMergedAlerts } from "../conditions/alerts.ts";
// @ts-expect-error TS5097
import { mergeIncidents } from "../reports/group.ts";
import type { Report, ReportsPayload } from "../types";
import type { SpendStore } from "./store";

export interface PlacedItem {
  report: Report;
  incidentKey: string | null;
}

export interface RefreshDeps {
  store: SpendStore;
  now: () => number;
  fetchImpl: typeof fetch;
  xToken?: string;
  xaiKey?: string;
  /** Turns analysed posts into placed reports; only accepted (real, located flooding) posts come back. */
  place: (city: ReportsCity, posts: RawPost[], items: Extraction[], signal: AbortSignal) => Promise<PlacedItem[]>;
  deadlineMs?: number;
}

export type RefreshStatus = "refreshed" | "quiet" | "fresh" | "locked" | "backoff" | "no-store" | "no-keys" | "error";

export interface RefreshResult {
  status: RefreshStatus;
  city: string;
  level: Level | null;
  xRead: number;
  grokAnalysed: number;
  cachedSkips: number;
  store: string;
  budgetHit: boolean;
  error?: string;
}

export const key = (cityId: string, suffix: string) => `rep:${cityId}:${suffix}`;
const WINDOW_SEC = POLICY.liveWindowMs / 1000;
const MAX_LIVE = 100;

/** `why`: the reason a post was not pinned, for checking the pipeline. */
type PostRecord = { state: "done"; placed: PlacedItem | null; why?: string } | { state: "failed"; n: number };

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const newer = (a: RawPost, b: RawPost) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (BigInt(b.id) > BigInt(a.id) ? 1 : -1);

/** X ids are snowflakes: the top bits are a millisecond timestamp. */
export function snowflakeMs(id: string): number {
  return Number((BigInt(id) >> BigInt(22)) + BigInt("1288834974657"));
}

/** since_id is usable only while it is inside the 12 h window; older, malformed or missing falls back to start_time. */
export function usableSinceId(raw: string | null, nowMs: number): string | undefined {
  if (!raw || !/^\d{10,}$/.test(raw)) return undefined;
  return nowMs - snowflakeMs(raw) > POLICY.liveWindowMs ? undefined : raw;
}

const maxId = (ids: (string | null | undefined)[]) =>
  ids.filter((i): i is string => !!i && /^\d+$/.test(i)).reduce<string | null>((m, i) => (m === null || BigInt(i) > BigInt(m) ? i : m), null);

/** Storm level from every NWS point of the city, merged (exported for tests). */
export async function getLevel(city: ReportsCity, deps: RefreshDeps): Promise<Level> {
  const cached = await deps.store.get(key(city.id, "level"));
  if (cached === "active" || cached === "watch" || cached === "quiet") return cached;
  // Every NWS point of the city, merged. A failed point can hide an alert, so with no active event found the level
  // is "watch", never "quiet" (and never "active" on missing data).
  let level: Level;
  try {
    const m = await fetchMergedAlerts(city.nwsPoints?.length ? city.nwsPoints : [city.nwsPoint], deps.fetchImpl, 8000);
    const events = m.failedPoints === m.totalPoints ? null : m.features.map((f) => String(f.properties?.event ?? ""));
    level = levelFromEvents(events);
    if (m.failedPoints > 0 && level === "quiet") level = "watch";
  } catch {
    level = "watch";
  }
  await deps.store.set(key(city.id, "level"), level, POLICY.levelCacheSec);
  return level;
}

/** Store key of a search's newest-read post id. The first search keeps the original key. */
const sinceKey = (i: number) => (i ? `since${i}` : "since");

async function readPosts(city: ReportsCity, deps: RefreshDeps, guard: Guard, level: Level, sinceRaws: (string | null)[], signal: AbortSignal) {
  const t = deps.now();
  const out = { posts: [] as RawPost[], newest: [] as { i: number; id: string }[], budgetHit: false };
  let xFailed = false;
  let okReads = 0;
  if (deps.xToken) {
    for (const [i, query] of [city.query, ...(city.extraQueries ?? [])].entries()) {
      const sinceId = usableSinceId(sinceRaws[i] ?? null, t);
      const gap = !sinceId || t - snowflakeMs(sinceId) > POLICY.catchUpAfterMs;
      const max = gap && city.catchUpPosts ? city.catchUpPosts : POLICY.xPostsPerRefresh;
      if (!(await guard.reserve("x", max))) {
        out.budgetHit = true; // over budget: never fall back to a different paid source
        break;
      }
      let posts: RawPost[];
      try {
        posts = await new XApiSource(deps.xToken, { ...city, query }, deps.fetchImpl).fetchPosts({
          sinceId,
          startTime: new Date(t - POLICY.liveWindowMs).toISOString().replace(/\.\d{3}Z$/, "Z"),
          max,
          signal,
        });
      } catch (e) {
        xFailed = true; // keep the reservation: we may have been billed
        console.warn(`[reports] X API failed: ${(e as Error).message.slice(0, 160)}`);
        continue;
      }
      okReads++;
      // Refund only after a successful response. A failed refund just overcounts, so it never fails the refresh.
      await guard.refund("x", max - posts.length).catch(() => {});
      const id = maxId([sinceRaws[i], ...posts.map((p) => p.id)]);
      if (posts.length && id) out.newest.push({ i, id });
      out.posts.push(...posts);
    }
    if (okReads) xFailed = false; // one search working is enough: no paid fallback
  }
  // Grok x_search has no readable post cap: active only, once an hour per city, flat reservation.
  const fallbackOk = (!deps.xToken || xFailed) && !out.budgetHit && !signal.aborted && level === "active" && !!deps.xaiKey;
  if (fallbackOk && (await deps.store.setNx(key(city.id, "gsearch"), "1", POLICY.grokSearchMinIntervalMs / 1000))) {
    if (await guard.reserve("grok", POLICY.grokSearchReserve)) {
      out.posts = await new GrokXSearchSource(deps.xaiKey!, city, deps.fetchImpl).fetchPosts(signal);
    } else {
      out.budgetHit = true;
    }
  }
  return out;
}

async function doRefresh(city: ReportsCity, deps: RefreshDeps, guard: Guard, level: Level, res: RefreshResult) {
  const { store, now } = deps;
  const k = (s: string) => key(city.id, s);
  const signal = AbortSignal.timeout(deps.deadlineMs ?? 50_000);
  const searches = 1 + (city.extraQueries?.length ?? 0);
  const [pendingRaw, liveRaw, ...sinceRaws] = await store.mget([k("pending"), k("live"), ...Array.from({ length: searches }, (_, i) => k(sinceKey(i)))]);
  const cutoff = now() - POLICY.liveWindowMs;
  const fresh = (p: { createdAt: string }) => Date.parse(p.createdAt) >= cutoff;

  const read = await readPosts(city, deps, guard, level, sinceRaws, signal);
  res.xRead = read.posts.length;
  res.budgetHit = read.budgetHit;

  // Store the posts BEFORE advancing since_id, so a store failure never loses posts we already paid for.
  const merged = new Map<string, RawPost>();
  for (const p of [...(parse<RawPost[]>(pendingRaw) ?? []), ...read.posts]) if (fresh(p)) merged.set(p.id, p);
  let pending = [...merged.values()];
  if (read.posts.length) await store.set(k("pending"), JSON.stringify(pending), WINDOW_SEC + 600);
  for (const n of read.newest) await store.set(k(sinceKey(n.i)), n.id, POLICY.postCacheTtlSec);

  // Which pending posts still need Grok? Anything with a cached result (accepted OR rejected) never goes again.
  const recs = (await store.mget(pending.map((p) => k(`post:${p.id}`)))).map((r) => parse<PostRecord>(r));
  const todo: RawPost[] = [];
  const attempts = new Map<string, number>();
  const drop = new Set<string>();
  pending.forEach((p, i) => {
    const r = recs[i];
    if (r?.state === "done") {
      drop.add(p.id);
      if (read.posts.some((n) => n.id === p.id)) res.cachedSkips++;
      return;
    }
    const n = r?.state === "failed" ? r.n : 0;
    if (n >= POLICY.maxAttemptsPerPost) {
      drop.add(p.id);
      return;
    }
    attempts.set(p.id, n);
    todo.push(p);
  });
  todo.sort(newer);
  const batch = deps.xaiKey ? todo.slice(0, POLICY.grokPostsPerRefresh) : []; // newest first; the rest wait for the next refresh

  const added: PlacedItem[] = [];
  let allFailed = false;
  if (batch.length) {
    const r = await extract({ city, apiKey: deps.xaiKey!, reserve: (n) => guard.reserve("grok", n), fetchImpl: deps.fetchImpl, signal }, batch);
    res.grokAnalysed = r.attemptedIds.length;
    if (r.attemptedIds.length < batch.length) res.budgetHit = true;
    signal.throwIfAborted();
    const placed = await deps.place(city, batch, r.items, signal);
    const placedBy = new Map(placed.map((x) => [x.report.id, x]));
    const writes: Promise<void>[] = [];
    for (const it of r.items) {
      const hit = placedBy.get(`x-${it.post_id}`) ?? null;
      if (hit) added.push(hit);
      drop.add(it.post_id);
      writes.push(store.set(k(`post:${it.post_id}`), JSON.stringify({ state: "done", placed: hit, ...(hit ? {} : { why: !it.is_flooding ? "not flooding" : it.neighborhood ? "not placed" : "no location" }) } as PostRecord), POLICY.postCacheTtlSec));
    }
    for (const id of r.failedIds) {
      const n = (attempts.get(id) ?? 0) + 1;
      if (n >= POLICY.maxAttemptsPerPost) drop.add(id);
      writes.push(store.set(k(`post:${id}`), JSON.stringify({ state: "failed", n } as PostRecord), POLICY.postCacheTtlSec));
    }
    await Promise.all(writes);
    allFailed = r.attemptedIds.length > 0 && r.items.length === 0;
  }
  pending = pending.filter((p) => !drop.has(p.id));
  await store.set(k("pending"), JSON.stringify(pending), WINDOW_SEC + 600);
  if (allFailed) throw new Error("all Grok extraction batches failed");

  // Live set: accepted results from the last 12 h, merged. Earlier reports are kept, never rebuilt from scratch.
  const liveMap = new Map<string, PlacedItem>();
  for (const it of [...(parse<PlacedItem[]>(liveRaw) ?? []), ...added]) if (fresh(it.report)) liveMap.set(it.report.id, it);
  const live = [...liveMap.values()].sort((a, b) => Date.parse(b.report.createdAt) - Date.parse(a.report.createdAt)).slice(0, MAX_LIVE);
  await store.set(k("live"), JSON.stringify(live), POLICY.postCacheTtlSec);
  const payload: ReportsPayload = {
    reports: mergeIncidents(live),
    mode: "live",
    fetchedAt: new Date(now()).toISOString(),
    ...(res.budgetHit ? { note: BUDGET_NOTE } : {}),
  };
  await store.set(k("payload"), JSON.stringify(payload), POLICY.postCacheTtlSec);
}

export const BUDGET_NOTE = "Live X checks are limited today to stay within budget; showing the latest earlier reports.";
export const QUIET_NOTE = "No active flood alerts, so live X checks are paused; showing the last update.";
export const BACKOFF_NOTE = "Live reports are temporarily unavailable; showing the last update.";

export async function refreshCity(city: ReportsCity, deps: RefreshDeps): Promise<RefreshResult> {
  const { store, now } = deps;
  const res: RefreshResult = { status: "error", city: city.id, level: null, xRead: 0, grokAnalysed: 0, cachedSkips: 0, store: store.kind, budgetHit: false };
  const guard = makeGuard(store, city.id, now, () => res.level);
  const k = (s: string) => key(city.id, s);
  let token: string | null = null;
  try {
    // Fail closed: no shared store means only sf may spend (on a smaller cap); Redis errors throw here, before any paid call.
    if (!mayCitySpend(city.id, store.shared)) res.status = "no-store";
    else if (!deps.xaiKey) res.status = "no-keys";
    else if (await store.get(k("backoff"))) res.status = "backoff";
    else {
      const level = await getLevel(city, deps);
      res.level = level;
      const u = await guard.usage();
      const interval = refreshIntervalMs(
        level,
        [u.x, u.xGlobal, u.grok, u.grokGlobal].map(([used, limit]) => (limit > 0 ? used / limit : 1)),
      );
      const stale = async () => interval !== null && now() - Number((await store.get(k("lastrun"))) ?? 0) >= interval;
      if (interval === null) res.status = "quiet";
      else if (!(await stale())) res.status = "fresh";
      else {
        token = crypto.randomUUID();
        if (!(await store.setNx(k("lock"), token, POLICY.lockTtlSec))) {
          token = null;
          res.status = "locked";
        } else if (!(await stale())) res.status = "fresh"; // another instance finished while we waited for the lock
        else {
          await store.set(k("lastrun"), String(now()), POLICY.postCacheTtlSec);
          await doRefresh(city, deps, guard, level, res);
          res.status = "refreshed";
        }
      }
    }
  } catch (e) {
    res.status = "error";
    res.error = (e as Error).message.slice(0, 200);
    console.error(`[reports] refresh failed: ${res.error}`);
    await store.set(k("backoff"), "1", POLICY.backoffSec).catch(() => {}); // shared failure backoff
  } finally {
    if (token) await store.delIfEquals(k("lock"), token).catch(() => {});
  }
  let budgets = "budgets=unavailable";
  try {
    const u = await guard.usage();
    budgets = `x=${u.x.join("/")} xGlobal=${u.xGlobal.join("/")} grok=${u.grok.join("/")} grokGlobal=${u.grokGlobal.join("/")}`;
  } catch {}
  console.log(
    `[reports] refresh city=${city.id} status=${res.status} level=${res.level ?? "?"} xRead=${res.xRead} grokAnalysed=${res.grokAnalysed} cachedSkips=${res.cachedSkips} ${budgets} store=${store.kind}`,
  );
  return res;
}

/** What to serve right now (cheap reads only). Throws when the store is unreachable. */
export async function readServed(city: ReportsCity, store: SpendStore) {
  const [p, level, backoff] = await store.mget([key(city.id, "payload"), key(city.id, "level"), key(city.id, "backoff")]);
  return {
    payload: parse<ReportsPayload>(p),
    level: level === "active" || level === "watch" || level === "quiet" ? (level as Level) : null,
    backoff: !!backoff,
  };
}
