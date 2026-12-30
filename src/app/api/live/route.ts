import { after, connection } from "next/server";
import { getServerCity } from "@/lib/cities/server";
import { regionAt } from "@/lib/cities/region-lookup";
import { fetchChpFlooding, newestPerPlace } from "@/lib/conditions/chp";
import { fetchGauges } from "@/lib/conditions/gauges";
import { cdnCache } from "@/lib/serve/headers";
import { serveLive } from "@/lib/serve/live";

export const maxDuration = 40;

export async function GET() {
  await connection(); // always dynamic
  const data = await serveLive({
    now: Date.now,
    schedule: (fn) => after(fn),
    // The CHP box is a rectangle: drop anything outside the nine counties.
    fetchChp: async () =>
      newestPerPlace(
        (await fetchChpFlooding(getServerCity("bay"))).flatMap((i) => {
          const region = regionAt(i.lng, i.lat);
          return region ? [{ ...i, region }] : [];
        }),
      ),
    fetchGauges: () => fetchGauges(regionAt),
  });
  return Response.json(data, data.failed.length ? undefined : { headers: cdnCache(20) });
}
