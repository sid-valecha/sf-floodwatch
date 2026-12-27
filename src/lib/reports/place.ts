// Placement: Nominatim geocode for cross streets, else neighborhood centroid + ~150 m offset.
import geocodeSeed from "../../../data/geocode-cache.json" with { type: "json" };
import centroids from "./centroids.json" with { type: "json" };
import laCentroids from "../../../data/la/centroids.json" with { type: "json" };
import laCity from "../../../data/la/city.json" with { type: "json" };

type Centroids = Record<string, [number, number]>;

/** Everything placement needs per city. Unknown city ids place nothing (no silent SF fallback). */
interface Place {
  centroids: Centroids;
  /** Appended to a cross street for geocoding and for the cache key. */
  suffix: string;
  viewbox: string;
}
const PLACES: Record<string, Place> = {
  sf: { centroids: centroids as unknown as Centroids, suffix: "San Francisco, CA", viewbox: "-122.52,37.83,-122.35,37.70" },
  la: { centroids: laCentroids as unknown as Centroids, suffix: "Los Angeles, CA", viewbox: laCity.geocoder.viewbox },
};

/** Neighborhood -> [lng, lat] for a city ({} for an unknown city). */
export const centroidsFor = (cityId: string): Centroids => PLACES[cityId]?.centroids ?? {};
export const CENTROIDS = PLACES.sf.centroids; // San Francisco; kept for the snapshot script
const NOMINATIM = "https://nominatim.openstreetmap.org/search?format=json&limit=1";
const UA = "flood-map/1.0"; // generic on purpose: never put personal contact details in outbound requests

/** query -> [lng, lat] or null (known miss). Seeded from data/geocode-cache.json. */
export const geocodeCache = new Map<string, [number, number] | null>(
  Object.entries(geocodeSeed as unknown as Record<string, [number, number] | null>),
);

let lastCall = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `<street>, <city>, ca` lower-cased. SF's keys match the seeded cache file; every city has its own namespace. */
export const cacheKey = (crossStreet: string, cityId = "sf") => `${crossStreet}, ${PLACES[cityId].suffix}`.toLowerCase();

export function isGeocodeCached(crossStreet: string, cityId = "sf") {
  return !!PLACES[cityId] && geocodeCache.has(cacheKey(crossStreet, cityId));
}

/** Request URL for one lookup (exported for tests). */
export const geocodeUrl = (crossStreet: string, cityId = "sf") =>
  `${NOMINATIM}&viewbox=${PLACES[cityId].viewbox}&bounded=1&q=${encodeURIComponent(`${crossStreet}, ${PLACES[cityId].suffix}`)}`;

export async function geocode(crossStreet: string, signal?: AbortSignal, cityId = "sf"): Promise<[number, number] | null> {
  if (!PLACES[cityId]) return null;
  const key = cacheKey(crossStreet, cityId);
  if (geocodeCache.has(key)) return geocodeCache.get(key)!;
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  try {
    const res = await fetch(geocodeUrl(crossStreet, cityId), {
      headers: { "User-Agent": UA },
      signal: signal ? AbortSignal.any([AbortSignal.timeout(5000), signal]) : AbortSignal.timeout(5000),
    });
    if (!res.ok) return null; // don't cache transient errors
    const j = (await res.json()) as { lat: string; lon: string }[];
    const hit: [number, number] | null = j[0] ? [Number(j[0].lon), Number(j[0].lat)] : null;
    geocodeCache.set(key, hit);
    return hit;
  } catch {
    return null;
  }
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

/** Neighborhood centroid plus a deterministic ~100-200 m offset (stable across refreshes). */
export function centroidPoint(neighborhood: string, seed: string, cityId = "sf"): [number, number] | null {
  const c = centroidsFor(cityId)[neighborhood];
  if (!c) return null;
  const angle = hash(seed) * 2 * Math.PI;
  const r = 100 + hash(seed + "r") * 100;
  const dLat = (r * Math.sin(angle)) / 111_320;
  const dLng = (r * Math.cos(angle)) / (111_320 * Math.cos((c[1] * Math.PI) / 180));
  return [Number((c[0] + dLng).toFixed(6)), Number((c[1] + dLat).toFixed(6))];
}
