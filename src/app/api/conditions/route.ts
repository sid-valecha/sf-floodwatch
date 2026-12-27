import { after, connection } from "next/server";
import { getConditions } from "@/lib/conditions/fetch";
import { fetchChpFlooding } from "@/lib/conditions/chp";
import { parseCity } from "@/lib/cities";
import { serveConditions } from "@/lib/serve/conditions";

export async function GET(req: Request) {
  await connection(); // opt out of prerendering: always dynamic
  const city = parseCity(new URL(req.url).searchParams.get("city"));
  if (!city) return Response.json({ error: "unknown city" }, { status: 400 });
  const data = await serveConditions(city, {
    now: Date.now,
    schedule: (fn) => after(fn),
    getConditions: (c) => getConditions(c),
    fetchChp: (c) => fetchChpFlooding(c),
  });
  return Response.json(data);
}
