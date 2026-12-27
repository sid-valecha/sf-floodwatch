// Shared helpers for the LA data pack scripts (no dependencies).
export type Ring = number[][];
export type Poly = Ring[]; // outer ring + holes
export interface Feature {
  type?: "Feature";
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown };
}

export function polysOf(f: Feature): Poly[] {
  if (f.geometry.type === "Polygon") return [f.geometry.coordinates as Poly];
  if (f.geometry.type === "MultiPolygon") return f.geometry.coordinates as Poly[];
  return [];
}

export function ringBbox(ring: Ring): [number, number, number, number] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

export function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface Prepared { poly: Poly; bbox: [number, number, number, number] }
export const prepare = (polys: Poly[]): Prepared[] => polys.map((poly) => ({ poly, bbox: ringBbox(poly[0]) }));

export function inPrepared(x: number, y: number, ps: Prepared[]): boolean {
  for (const p of ps) {
    const [minX, minY, maxX, maxY] = p.bbox;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    if (!inRing(x, y, p.poly[0])) continue;
    let inHole = false;
    for (let h = 1; h < p.poly.length; h++) if (inRing(x, y, p.poly[h])) { inHole = true; break; }
    if (!inHole) return true;
  }
  return false;
}

/** Signed area via shoelace (degrees^2); positive = counter-clockwise. */
export function signedArea(ring: Ring): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}

function segIntersect(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when two non-adjacent edges of the closed ring properly cross. */
export function selfIntersects(ring: Ring): boolean {
  const n = ring.length - 1; // edges
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[i + 1];
    const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
    const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j], d = ring[j + 1];
      if (Math.max(c[0], d[0]) < minX || Math.min(c[0], d[0]) > maxX) continue;
      if (Math.max(c[1], d[1]) < minY || Math.min(c[1], d[1]) > maxY) continue;
      if (segIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function dpSimplify(pts: Ring, tol: number): Ring {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    const [x1, y1] = pts[s], [x2, y2] = pts[e];
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      let d: number;
      if (len2 === 0) d = Math.hypot(px - x1, py - y1);
      else {
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
        d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (idx >= 0 && maxD > tol) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Simplify a closed ring with Douglas-Peucker. Retries with smaller tolerances if the result
 * self-intersects; returns null if the ring degenerates (< 4 points or zero area).
 */
export function simplifyRing(ring: Ring, tol: number): Ring | null {
  const origBad = selfIntersects(ring);
  if (origBad) {
    // The source ring already crosses itself (usually from server-side generalisation). Try progressively
    // coarser tolerances; a coarser pass often removes the crossing. Returns null if none is clean.
    for (let t = tol; t <= tol * 16; t *= 1.6) {
      const s = dpSimplify(ring, t);
      if (s.length >= 4 && Math.abs(signedArea(s)) > 0 && !selfIntersects(s)) return s;
    }
    return null;
  }
  for (let t = tol; t >= tol / 16; t /= 2) {
    const s = dpSimplify(ring, t);
    if (s.length < 4 || Math.abs(signedArea(s)) === 0) return null;
    if (!selfIntersects(s)) return s;
  }
  // Could not simplify without a crossing: keep the (valid) original ring.
  return ring.length >= 4 ? ring : null;
}

export const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
export function roundRing(r: Ring): Ring {
  const out: Ring = [];
  for (const [x, y] of r) {
    const p = [round5(x), round5(y)];
    const l = out[out.length - 1];
    if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
  }
  return out;
}
