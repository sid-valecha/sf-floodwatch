import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { POLICY, dailyCaps, levelFromEvents, mayCitySpend, ptDay, refreshIntervalMs } from "./policy.ts";
// @ts-expect-error TS5097
import { MemoryStore, RedisStore, storeFromEnv, type SpendStore } from "./store.ts";
// @ts-expect-error TS5097
import { makeGuard } from "./guard.ts";
// @ts-expect-error TS5097
import { key, refreshCity, usableSinceId, type PlacedItem, type RefreshDeps } from "./refresh.ts";
import type { Report, ReportsPayload } from "../types";
import type { ReportsCity } from "../reports/sources";

// ---------- fixtures ----------
const T0 = Date.UTC(2026, 11, 27, 18, 0, 0); // 10:00 PST
const EPOCH = 1288834974657;
const mkId = (ms: number, seq = 0) => String((BigInt(ms - EPOCH) << BigInt(22)) + BigInt(seq));
const city = (id: string): ReportsCity => ({ id, name: id === "sf" ? "San Francisco" : id.toUpperCase(), query: "flood", nwsPoint: "1,2", neighborhoods: ["Mission", "SoMa"] });
const SF = city("sf");

interface World {
  now: number;
  events: string[] | "fail";
  xPosts: { id: string; ms: number }[];
  xFail: boolean;
  xCalls: URL[];
  xaiCalls: { posts: string[]; vision: boolean; search: boolean }[];
  failVision: boolean;
  failText: boolean;
  notFlooding: Set<string>;
  nwsCalls: number;
}
const world = (o: Partial<World> = {}): World => ({
  now: T0, events: ["Flash Flood Warning"], xPosts: [], xFail: false, xCalls: [], xaiCalls: [], failVision: false, failText: false, notFlooding: new Set(), nwsCalls: 0, ...o,
});

function fakeFetch(w: World): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (url.host === "api.weather.gov") {
      w.nwsCalls++;
      if (w.events === "fail") return new Response("no", { status: 500 });
      return json({ features: w.events.map((event) => ({ properties: { event } })) });
    }
    if (url.host === "api.x.com") {
      w.xCalls.push(url);
      if (w.xFail) throw new DOMException("timeout", "TimeoutError");
      const since = url.searchParams.get("since_id");
      const data = w.xPosts
        .filter((p) => !since || BigInt(p.id) > BigInt(since))
        .map((p) => ({ id: p.id, text: `flood ${p.id}`, created_at: new Date(p.ms).toISOString(), author_id: "u1", attachments: { media_keys: [`m${p.id}`] } }));
      const media = data.map((d) => ({ media_key: `m${d.id}`, type: "photo", url: "https://pbs.twimg.com/media/x.jpg" }));
      return json({ data, includes: { users: [{ id: "u1", username: "alice" }], media } });
    }
    if (url.host === "api.x.ai") {
      const body = JSON.parse(String(init?.body));
      if (body.tools) {
        w.xaiCalls.push({ posts: [], vision: false, search: true });
        const id = mkId(w.now - 60_000, 7);
        return json({ output: [{ type: "message", content: [{ type: "output_text", text: `https://x.com/bob/status/${id} | ${new Date(w.now - 60_000).toISOString()} | flooding on Mission | none` }] }] });
      }
      const texts: string[] = body.input[0].content.filter((c: { type: string }) => c.type === "input_text").map((c: { text: string }) => c.text);
      const ids = texts.map((t) => t.match(/post_id=(\d+)/)?.[1]).filter((x): x is string => !!x);
      const vision = body.input[0].content.some((c: { type: string }) => c.type === "input_image");
      const hasPhotoMarker = texts.some((t) => t.includes("(photo follows)"));
      w.xaiCalls.push({ posts: ids, vision: vision || hasPhotoMarker, search: false });
      const isVisionCall = hasPhotoMarker;
      if ((isVisionCall && w.failVision) || (!isVisionCall && w.failText)) return new Response("boom", { status: 500 });
      const items = ids.map((id) => ({
        post_id: id, neighborhood: "Mission", cross_street: null, location_evidence: "text", severity: "med", summary: "water", is_firsthand: true,
        is_flooding: !w.notFlooding.has(id), confidence: 0.9, incident_key: `k-${id}`,
      }));
      return json({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }] });
    }
    throw new Error(`unexpected fetch ${url.href}`);
  }) as typeof fetch;
}

