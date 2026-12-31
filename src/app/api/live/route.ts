import { after, connection } from "next/server";
import { getServerCity } from "@/lib/cities/server";
import { regionAt } from "@/lib/cities/region-lookup";
import { fetchChpFlooding, loadNeighborhoods, newestPerPlace } from "@/lib/conditions/chp";
import { fetchClosures } from "@/lib/conditions/caltrans";
import { fetchGauges } from "@/lib/conditions/gauges";
import { fetch311 } from "@/lib/conditions/open311";
import { findNeighborhood } from "@/lib/geo";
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
    fetchClosures: async () => {
      const outlines = await loadNeighborhoods("bay");
      return (await fetchClosures(Date.now(), (lng, lat) => findNeighborhood(lng, lat, outlines))).flatMap((i) => {
        const region = regionAt(i.lng, i.lat);
        return region ? [{ ...i, region }] : [];
      });
    },
    fetchGauges: () => fetchGauges(regionAt),
    fetchCalls: async () => {
      const outlines = await loadNeighborhoods("bay");
      if (!outlines.length) throw new Error("neighborhoods unavailable"); // not the same as "no calls"
      return fetch311(getServerCity("sf").open311!, Date.now(), (lng, lat) => findNeighborhood(lng, lat, outlines));
    },
  });
  return Response.json(data, { headers: cdnCache(data.failed.length ? 5 : 20) });
}
