// What is close to a point, for the area card. Pure: no fetches, no clock.
export type LngLat = [lng: number, lat: number];

/** Straight-line distance. Accurate enough at Bay Area scale. */
export function milesBetween([x1, y1]: LngLat, [x2, y2]: LngLat): number {
  const rad = Math.PI / 180;
  const dx = (x2 - x1) * rad * Math.cos(((y1 + y2) / 2) * rad);
  const dy = (y2 - y1) * rad;
  return Math.hypot(dx, dy) * 3958.8;
}

export interface Spot {
  lng: number;
  lat: number;
  neighborhood?: string | null;
}

/** Items in the named place, or within `miles` of the point. Keeps their order. */
export function nearby<T>(items: T[], spot: (item: T) => Spot, origin: LngLat, place: string, miles: number): T[] {
  return items.filter((it) => {
    const s = spot(it);
    return s.neighborhood === place || milesBetween(origin, [s.lng, s.lat]) <= miles;
  });
}

/** The closest place center within `miles`, for a point that falls between place outlines (a bridge, the shore). */
export function closestPlace(origin: LngLat, centers: Record<string, { centroid: LngLat }>, miles: number): string | null {
  let best: string | null = null;
  let d = miles;
  for (const [name, { centroid }] of Object.entries(centers)) {
    const m = milesBetween(origin, centroid);
    if (m <= d) [best, d] = [name, m];
  }
  return best;
}