const post = (ms: number, seq = 0) => ({ id: mkId(ms, seq), ms });

// Real-looking placement without geocoding: accepted = is_flooding with a neighborhood.
const place: RefreshDeps["place"] = async (_c, posts, items) => {
  const out: PlacedItem[] = [];
  for (const it of items) {
    const p = posts.find((x) => x.id === it.post_id)!;
    if (!it.is_flooding || !it.neighborhood) continue;
    const report: Report = {
      id: `x-${p.id}`, source: "x", url: p.url, createdAt: p.createdAt, summary: it.summary, severity: it.severity, neighborhood: it.neighborhood,
      crossStreet: null, locationEvidence: "text", confidence: it.confidence, isFirsthand: it.is_firsthand, lng: -122.4, lat: 37.7, approximate: true,
    };
    out.push({ report, incidentKey: it.incident_key });
  }
  return out;
};

function deps(w: World, store: SpendStore, o: Partial<RefreshDeps> = {}): RefreshDeps {
  return { store, now: () => w.now, fetchImpl: fakeFetch(w), xToken: "x-tok", xaiKey: "xai-key", place, ...o };
}
const shared = (w: World) => new MemoryStore(() => w.now, true);
const payloadOf = async (store: SpendStore, c = SF) => JSON.parse((await store.get(key(c.id, "payload")))!) as ReportsPayload;
const xUsed = async (store: SpendStore, w: World, c = SF) => (await makeGuard(store, c.id, () => w.now, () => "active").usage()).x[0];

// ---------- policy ----------
test("levels from NWS event names; failed lookup is watch, never active", () => {
  assert.equal(levelFromEvents(["Flash Flood Warning"]), "active");
  assert.equal(levelFromEvents(["Coastal Flood Advisory", "Wind Advisory"]), "watch");
  assert.equal(levelFromEvents(["Flood Warning"]), "active");
  assert.equal(levelFromEvents(["Coastal Flood Watch"]), "watch");
  assert.equal(levelFromEvents(["Flash Flood Watch"]), "watch");
  assert.equal(levelFromEvents(["High Wind Warning", "Dense Fog Advisory"]), "quiet");
  assert.equal(levelFromEvents([]), "quiet");
  assert.equal(levelFromEvents(null), "watch");
});

test("intervals: active 10 min, watch 30 min, quiet none, doubled at 80%", () => {
  assert.equal(refreshIntervalMs("active", [0.1]), 10 * 60_000);
  assert.equal(refreshIntervalMs("watch", [0.1]), 30 * 60_000);
  assert.equal(refreshIntervalMs("quiet", [0]), null);
  assert.equal(refreshIntervalMs("active", [0.1, 0.8]), 20 * 60_000);
  assert.equal(refreshIntervalMs("watch", [0.79, 0.95]), 60 * 60_000);
});

test("daily caps: shared 1000/500/600/300, unshared one third; only sf may spend unshared", () => {
  assert.deepEqual(dailyCaps(true), { xGlobal: 1000, xCity: 500, grokGlobal: 600, grokCity: 300 });
  assert.deepEqual(dailyCaps(false), { xGlobal: 333, xCity: 166, grokGlobal: 200, grokCity: 100 });
  assert.equal(mayCitySpend("sf", false), true);
  assert.equal(mayCitySpend("la", false), false);
  assert.equal(mayCitySpend("la", true), true);
});

test("PT day rollover happens at Pacific midnight, not UTC midnight", () => {
  assert.equal(ptDay(Date.UTC(2026, 11, 28, 7, 59, 0)), "2026-12-27");
  assert.equal(ptDay(Date.UTC(2026, 11, 28, 8, 0, 0)), "2026-12-28");
});

// ---------- guard ----------
test("PT day rollover resets the counters", async () => {
  const w = world({ now: Date.UTC(2026, 11, 28, 7, 59, 0) });
  const store = shared(w);
  const g = makeGuard(store, "sf", () => w.now, () => "active");
  assert.equal(await g.reserve("x", 500), true);
  assert.equal(await g.reserve("x", 1), false); // city cap
  w.now = Date.UTC(2026, 11, 28, 8, 0, 1);
  assert.equal(await g.reserve("x", 500), true); // new PT day
});

