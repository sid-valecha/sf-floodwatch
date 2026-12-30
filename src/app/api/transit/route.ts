import { after, connection } from "next/server";
import { fetchBart } from "@/lib/transit/bart";
import { pendingLabels } from "@/lib/transit/sources";
import { parseCity } from "@/lib/cities";
import { cdnCache } from "@/lib/serve/headers";
import { serveTransit } from "@/lib/serve/transit";

export async function GET(req: Request) {
  await connection(); // always dynamic
  const city = parseCity(new URL(req.url).searchParams.get("city"));
  if (!city) return Response.json({ error: "unknown city" }, { status: 400 });
  const payload = await serveTransit(city, {
    now: Date.now,
    schedule: (fn) => after(fn),
    fetchBart,
    pending: pendingLabels,
  });
  return Response.json(payload, payload.failed.length ? undefined : { headers: cdnCache(30) });
}
