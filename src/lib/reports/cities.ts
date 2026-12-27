// Per-city settings for the paid reports pipeline. `sf` is the only entry; a second city also needs
// a shared (Redis) store before it can spend anything (see spend/policy.ts mayCitySpend).
import centroids from "./centroids.json";
import type { ReportsCity } from "./sources";

export const CITIES: Record<string, ReportsCity> = {
  sf: {
    id: "sf",
    name: "San Francisco",
    query:
      '(flood OR flooding OR flooded OR "under water" OR "knee deep" OR ponding OR "storm drain") ("San Francisco" OR SF OR SoMa OR Mission OR Embarcadero OR Dogpatch OR Marina OR Sunset OR Richmond) has:images -is:retweet lang:en',
    nwsPoint: "37.7749,-122.4194",
    neighborhoods: Object.keys(centroids),
  },
};

/** PAID_CITIES: comma-separated city ids allowed to spend (default "sf"). Unknown ids are ignored. */
export function paidCities(env: Record<string, string | undefined>): ReportsCity[] {
  const ids = (env.PAID_CITIES ?? "sf").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return ids.map((id) => CITIES[id]).filter((c): c is ReportsCity => !!c);
}