test("global cap blocks city B after city A used it", async () => {
  const w = world();
  const store = shared(w);
  const a = makeGuard(store, "a", () => w.now, () => "active");
  const b = makeGuard(store, "b", () => w.now, () => "active");
  const c = makeGuard(store, "c", () => w.now, () => "active");
  assert.equal(await a.reserve("x", 500), true);
  assert.equal(await b.reserve("x", 500), true);
  assert.equal(await c.reserve("x", 25), false); // global 1000 used; c's own city cap is untouched
  // and through the real refresh: city c reads nothing from X
  w.xPosts = [post(T0 - 60_000)];
  const r = await refreshCity(city("c"), deps(w, store));
  assert.equal(w.xCalls.length, 0);
  assert.equal(r.budgetHit, true);
});

test("reserve is all-or-nothing across both counters", async () => {
  const w = world();
  const store = shared(w);
  const a = makeGuard(store, "a", () => w.now, () => "active");
  assert.equal(await a.reserve("grok", 300), true);
  const b = makeGuard(store, "b", () => w.now, () => "active");
  assert.equal(await b.reserve("grok", 301), false); // over city cap: global must not move
  assert.equal(await b.reserve("grok", 300), true); // global 600 exactly
  assert.equal((await b.usage()).grokGlobal[0], 600);
});

// ---------- refresh ----------
test("two concurrent refreshers buy once", async () => {
  const w = world({ xPosts: [post(T0 - 60_000, 1), post(T0 - 120_000, 2)] });
  const store = shared(w);
  const [a, b] = await Promise.all([refreshCity(SF, deps(w, store)), refreshCity(SF, deps(w, store))]);
  assert.equal(w.xCalls.length, 1);
  assert.equal(w.xaiCalls.filter((c) => !c.search).length, 1);
  assert.deepEqual([a.status, b.status].sort(), ["locked", "refreshed"]);
  assert.equal((await payloadOf(store)).reports.length, 2);
  // the lock is released by its owner, and the interval then blocks a third buyer
  assert.equal(await store.get(key("sf", "lock")), null);
  const c = await refreshCity(SF, deps(w, store));
  assert.equal(c.status, "fresh");
  assert.equal(w.xCalls.length, 1);
});

test("refund on success, no refund on timeout", async () => {
  const w = world({ xPosts: [post(T0 - 60_000, 1), post(T0 - 90_000, 2), post(T0 - 120_000, 3)] });
  const ok = shared(w);
  await refreshCity(SF, deps(w, ok));
  assert.equal(await xUsed(ok, w), 3); // reserved 25, 22 refunded
  const w2 = world({ xFail: true, events: ["Flood Watch"] }); // watch: no x_search fallback either
  const bad = shared(w2);
  const r = await refreshCity(SF, deps(w2, bad));
  assert.equal(w2.xCalls.length, 1);
  assert.equal(await xUsed(bad, w2), 25); // kept: we may have been billed
  assert.equal(w2.xaiCalls.length, 0);
  assert.equal(r.xRead, 0);
});

test("a rejected post is never re-sent to Grok", async () => {
  const p = post(T0 - 60_000, 1);
  const w = world({ xPosts: [p], notFlooding: new Set([p.id]) });
  const store = shared(w);
  await refreshCity(SF, deps(w, store));
  assert.deepEqual(w.xaiCalls.map((c) => c.posts), [[p.id]]);
  w.now += 11 * 60_000;
  w.xPosts = [p, post(w.now - 5000, 2)]; // X hands the same post back, plus one new one
  w.xCalls.length = 0;
  await store.set(key("sf", "since"), "", 10); // lose since_id: X re-serves the old post via the 12 h window
  const r = await refreshCity(SF, deps(w, store));
  assert.equal(r.cachedSkips, 1);
  const sent = w.xaiCalls.flatMap((c) => c.posts);
  assert.equal(sent.filter((id) => id === p.id).length, 1);
  assert.equal(sent.length, 2);
});

test("only the 25 newest unseen posts are analysed per refresh; the rest wait", async () => {
  const posts = Array.from({ length: 30 }, (_, i) => post(T0 - (i + 1) * 60_000, i));
  const w = world({ xPosts: posts });
  const store = shared(w);
  const r = await refreshCity(SF, deps(w, store));
  assert.equal(r.grokAnalysed, 25);
  const sent = new Set(w.xaiCalls.flatMap((c) => c.posts));
  assert.ok(sent.has(posts[0].id) && !sent.has(posts[29].id));
  w.now += 11 * 60_000;
  w.xPosts = [];
  const r2 = await refreshCity(SF, deps(w, store));
  assert.equal(r2.grokAnalysed, 5); // the leftover 5, picked up next refresh
  assert.equal(new Set(w.xaiCalls.flatMap((c) => c.posts)).size, 30);
});

