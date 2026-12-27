import { after, connection } from "next/server";
import news from "../../../../data/news.seed.json";
import curated from "../../../../data/curated.seed.json";
import snapshot from "../../../../data/reports.snapshot.json";
import { hasKeys, getStore, refreshReports } from "@/lib/reports/pipeline";
import { paidCities } from "@/lib/reports/cities";
import { BACKOFF_NOTE, QUIET_NOTE, readServed } from "@/lib/spend/refresh";
import { parseCity, getCity, type CityId } from "@/lib/cities";
import { emptyReportsPayload, kickRefresh } from "@/lib/serve/reports";
import type { Report, ReportsPayload } from "@/lib/types";

export const maxDuration = 60; // the refresh aborts at PIPELINE_DEADLINE_MS (50 s)

function snapshotPayload(note?: string): ReportsPayload {
  const s = snapshot as unknown as ReportsPayload;
  return { ...s, mode: "snapshot", note: note ?? s.note };
}

/** Starts a guarded refresh check in the background. It decides itself whether anything paid may happen. */
function kick(city: ReturnType<typeof paidCities>[number]) {
  const p = kickRefresh(city.id, () =>
    refreshReports(city).catch((e) => console.error(`[reports] refresh crashed: ${(e as Error).message.slice(0, 200)}`)),
  );
  if (p) after(p);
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

export async function GET(req: Request) {
  await connection(); // never prerender: this route reads live upstreams
  const cityId: CityId | null = parseCity(new URL(req.url).searchParams.get("city"));
  if (!cityId) return Response.json({ error: "unknown city" }, { status: 400 });
  const sf = cityId === "sf";
  // The snapshot, news seed and curated pins are San Francisco data: only SF may ever serve them.
  const fallback = (note?: string) =>
    Response.json(sf ? withNews(snapshotPayload(note)) : emptyReportsPayload(note ?? getCity(cityId).reportsNote, Date.now()));
  // Not on for this city: say so plainly instead of repeating a generic "paused" message.
  const paused = (note: string) => fallback(sf ? note : getCity(cityId).reportsNote);

  if (process.env.ENABLE_PAID_REPORTS !== "true") return paused("Live X reports are paused.");
  if (!hasKeys()) return sf ? fallback() : paused("");
  const city = paidCities(process.env).find((c) => c.id === cityId); // PAID_CITIES defaults to sf: LA spends nothing unless listed
  if (!city) return paused("Live X reports are paused.");

  // Serve whatever the shared store holds; never wait on a refresh.
  let served: Awaited<ReturnType<typeof readServed>> | null = null;
  try {
    served = await readServed(city, getStore());
  } catch (e) {
    console.error(`[reports] store unreachable, no paid calls: ${(e as Error).message.slice(0, 120)}`);
    return fallback(BACKOFF_NOTE);
  }
  kick(city);
  const liveOr = (p: ReportsPayload) => Response.json(sf ? withNews(p) : p);
  if (served.payload) {
    const note = served.payload.note ?? (served.level === "quiet" ? QUIET_NOTE : served.backoff ? BACKOFF_NOTE : undefined);
    return liveOr(note ? { ...served.payload, note } : served.payload);
  }
  if (served.backoff) return fallback(BACKOFF_NOTE);
  if (served.level === "quiet") return fallback(QUIET_NOTE);
  return fallback(sf ? "Live reports are loading; showing the last snapshot." : "Live reports are loading.");
}
