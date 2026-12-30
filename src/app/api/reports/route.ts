import { after, connection } from "next/server";
import incidents from "../../../../data/bay/incidents.json";
import { hasKeys, getStore, refreshReports } from "@/lib/reports/pipeline";
import { paidCities } from "@/lib/reports/cities";
import { BACKOFF_NOTE, QUIET_NOTE, readServed } from "@/lib/spend/refresh";
import { getCity, parseCity } from "@/lib/cities";
import { cdnCache } from "@/lib/serve/headers";
import { emptyReportsPayload, kickRefresh, refreshMayBeDue } from "@/lib/serve/reports";
import type { Report, ReportsPayload } from "@/lib/types";

export const maxDuration = 60; // the refresh aborts at PIPELINE_DEADLINE_MS (50 s)

const FEED = "bay"; // one feed for the whole Bay; the client splits it by region
const PAUSED_NOTE = "Live X reports are paused.";

/** Starts a guarded refresh check in the background. It decides itself whether anything paid may happen. */
function kick(city: ReturnType<typeof paidCities>[number]) {
  const p = kickRefresh(city.id, () =>
    refreshReports(city).catch((e) => console.error(`[reports] refresh crashed: ${(e as Error).message.slice(0, 200)}`)),
  );
  if (p) after(p);
}

/** Adds hand-checked news incidents. The client hides each one 24 h after it happened. */
function withNews(p: ReportsPayload): Response {
  const urls = new Set(p.reports.map((r) => r.url));
  const extra = (incidents as unknown as Report[]).filter((r) => r.source === "news" && !urls.has(r.url));
  return Response.json({ ...p, reports: [...p.reports, ...extra] }, { headers: cdnCache(15) });
}

export async function GET(req: Request) {
  await connection(); // never prerender: this route reads live upstreams
  // Odd query strings would dodge the CDN copy and wake extra servers, each with its own spending counter.
  if ([...new URL(req.url).searchParams.keys()].some((k) => k !== "city")) return Response.json({ error: "unknown parameter" }, { status: 400 });
  if (!parseCity(new URL(req.url).searchParams.get("city"))) return Response.json({ error: "unknown city" }, { status: 400 });
  const fallback = (note: string) => withNews(emptyReportsPayload(note, Date.now()));

  if (process.env.ENABLE_PAID_REPORTS !== "true" || !hasKeys()) return fallback(PAUSED_NOTE);
  const city = paidCities(process.env).find((c) => c.id === FEED);
  if (!city) return fallback(PAUSED_NOTE);

  // Serve whatever the shared store holds; never wait on a refresh.
  let served: Awaited<ReturnType<typeof readServed>> | null = null;
  try {
    served = await readServed(city, getStore());
  } catch (e) {
    console.error(`[reports] store unreachable, no paid calls: ${(e as Error).message.slice(0, 120)}`);
    return fallback(BACKOFF_NOTE);
  }
  if (refreshMayBeDue(served, Date.now())) kick(city);
  if (served.payload) {
    const note = served.payload.note ?? (served.level === "quiet" ? QUIET_NOTE : served.backoff ? BACKOFF_NOTE : undefined);
    return withNews(note ? { ...served.payload, note } : served.payload);
  }
  if (served.backoff) return fallback(BACKOFF_NOTE);
  if (served.level === "quiet") return fallback(QUIET_NOTE);
  return fallback(getCity(FEED).reportsNote);
}