test("extra searches each keep their own place, and read more after a gap", async () => {
  const two = { ...SF, extraQueries: ["agencies"], catchUpPosts: 75 };
  const w = world({ xPosts: [post(T0 - 60_000)] });
  const store = shared(w);
  await refreshCity(two, deps(w, store));
  assert.deepEqual(w.xCalls.map((u) => u.searchParams.get("query") === "agencies"), [false, true]);
  assert.deepEqual(w.xCalls.map((u) => u.searchParams.get("max_results")), ["75", "75"], "first run has a gap to fill");
  assert.ok((await store.get(key("sf", "since"))) && (await store.get(key("sf", "since1"))));
  w.now += 11 * 60_000;
  await refreshCity(two, deps(w, store));
  assert.deepEqual(w.xCalls.slice(2).map((u) => u.searchParams.get("max_results")), ["25", "25"]);
  assert.ok(w.xCalls.slice(2).every((u) => u.searchParams.get("since_id")));
  assert.equal(await xUsed(store, w), 2, "unused reservations are refunded");
});

test("quiet makes zero paid calls", async () => {
  const w = world({ events: ["High Wind Warning"], xPosts: [post(T0 - 60_000)] });
  const store = shared(w);
  const r = await refreshCity(SF, deps(w, store));
  assert.equal(r.status, "quiet");
  assert.equal(w.xCalls.length + w.xaiCalls.length, 0);
});

test("NWS lookup failure is watch: paid refresh allowed but no x_search fallback", async () => {
  const w = world({ events: "fail", xFail: true });
  const store = shared(w);
  const r = await refreshCity(SF, deps(w, store));
  assert.equal(r.level, "watch");
  assert.equal(w.xaiCalls.length, 0);
});

