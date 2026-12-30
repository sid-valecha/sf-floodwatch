// Per-city settings for the paid reports pipeline. A city also needs a shared (Redis) store before it can
// spend anything (see spend/policy.ts mayCitySpend). PAID_CITIES defaults to "bay", so LA spends nothing
// unless an operator adds it.
import centroids from "./centroids.json" with { type: "json" };
import laCentroids from "../../../data/la/centroids.json" with { type: "json" };
import bayCentroids from "../../../data/bay/centroids.json" with { type: "json" };
import bayAreas from "../../../data/bay/areas.json" with { type: "json" };
import laCity from "../../../data/la/city.json" with { type: "json" };
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getServerCity } from "../cities/server.ts";
import type { ReportsCity } from "./sources";

export const CITIES: Record<string, ReportsCity> = {
  // The whole Bay in one paid feed. X counts at most 512 characters per query.
  bay: {
    id: "bay",
    name: "the San Francisco Bay Area",
    query:
      '(flood OR flooding OR flooded OR "under water") ("Bay Area" OR "San Francisco" OR "San Jose" OR "San Mateo" OR "Redwood City" OR "Palo Alto" OR "Santa Clara" OR Sunnyvale OR Pacifica OR "Daly City" OR Oakland OR Berkeley OR Hayward OR "San Leandro" OR Fremont OR "Contra Costa" OR "Walnut Creek" OR "Marin County" OR "San Rafael" OR "San Anselmo" OR "Santa Rosa" OR Petaluma OR Napa OR "I-880" OR "Highway 101") has:media -is:retweet lang:en',
    nwsPoint: getServerCity("bay").nwsPoints[0],
    nwsPoints: getServerCity("bay").nwsPoints,
    neighborhoods: Object.keys(bayCentroids),
    areas: bayAreas,
  },
  sf: {
    id: "sf",
    name: "San Francisco",
    query:
      '(flood OR flooding OR flooded OR "under water" OR "knee deep" OR ponding OR "storm drain") ("San Francisco" OR SF OR SoMa OR Mission OR Embarcadero OR Dogpatch OR Marina OR Sunset OR Richmond) has:images -is:retweet lang:en',
    nwsPoint: "37.7749,-122.4194",
    neighborhoods: Object.keys(centroids),
  },
  la: {
    id: "la",
    name: "Los Angeles",
    query: laCity.x.query,
    nwsPoint: getServerCity("la").nwsPoints[0],
    nwsPoints: getServerCity("la").nwsPoints,
    neighborhoods: Object.keys(laCentroids),
  },
};

/** PAID_CITIES: comma-separated city ids allowed to spend (default "bay"). Unknown ids are ignored. */
export function paidCities(env: Record<string, string | undefined>): ReportsCity[] {
  const ids = (env.PAID_CITIES ?? "bay").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return ids.map((id) => CITIES[id]).filter((c): c is ReportsCity => !!c);
}
