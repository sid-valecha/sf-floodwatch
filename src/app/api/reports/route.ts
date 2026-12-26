import { after, connection } from "next/server";
import news from "../../../../data/news.seed.json";
import curated from "../../../../data/curated.seed.json";
import snapshot from "../../../../data/reports.snapshot.json";
import { hasKeys, runPipeline } from "@/lib/reports/pipeline";
import { BudgetExceededError } from "@/lib/reports/sources";
import type { Report, ReportsPayload } from "@/lib/types";

export const maxDuration = 60; // runPipeline aborts at PIPELINE_DEADLINE_MS (50 s)

const TTL_MS = 10 * 60_000;
const FAILURE_BACKOFF_MS = 10 * 60_000; // after a failed refresh, no upstream calls for 10 min

// In-memory cache (per server instance) + one in-flight refresh shared by all requests.
let cache: { payload: ReportsPayload; at: number } | null = null;
let inflight: Promise<ReportsPayload | null> | null = null;
let lastFailureAt = 0;
const inBackoff = () => Date.now() - lastFailureAt < FAILURE_BACKOFF_MS;
const BACKOFF_NOTE = "Live reports are temporarily unavailable; showing the last snapshot.";

function snapshotPayload(note?: string): ReportsPayload {
  const s = snapshot as unknown as ReportsPayload;
  return { ...s, mode: "snapshot", note: note ?? s.note };
}

function refresh(): Promise<ReportsPayload | null> {
  if (inflight) return inflight;
  if (inBackoff()) return Promise.resolve(null);
  inflight = runPipeline()
    .then((r) => {
      const payload: ReportsPayload = { reports: r.reports, mode: "live", fetchedAt: new Date().toISOString() };
      cache = { payload, at: Date.now() };
      return payload;
    })
    .catch((e) => {
      const budget = e instanceof BudgetExceededError;
      console.error(`[reports] refresh failed${budget ? " (budget)" : ""}: ${(e as Error).message.slice(0, 200)}`);
      // Back off: no upstream calls for 10 min; serve the cache (or the snapshot) meanwhile.
      lastFailureAt = Date.now();
      return null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function withNews(p: ReportsPayload): ReportsPayload {
  // Curated pins win over live reports with the same id or post URL (they have the precise location).
  const pinned = curated as unknown as Report[];
  const pinIds = new Set(pinned.map((r) => r.id));
  const pinUrls = new Set(pinned.map((r) => r.url));
  const live = p.reports.filter((r) => !pinIds.has(r.id) && !pinUrls.has(r.url));
  const seenIds = new Set(live.map((r) => r.id));
  const seenUrls = new Set(live.map((r) => r.url));
  const extra = [...(news as unknown as Report[]), ...pinned].filter((r) => {
    if (seenIds.has(r.id) || seenUrls.has(r.url)) return false;
    seenIds.add(r.id);
    seenUrls.add(r.url);
    return true;
  });
  return { ...p, reports: [...live, ...extra] };
}

export async function GET() {
  await connection(); // never prerender: this route reads live upstreams
  if (process.env.ENABLE_PAID_REPORTS !== "true") {
    return Response.json(withNews(snapshotPayload("Live X reports are paused.")));
  }
  if (!hasKeys()) return Response.json(withNews(snapshotPayload()));

  if (cache) {
    if (Date.now() - cache.at > TTL_MS && !inBackoff()) after(refresh()); // stale-while-revalidate
    return Response.json(withNews(cache.payload));
  }

  if (inBackoff()) {
    console.log("[reports] in failure backoff: serving snapshot, no upstream calls");
    return Response.json(withNews(snapshotPayload(BACKOFF_NOTE)));
  }

  // Cold: serve the snapshot IMMEDIATELY and refresh in the background (the client re-polls ~20 s
  // after a snapshot response). refresh() de-duplicates via `inflight`; the pipeline has its own 50 s deadline.
  after(refresh());
  return Response.json(withNews(snapshotPayload("Live reports are loading; showing the last snapshot.")));
}