test("Redis down makes zero paid calls", async () => {
  const w = world({ xPosts: [post(T0 - 60_000)] });
  const calls: string[] = [];
  const down = (async (u: string) => {
    calls.push(String(u));
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  const store = new RedisStore("https://redis.example", "tok", down);
  const r = await refreshCity(SF, deps(w, store));
  assert.equal(r.status, "error");
  assert.equal(w.xCalls.length + w.xaiCalls.length, 0);
  assert.ok(calls.length > 0);
});

test("half-configured Redis env fails closed instead of using memory", () => {
  assert.equal(storeFromEnv({ KV_REST_API_URL: "https://r.example" }).kind, "redis");
  assert.equal(storeFromEnv({ UPSTASH_REDIS_REST_URL: "https://r.example", UPSTASH_REDIS_REST_TOKEN: "t" }).kind, "redis");
  assert.equal(storeFromEnv({}).kind, "memory");
});

test("no Redis + non-sf city makes zero paid calls; sf works on one third caps", async () => {
  const w = world({ xPosts: [post(T0 - 60_000)] });
  const mem = new MemoryStore(() => w.now);
  const la = await refreshCity(city("la"), deps(w, mem));
  assert.equal(la.status, "no-store");
  assert.equal(w.xCalls.length + w.xaiCalls.length, 0);
  const sf = await refreshCity(SF, deps(w, mem));
  assert.equal(sf.status, "refreshed");
  assert.equal(w.xCalls.length, 1);
  const g = makeGuard(mem, "sf", () => w.now, () => "active");
  assert.equal((await g.usage()).x[1], 166);
});

test("earlier reports survive an incremental refresh", async () => {
  const a = post(T0 - 30 * 60_000, 1);
  const w = world({ xPosts: [a] });
  const store = shared(w);
  await refreshCity(SF, deps(w, store));
  assert.deepEqual((await payloadOf(store)).reports.map((r) => r.id), [`x-${a.id}`]);
  w.now += 11 * 60_000;
  const b = post(w.now - 60_000, 2);
  w.xPosts = [a, b];
  await refreshCity(SF, deps(w, store));
  const ids = (await payloadOf(store)).reports.map((r) => r.id).sort();
  assert.deepEqual(ids, [`x-${a.id}`, `x-${b.id}`].sort());
  // the second X call used since_id, not the 12 h window
  assert.equal(w.xCalls[1].searchParams.get("since_id"), a.id);
  assert.equal(w.xCalls[1].searchParams.get("start_time"), null);
  assert.equal(w.xCalls[0].searchParams.get("since_id"), null);
  assert.ok(w.xCalls[0].searchParams.get("start_time"));
  assert.equal(w.xCalls[0].searchParams.get("max_results"), "25");
});

test("reports older than 12 h drop out of the live set", async () => {
  const a = post(T0 - 60_000, 1);
  const w = world({ xPosts: [a] });
  const store = shared(w);
  await refreshCity(SF, deps(w, store));
  w.now += 13 * 3600_000;
  w.events = ["Flood Warning"];
  await store.set(key("sf", "level"), "active", 60);
  w.xPosts = [];
  await refreshCity(SF, deps(w, store));
  assert.equal((await payloadOf(store)).reports.length, 0);
});

test("since_id is not advanced when the store fails, and the fresh posts are not lost", async () => {
  const p = post(T0 - 60_000, 1);
  const w = world({ xPosts: [p] });
  const inner = shared(w);
  let failPending = true;
  const flaky: SpendStore = Object.create(inner, {
    set: {
      value: async (k: string, v: string, ttl: number) => {
        if (failPending && k === key("sf", "pending")) throw new Error("store write failed");
        return inner.set(k, v, ttl);
      },
    },
  });
  const r = await refreshCity(SF, deps(w, flaky));
  assert.equal(r.status, "error");
  assert.equal(await inner.get(key("sf", "since")), null);
  assert.equal(w.xaiCalls.length, 0);
  // backoff is shared: the next check does not re-buy
  w.now += 5 * 60_000;
  failPending = false;
  const again = await refreshCity(SF, deps(w, flaky));
  assert.equal(again.status, "backoff");
  assert.equal(w.xCalls.length, 1);
  // after the backoff, a healthy store advances since_id
  w.now += 11 * 60_000;
  await refreshCity(SF, deps(w, flaky));
  assert.equal(await inner.get(key("sf", "since")), p.id);
});

test("since_id older than 12 h falls back to start_time", () => {
  assert.equal(usableSinceId(mkId(T0 - 3600_000), T0), mkId(T0 - 3600_000));
  assert.equal(usableSinceId(mkId(T0 - 13 * 3600_000), T0), undefined);
  assert.equal(usableSinceId(null, T0), undefined);
  assert.equal(usableSinceId("abc", T0), undefined);
});

test("failed vision batch: text retry is reserved from the Grok budget; a post gets at most 2 attempts", async () => {
  const p = post(T0 - 60_000, 1);
  const w = world({ xPosts: [p], failVision: true });
  const store = shared(w);
  await refreshCity(SF, deps(w, store));
  assert.deepEqual(w.xaiCalls.map((c) => c.vision), [true, false]); // vision, then text
  const g = makeGuard(store, "sf", () => w.now, () => "active");
  assert.equal((await g.usage()).grok[0], 2); // 1 for vision (kept after failure) + 1 for the text retry
  assert.equal(JSON.parse((await store.get(key("sf", `post:${p.id}`)))!).state, "done");
  // text succeeded here; now make both fail on a different post: 1 attempt per refresh, 2 refreshes max
  const q = post(T0 - 30_000, 2);
  w.xPosts = [q];
  w.failText = true;
  const calls = () => w.xaiCalls.flatMap((c) => c.posts).filter((id) => id === q.id).length;
  for (let i = 0; i < 4; i++) {
    w.now += 11 * 60_000;
    w.xPosts = [q];
    await store.delIfEquals(key("sf", "backoff"), "1");
    await store.set(key("sf", "since"), "", 1);
    await refreshCity(SF, deps(w, store));
  }
  assert.equal(calls(), 4); // 2 attempts x (vision + text)
});

test("text retry is refused when the Grok budget is gone", async () => {
  const p = post(T0 - 60_000, 1);
  const w = world({ xPosts: [p], failVision: true });
  const store = shared(w);
  const g = makeGuard(store, "sf", () => w.now, () => "active");
  assert.equal(await g.reserve("grok", 299), true); // 1 left: vision uses it, text retry refused
  await refreshCity(SF, deps(w, store));
  assert.deepEqual(w.xaiCalls.map((c) => c.vision), [true]);
});

test("x_search fallback: active only, once an hour per city, reserves 20", async () => {
  const w = world({ xFail: true });
  const store = shared(w);
  await refreshCity(SF, deps(w, store));
  assert.equal(w.xaiCalls.filter((c) => c.search).length, 1);
  const g = makeGuard(store, "sf", () => w.now, () => "active");
  assert.ok((await g.usage()).grok[0] >= 20);
  w.now += 11 * 60_000;
  await store.delIfEquals(key("sf", "backoff"), "1");
  await refreshCity(SF, deps(w, store));
  assert.equal(w.xaiCalls.filter((c) => c.search).length, 1); // still inside the hour
  // no X token at all: also only through the same gate
  const w2 = world({ events: ["Flood Watch"] });
  await refreshCity(SF, deps(w2, shared(w2), { xToken: undefined }));
  assert.equal(w2.xaiCalls.length, 0);
});

test("X over budget never falls back to Grok x_search", async () => {
  const w = world();
  const store = shared(w);
  const g = makeGuard(store, "sf", () => w.now, () => "active");
  await g.reserve("x", 500);
  await refreshCity(SF, deps(w, store));
  assert.equal(w.xCalls.length, 0);
  assert.equal(w.xaiCalls.length, 0);
  assert.ok((await payloadOf(store)).note);
});

test("interval doubles at 80% of a budget", async () => {
  const w = world({ xPosts: [post(T0 - 60_000)] });
  const store = shared(w);
  await makeGuard(store, "sf", () => w.now, () => "active").reserve("x", 400); // 80% of 500
  await refreshCity(SF, deps(w, store));
  w.now += 11 * 60_000;
  assert.equal((await refreshCity(SF, deps(w, store))).status, "fresh"); // 10 min would have passed
  w.now += 10 * 60_000;
  assert.equal((await refreshCity(SF, deps(w, store))).status, "refreshed");
});

test("RedisStore sends Upstash REST commands: Bearer auth, array body, atomic EVAL over both counters", async () => {
  const seen: { url: string; auth: string; body: unknown[] }[] = [];
  const f = (async (u: string, init: RequestInit) => {
    seen.push({ url: u, auth: (init.headers as Record<string, string>).Authorization, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ result: 1 }));
  }) as unknown as typeof fetch;
  const s = new RedisStore("https://r.example/", "tok", f);
  assert.equal(await s.reserve({ cityKey: "c", globalKey: "g", cityLimit: 5, globalLimit: 9, amount: 2 }), true);
  assert.equal(seen[0].url, "https://r.example");
  assert.equal(seen[0].auth, "Bearer tok");
  assert.equal(seen[0].body[0], "EVAL");
  assert.deepEqual(seen[0].body.slice(2), [2, "c", "g", 2, 5, 9, POLICY.dayKeyTtlSec]);
  await s.delIfEquals("lock", "me");
  assert.deepEqual(seen[1].body.slice(2), [1, "lock", "me"]);
  await s.setNx("lock", "me", 70);
  assert.deepEqual(seen[2].body, ["SET", "lock", "me", "NX", "EX", 70]);
});

// ---------- priority: active flooding first ----------
test("watch cities stop at their share of the global budget; an active city can still use the rest", async () => {
  const w = world();
  const store = shared(w);
  const share = Math.floor(POLICY.xPostsPerDayGlobal * POLICY.watchGlobalShare);
  const watch = makeGuard(store, "a", () => w.now, () => "watch");
  assert.equal(await watch.reserve("x", share), true);
  assert.equal(await watch.reserve("x", 1), false);
  assert.equal(await makeGuard(store, "b", () => w.now, () => "watch").reserve("x", 1), false);
  assert.equal(await makeGuard(store, "c", () => w.now, () => "active").reserve("x", 500), true);
});

test("a watch city makes no paid calls once active cities have used past its share", async () => {
  const w = world({ events: ["Flood Watch"], xPosts: [post(T0 - 60_000)] });
  const store = shared(w);
  await makeGuard(store, "b", () => w.now, () => "active").reserve("x", 450);
  await refreshCity(city("la"), deps(w, store));
  assert.equal(w.xCalls.length, 0);
  assert.equal(w.xaiCalls.length, 0);
});

test("unknown level counts as watch and quiet gets nothing", async () => {
  const w = world();
  const store = shared(w);
  assert.equal(await makeGuard(store, "a", () => w.now, () => null).reserve("grok", 241), false);
  assert.equal(await makeGuard(store, "a", () => w.now, () => "quiet").reserve("grok", 1), false);
});
