// Highway closures caused by flooding, from Caltrans' lane-closure feed for District 4 (the nine Bay Area counties).
// Free, no key. Caltrans marks when a closure starts (code 1097) and when the road reopens (code 1098),
// so a road leaves the map by itself. No next/* imports.
import type { RoadIncident } from "./types";

export const CALTRANS_URL = "https://cwwp2.dot.ca.gov/data/d4/lcs/lcsStatusD04.json";
/** Caltrans' own map. Its text page (roads.dot.ca.gov) can miss closures that this feed has. */
const MAP_URL = "https://quickmap.dot.ca.gov/";
const UA = "flood-map/1.0";

export interface RawClosure {
  recordTimestamp?: { recordEpoch?: string };
  location?: {
    travelFlowDirection?: string;
    begin?: { beginRoute?: string; beginLocationName?: string; beginNearbyPlace?: string; beginCounty?: string; beginLatitude?: string; beginLongitude?: string };
    end?: { endLocationName?: string };
  };
  closure?: {
    closureID?: string;
    logNumber?: string;
    typeOfClosure?: string;
    typeOfWork?: string;
    lanesClosed?: string;
    totalExistingLanes?: string;
    closureTimestamp?: { closureStartEpoch?: string; closureEndEpoch?: string; isClosureEndIndefinite?: string };
    code1097?: { isCode1097?: string };
    code1098?: { isCode1098?: string };
  };
}

/** "Story Road Oc" -> "Story Road" (Oc = overcrossing). */
const place = (s: string | undefined) => (s ?? "").replace(/\s+(?:oc|uc)$/i, "").replace(/\s+/g, " ").trim();
const since = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

/** Closures in effect now because of flooding. Planned works, reopened roads and expired entries are left out. */
export function parseClosures(raw: RawClosure[], nowMs: number, placeOf: (lng: number, lat: number) => string | null): RoadIncident[] {
  const out = new Map<string, RoadIncident & { directions: Set<string> }>();
  for (const { location: l, closure: c, recordTimestamp } of raw) {
    const b = l?.begin;
    if (!b?.beginRoute || !c || !/flood/i.test(c.typeOfWork ?? "")) continue;
    if (c.code1097?.isCode1097 !== "true" || c.code1098?.isCode1098 === "true") continue;
    const t = c.closureTimestamp;
    const start = Number(t?.closureStartEpoch) * 1000;
    const end = Number(t?.closureEndEpoch) * 1000;
    const seen = Number(recordTimestamp?.recordEpoch) * 1000;
    if (!start || !seen || start > nowMs || (t?.isClosureEndIndefinite !== "true" && !(end > nowMs))) continue;
    const lat = Number(b.beginLatitude);
    const lng = Number(b.beginLongitude);
    if (!lat || !lng) continue;
    const from = place(b.beginLocationName);
    const to = place(l?.end?.endLocationName);
    const key = [b.beginRoute, ...[from, to].sort()].join("|");
    const dir = l?.travelFlowDirection ?? "";
    const same = out.get(key);
    if (same) {
      same.directions.add(dir);
      continue;
    }
    const full = c.typeOfClosure === "Full";
    out.set(key, {
      id: `caltrans-${c.closureID}-${c.logNumber}`,
      agency: "caltrans",
      type: full ? "Road closed by flooding" : "Lanes closed by flooding",
      location: `${b.beginRoute}, ${from} to ${to}`,
      area: b.beginCounty ?? "",
      createdAt: new Date(Math.min(seen, nowMs)).toISOString(), // when Caltrans last listed it, not when it began
      latestDetail: `${full ? "All lanes closed" : `Lane${/,/.test(c.lanesClosed ?? "") ? "s" : ""} ${c.lanesClosed} of ${c.totalExistingLanes} closed`} due to flooding since ${since(start)}`,
      lng,
      lat,
      neighborhood: placeOf(lng, lat),
      url: MAP_URL,
      directions: new Set([dir]),
    });
  }
  return [...out.values()].map(({ directions, ...i }) => {
    const both = directions.size > 1 || [...directions].some((d) => d.includes("/"));
    const d = both ? "both directions" : `${[...directions][0]}bound`.toLowerCase();
    return { ...i, location: i.location.replace(",", ` ${d},`) };
  });
}

export async function fetchClosures(nowMs: number, placeOf: (lng: number, lat: number) => string | null, fetchFn: typeof fetch = fetch): Promise<RoadIncident[]> {
  const res = await fetchFn(CALTRANS_URL, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Caltrans ${res.status}`);
  const j = (await res.json()) as { data?: { lcs?: RawClosure }[] };
  if (!Array.isArray(j.data)) throw new Error("Caltrans: unexpected response");
  return parseClosures(j.data.flatMap((x) => (x.lcs ? [x.lcs] : [])), nowMs, placeOf);
}
