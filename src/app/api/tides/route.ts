import { connection } from "next/server";
import { parseCity } from "@/lib/cities";
import { cdnCache } from "@/lib/serve/headers";
import { serveTides } from "@/lib/serve/tides";

export async function GET(req: Request) {
  await connection(); // always dynamic
  const city = parseCity(new URL(req.url).searchParams.get("city"));
  if (!city) return Response.json({ error: "unknown city" }, { status: 400 });
  const data = await serveTides(city, {
    now: Date.now,
    today: () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }).replaceAll("-", ""),
  });
  return Response.json(data, data.failed || data.surge !== "ok" ? undefined : { headers: cdnCache(60) });
}
