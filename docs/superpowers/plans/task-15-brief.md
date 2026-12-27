# Task 15: Spending guard for X and Grok (blocks any second city)
Owns: `src/lib/reports/{sources,extract,pipeline}.ts`, new `src/lib/reports/cities.ts`, new `src/lib/spend/*`, `src/app/api/reports/route.ts`, and `scripts/snapshot.ts` only if signatures force it.

## Problem today
- Budget, cache and backoff live in memory per server instance, so N instances spend N times the cap.
- Every 10-min refresh re-reads the same 6 h window from X and sends EVERY post to Grok again, including rejected ones.
- Grok usage has no cap; a failed vision batch is retried as text (a second paid call).
- Refreshes run at the same rate in dry weather as in a storm.

## Build
1. `src/lib/spend/store.ts`: small `SpendStore` interface, two implementations.
   - `RedisStore`: Upstash REST through plain `fetch` (POST a command array to the base URL, `/pipeline` for several; Bearer token). Accept `KV_REST_API_URL`+`KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL`+`UPSTASH_REDIS_REST_TOKEN`. 2 s timeout.
   - `MemoryStore`: same semantics, per instance.
   - `shared: boolean` tells callers which one they have.
2. `src/lib/spend/policy.ts` (pure, tested). One constants block at the top:
   - X posts read per PT day: 1000 global, 500 per city. Grok posts analysed per PT day: 600 global, 300 per city.
   - Per refresh: at most 25 X posts and 15 newly analysed posts (newest first).
   - Refresh interval by storm level: `active` 10 min, `watch` 30 min, `quiet` = no paid calls.
   - Level comes from NWS alert event names at the city point: Flood/Flash Flood/Coastal Flood Warning or Flood/Coastal Flood Advisory = active; Flood/Flash Flood/Coastal Flood Watch = watch; otherwise quiet. NWS lookup failed = watch, never active.
   - When 80% of the city or global budget is used, double the interval.
3. Reserve before spending. Before a paid call, atomically reserve the maximum it can use against BOTH city and global counters; refuse if either would go over. Refund the unused part after a SUCCESSFUL response. On timeout or error keep the reservation: we may have been billed. In Redis this must be one atomic Lua EVAL over both counters. Day keys expire after 48 h.
4. Fail closed. Redis configured but unreachable: no paid calls. Redis not configured: `MemoryStore` allowed for `sf` only, all daily caps cut to one third; every other city gets no paid calls.
5. One refresh per city across instances: Redis lock (SET NX EX 70, delete only if you own the token). Store the finished payload in Redis so every instance serves the same result. Failure backoff is shared too.
6. Analyse each post once: cache the Grok result per city + post id for 24 h, INCLUDING rejected posts. Only unseen posts go to Grok. Posts whose batch failed are not cached, but get at most 2 attempts in total. Count the text-only retry against the Grok budget.
7. Use `since_id` (newest id seen, shared) on X so already-read posts are not bought again; fall back to the 6 h `start_time` when there is none or it is older than 6 h. The live set = accepted results from the last 6 h, merged; do not lose earlier reports. `since_id` advances only after the posts are stored, and posts over the per-refresh analysis limit are picked up next refresh.
8. The Grok `x_search` fallback has no readable post cap: allow it only at level `active`, at most once per hour per city, and reserve 20 from the Grok budget.
9. Parameterise by city, no UI work: `ReportsCity = { id, name, query, nwsPoint, neighborhoods, ... }` passed into sources/extract/pipeline, with `sf` the only entry. SF's prompt and query stay the same apart from limits. All store keys include the city id.
10. Route: keep `ENABLE_PAID_REPORTS === "true"` as master switch; add `PAID_CITIES` (comma list, default `sf`). Never block a request on a refresh (keep `after()`). When quiet, over budget or paused, serve the last good payload with an honest `note`; keep the news/curated merge.
11. One log line per refresh: city, level, X posts read, Grok posts analysed, cached skips, both budgets used/limit, store kind.

## Tests (inject fetch and clock)
- two concurrent refreshers buy once
- global cap blocks city B after city A used it
- refund on success, no refund on timeout
- a rejected post is never re-sent
- quiet makes zero paid calls
- Redis down makes zero paid calls
- no Redis + non-sf city makes zero paid calls
- PT day rollover
- earlier reports survive an incremental refresh
- since_id not advanced on store failure
