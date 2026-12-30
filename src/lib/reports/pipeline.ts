// The live pipeline glue: guarded refresh (spend/refresh.ts) with real env, fetch and placement.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { findNeighborhood, type NhoodFeature } from "../geo";
import type { LocationEvidence, Report } from "../types";
import { extract, type Extraction } from "./extract";
import { mergeIncidents } from "./group";
import { centroidPoint, centroidsFor, geocode, isGeocodeCached } from "./place";
import { findCrossing, highwayFits, isHighwayOnly } from "./roads";
import type { RawPost, ReportsCity } from "./sources";
import { refreshCity, type PlacedItem, type RefreshDeps } from "../spend/refresh";
import { storeFromEnv, type SpendStore } from "../spend/store";

const MAX_GEOCODES = 5; // uncached Nominatim lookups per refresh (1.1 s each)
export const PIPELINE_DEADLINE_MS = 50_000; // under the route's maxDuration (60 s)

export function hasKeys() {
  return !!process.env.XAI_API_KEY;
}

// One store per server instance: Redis when configured (shared), else memory (this instance only).
let store: SpendStore | null = null;
export function getStore(): SpendStore {
  return (store ??= storeFromEnv(process.env));
}

function evidence(raw: string): LocationEvidence {
  const s = raw.toLowerCase().trim();
  if (s.startsWith("both")) return "both";
  if (s.startsWith("image")) return "image";
  return "text";
}

let outlines: Promise<NhoodFeature[]> | null = null;
/** Name of the Bay place that contains a point, or null. */
async function placeAt(lng: number, lat: number): Promise<string | null> {
  outlines ??= readFile(path.join(process.cwd(), "public", "data", "bay", "neighborhoods.geojson"), "utf8").then((t) => JSON.parse(t).features as NhoodFeature[]);
  try {
    return findNeighborhood(lng, lat, await outlines);
  } catch {
    outlines = null;
    return null;
  }
}

/** Highway crossings are placed from our own table, which also corrects a wrongly named place. */
export async function locateOnHighway(cityId: string, crossStreet: string, neighborhood: string) {
  if (cityId !== "bay") return null;
  const point = findCrossing(crossStreet, centroidsFor(cityId)[neighborhood]);
  return point && { point, neighborhood: (await placeAt(point[0], point[1])) ?? neighborhood };
}

async function toReport(
  cityId: string,
  post: RawPost,
  x: Extraction,
  allowGeocode: boolean,
  signal?: AbortSignal,
): Promise<Report | null> {
  let neighborhood = x.neighborhood!;
  let point: [number, number] | null = null;
  let approximate = false;
  let locationEvidence = evidence(x.location_evidence);
  const onHighway = x.cross_street ? await locateOnHighway(cityId, x.cross_street, neighborhood) : null;
  if (onHighway) ({ point, neighborhood } = onHighway);
  // The highway named in the post runs nowhere near this place: a wrong pin is worse than none.
  else if (cityId === "bay" && x.cross_street && !highwayFits(x.cross_street, centroidsFor(cityId)[neighborhood])) return null;
  if (!point && x.cross_street && allowGeocode && !(cityId === "bay" && isHighwayOnly(x.cross_street))) point = await geocode(x.cross_street, signal, cityId, neighborhood);
  if (!point) {
    point = centroidPoint(neighborhood, post.id, cityId);
    approximate = true;
    if (!x.cross_street) locationEvidence = "neighborhood";
  }
  if (!point) return null;
  return {
    id: `x-${post.id}`,
    source: "x",
    url: post.url,
    createdAt: post.createdAt,
    author: post.author,
    text: post.text,
    summary: x.summary,
    severity: x.severity,
    neighborhood,
    crossStreet: x.cross_street,
    locationEvidence,
    locationDetail: x.location_evidence,
    confidence: Math.max(0, Math.min(1, x.confidence)),
    isFirsthand: x.is_firsthand,
    ...(x.is_current === false ? { recap: true } : {}),
    imageUrl: post.imageUrls[0],
    lng: point[0],
    lat: point[1],
    approximate,
  };
}

/** Placement for analysed posts: only real flooding in the city's fixed neighborhood list is kept. */
export async function placeItems(city: ReportsCity, posts: RawPost[], items: Extraction[], signal?: AbortSignal): Promise<PlacedItem[]> {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const centroids = centroidsFor(city.id);
  const kept = items.filter((i) => i.is_flooding && i.neighborhood && city.neighborhoods.includes(i.neighborhood) && centroids[i.neighborhood]);
  const placed: PlacedItem[] = [];
  let lookups = 0;
  for (const x of kept) {
    const post = byId.get(x.post_id);
    if (!post) continue;
    let allow = !signal?.aborted;
    if (allow && x.cross_street && !isGeocodeCached(x.cross_street, city.id, x.neighborhood ?? undefined)) {
      allow = lookups < MAX_GEOCODES;
      if (allow) lookups++;
    }
    const report = await toReport(city.id, post, x, allow, signal);
    if (report) placed.push({ report, incidentKey: x.incident_key || null });
  }
  return placed;
}

/** The only paid entry point for the app. Spends nothing unless the guard allows it. */
export function refreshReports(city: ReportsCity) {
  const deps: RefreshDeps = {
    store: getStore(),
    now: Date.now,
    fetchImpl: fetch,
    xToken: process.env.X_BEARER_TOKEN,
    xaiKey: process.env.XAI_API_KEY,
    place: (c, posts, items, signal) => placeItems(c, posts, items, signal),
    deadlineMs: PIPELINE_DEADLINE_MS,
  };
  return refreshCity(city, deps);
}

/**
 * Manual, unguarded extraction over saved posts, for scripts/snapshot.ts only (one explicit run, no X read).
 * The app never calls this.
 */
export async function runPipeline(city: ReportsCity, posts: RawPost[], deadlineMs = PIPELINE_DEADLINE_MS) {
  const t0 = Date.now();
  const signal = AbortSignal.timeout(deadlineMs);
  const { items } = await extract(
    { city, apiKey: process.env.XAI_API_KEY!, reserve: async () => true, signal },
    posts.slice(0, 50),
  );
  const placed = await placeItems(city, posts, items, signal);
  const reports = mergeIncidents(placed);
  const stats = { fetched: posts.length, extracted: items.length, kept: reports.length, geocoded: reports.filter((r) => !r.approximate).length, ms: Date.now() - t0 };
  return { reports, posts, source: "file", stats };
}
