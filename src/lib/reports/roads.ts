// Highway crossings: "US-101 & Alum Rock Ave" -> the point on the map. Address lookups cannot find these.
// Table built from OpenStreetMap by scripts/bay/crossings.ts. No next/* imports.
import table from "../../../data/bay/crossings.json" with { type: "json" };

type Pt = [lng: number, lat: number];
const crossings = table.crossings as unknown as Record<string, Pt[]>;
const routes = table.routes as unknown as Record<string, Pt[]>;

/** Highway number ("101") for "US-101", "SR 87", "CA-87 Southbound", "I880", "Highway 92"; null for a street. */
export function routeNumber(s: string): string | null {
  return /\b(?:US|SR|CA|I|Hwy|Highway|Route|Interstate|State Route)[\s.-]*(\d{1,3})\b/i.exec(s)?.[1] ?? null;
}

const SUFFIX = /\b(street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|parkway|pkwy|expressway|expwy|expy|way|court|ct|place|pl|highway|hwy|freeway|fwy|north|south|east|west|northbound|southbound|eastbound|westbound|nb|sb|eb|wb|n|s|e|w)\b/g;
/** Street name without type and direction words, so "Trimble Rd." matches "West Trimble Road". */
export const streetKey = (s: string) => {
  const k = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").replace(/\bsaint\b/g, "st").replace(/[^a-z0-9]+/g, " ").trim();
  return k.replace(SUFFIX, " ").replace(/\s+/g, " ").trim() || k; // "Broadway", "The Alameda" and "East St" keep something
};
export const crossingKey = (route: string, other: string) => {
  const r2 = /^\d+$/.test(other) ? other : null;
  return r2 && Number(r2) < Number(route) ? `${r2}|${route}` : `${route}|${other}`;
};

export const km = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * 88, (a[1] - b[1]) * 111);
const nearest = (pts: Pt[], to: Pt) => pts.reduce((m, p) => (km(p, to) < km(m, to) ? p : m));

/** The crossing of a highway with another road. A name that crosses it more than once needs `near` to be close to one of them. */
export function findCrossing(crossStreet: string, near?: Pt): Pt | null {
  const parts = crossStreet.split(/\s*(?:&|\/|;|,|\band\b|\bat\b|\bnear\b)\s*/i).filter(Boolean);
  for (const a of parts) {
    const r = routeNumber(a);
    if (!r) continue;
    for (const b of parts) {
      if (a === b) continue;
      const pts = crossings[crossingKey(r, routeNumber(b) ?? streetKey(b))];
      if (!pts?.length) continue;
      if (pts.length === 1) return pts[0];
      if (near) {
        const p = nearest(pts, near);
        if (km(p, near) <= 20) return p;
      }
    }
  }
  return null;
}

/** false when the text names a highway that runs nowhere near the place, so that place must be wrong. */
export function highwayFits(crossStreet: string, place: Pt): boolean {
  const r = routeNumber(crossStreet);
  if (!r) return true;
  const pts = routes[r];
  return !!pts && km(nearest(pts, place), place) <= 12;
}

/** true for "US-101" or "I-280 NB": a highway with no crossing. An address lookup would pick any spot along it. */
export function isHighwayOnly(crossStreet: string): boolean {
  const rest = crossStreet.replace(/\b(?:US|SR|CA|I|Hwy|Highway|Route|Interstate|State Route)[\s.-]*\d{1,3}\b/i, "");
  return rest !== crossStreet && !/[a-z0-9]/i.test(rest.replace(/\b(?:north|south|east|west|northbound|southbound|eastbound|westbound|nb|sb|eb|wb|n|s|e|w|freeway|fwy|highway|hwy)\b/gi, ""));
}
