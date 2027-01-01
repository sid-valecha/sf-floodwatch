// Evacuation orders in effect now, from the public statewide layer (run by Caltrans GIS, filled by the counties and Genasys).
// Free, no key. An order leaves the map by itself when the county lifts or downgrades it. No next/* imports.
import type { PlaceRegion } from "../cities/regions";
import type { Report } from "../types";

const LAYER = "https://services3.arcgis.com/uknczv4rpevve42E/arcgis/rest/services/CA_EVACUATIONS_PROD/FeatureServer/0/query";
/** Where people look up their own zone. */
const ZONES_URL = "https://protect.genasys.com/";
const UA = "flood-map/1.0";
const COUNTIES = ["ALAMEDA", "CONTRA COSTA", "MARIN", "NAPA", "SAN FRANCISCO", "SAN MATEO", "SANTA CLARA", "SOLANO", "SONOMA"];

export interface RawZone {
  attributes: { COUNTY?: string | null; ZONE_ID?: string | null; STATUS?: string | null; EVENT_TYPE?: string | null; NOTES?: string | null; EDIT_DATE?: number | null };
  centroid?: { x: number; y: number };
}
export interface PlaceLookup {
  place: (lng: number, lat: number) => string | null;
  region: (lng: number, lat: number) => PlaceRegion | null;
}

const WATER = /flood|creek|river|water|rain|storm|debris|mud|slide|levee|dam\b|tide|surge/i;
const OTHER = /fire|smoke|gas|hazmat|chemical|police|shooting|explosi/i;

/** One report per order: a county often puts several zones under the same order. */
export function parseEvacuations(zones: RawZone[], nowMs: number, look: PlaceLookup): Report[] {
  const orders = new Map<string, { zones: string[]; zone: RawZone; notes: string }>();
  for (const z of zones) {
    const a = z.attributes;
    if (!/^evacuation order$/i.test(a.STATUS?.trim() ?? "") || !z.centroid) continue;
    const notes = (a.NOTES ?? "").replace(/\s+/g, " ").trim();
    const about = `${a.EVENT_TYPE ?? ""} ${notes}`;
    if (OTHER.test(about) && !WATER.test(about)) continue; // an order for something other than this storm
    const id = (a.ZONE_ID ?? "").replace(/^US-CA-X\w\w-/, "");
    const key = `${a.COUNTY}|${notes || id}`;
    const same = orders.get(key);
    if (same) same.zones.push(id);
    else orders.set(key, { zones: [id], zone: z, notes });
  }
  return [...orders.values()].flatMap(({ zones: ids, zone, notes }) => {
    const { x: lng, y: lat } = zone.centroid!;
    const neighborhood = look.place(lng, lat);
    const region = look.region(lng, lat);
    if (!neighborhood || !region) return [];
    const list = ids.filter(Boolean).sort();
    const which = list.length ? ` (zone${list.length > 1 ? "s" : ""} ${list.slice(0, 4).join(", ")}${list.length > 4 ? ` and ${list.length - 4} more` : ""})` : "";
    return [
      {
        id: `evac-${list[0] ?? `${lng},${lat}`}`,
        source: "news" as const,
        url: ZONES_URL,
        createdAt: new Date(Math.min(zone.attributes.EDIT_DATE || nowMs, nowMs)).toISOString(),
        author: "County evacuation zones",
        summary: `Evacuation order${which}${notes ? `: ${notes.length > 260 ? `${notes.slice(0, 257).trimEnd()}...` : notes}` : "."}`,
        severity: "high" as const,
        neighborhood,
        region,
        crossStreet: null,
        locationEvidence: "text" as const,
        locationDetail: "County evacuation zone",
        confidence: 1,
        isFirsthand: false,
        evacuation: true,
        lng,
        lat,
        approximate: true,
      },
    ];
  });
}

export async function fetchEvacuations(nowMs: number, look: PlaceLookup, fetchFn: typeof fetch = fetch): Promise<Report[]> {
  const q = new URLSearchParams({
    where: `UPPER(STATUS) = 'EVACUATION ORDER' AND UPPER(COUNTY) IN (${COUNTIES.map((c) => `'${c}'`).join(",")})`,
    outFields: "COUNTY,ZONE_ID,STATUS,EVENT_TYPE,NOTES,EDIT_DATE",
    returnGeometry: "false",
    returnCentroid: "true",
    outSR: "4326",
    f: "json",
  });
  const res = await fetchFn(`${LAYER}?${q}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new Error(`evacuations ${res.status}`);
  const j = (await res.json()) as { features?: RawZone[]; error?: { message?: string } };
  if (!Array.isArray(j.features)) throw new Error(`evacuations: ${j.error?.message ?? "unexpected response"}`); // errors come back as HTTP 200
  return parseEvacuations(j.features, nowMs, look);
}
