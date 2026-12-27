import { after, connection } from "next/server";
import news from "../../../../data/news.seed.json";
import curated from "../../../../data/curated.seed.json";
import snapshot from "../../../../data/reports.snapshot.json";
import { hasKeys, getStore, refreshReports } from "@/lib/reports/pipeline";
import { paidCities } from "@/lib/reports/cities";
import { BACKOFF_NOTE, QUIET_NOTE, readServed } from "@/lib/spend/refresh";
import type { Report, ReportsPayload } from "@/lib/types";

export const maxDuration = 60; // the refresh aborts at PIPELINE_DEADLINE_MS (50 s)

const KICK_EVERY_MS = 20_000; // per instance: at most one refresh check per 20 s; the real pacing is shared in the store
let lastKick = 0;
let inflight: Promise<unknown> | null = null;

function snapshotPayload(note?: string): ReportsPayload {
  const s = snapshot as unknown as ReportsPayload;
  return { ...s, mode: "snapshot", note: note ?? s.note };
}

/** Starts a guarded refresh check in the background. It decides itself whether anything paid may happen. */
function kick(city: ReturnType<typeof paidCities>[number]) {
  const t = Date.now();
  if (inflight || t - lastKick < KICK_EVERY_MS) return;
  lastKick = t;
  inflight = refreshReports(city)
    .catch((e) => console.error(`[reports] refresh crashed: ${(e as Error).message.slice(0, 200)}`))
    .finally(() => {
      inflight = null;
    });
  after(inflight);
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
  const city = paidCities(process.env)[0]; // sf is the only city; PAID_CITIES must list it
  if (!city) return Response.json(withNews(snapshotPayload("Live X reports are paused.")));

  // Serve whatever the shared store holds; never wait on a refresh.
  let served: Awaited<ReturnType<typeof readServed>> | null = null;
  try {
    served = await readServed(city, getStore());
  } catch (e) {
    console.error(`[reports] store unreachable, no paid calls: ${(e as Error).message.slice(0, 120)}`);
    return Response.json(withNews(snapshotPayload(BACKOFF_NOTE)));
  }
  kick(city);
  if (served.payload) {
    const note = served.payload.note ?? (served.level === "quiet" ? QUIET_NOTE : served.backoff ? BACKOFF_NOTE : undefined);
    return Response.json(withNews(note ? { ...served.payload, note } : served.payload));
  }
  if (served.backoff) return Response.json(withNews(snapshotPayload(BACKOFF_NOTE)));
  if (served.level === "quiet") return Response.json(withNews(snapshotPayload(QUIET_NOTE)));
  return Response.json(withNews(snapshotPayload("Live reports are loading; showing the last snapshot.")));
}
