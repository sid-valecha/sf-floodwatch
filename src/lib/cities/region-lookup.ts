// Point -> Bay Area region, by county outline. Server-side (the outlines are not shipped to the browser).
import counties from "../../../data/bay/counties.json" with { type: "json" };
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { pointInGeometry } from "../geo.ts";
import type { PlaceRegion } from "./regions";

const FEATURES = (counties as unknown as { features: { properties: { region: PlaceRegion }; geometry: { type: string; coordinates: unknown } }[] }).features;

/** null outside the nine counties (e.g. Santa Cruz, Hollister). */
export function regionAt(lng: number, lat: number): PlaceRegion | null {
  return FEATURES.find((f) => pointInGeometry(lng, lat, f.geometry))?.properties.region ?? null;
}
