import { after, connection } from "next/server";
import { getConditions } from "@/lib/conditions/fetch";
import { parseCity } from "@/lib/cities";
import { serveConditions } from "@/lib/serve/conditions";
import { cdnCache } from "@/lib/serve/headers";

export async function GET(req: Request) {
  await connection(); // opt out of prerendering: always dynamic
  const city = parseCity(new URL(req.url).searchParams.get("city"));
  if (!city) return Response.json({ error: "unknown city" }, { status: 400 });
  const data = await serveConditions(city, {
    now: Date.now,
    schedule: (fn) => after(fn),
    getConditions: (c) => getConditions(c),
    fetchChp: async () => [], // road incidents for the whole Bay come from /api/live
  });
  return Response.json(data, data.failed.length ? undefined : { headers: cdnCache(30) });
}
