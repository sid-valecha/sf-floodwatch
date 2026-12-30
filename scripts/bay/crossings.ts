// Builds data/bay/crossings.json from OpenStreetMap ways (Overpass `out tags geom`, tertiary and larger, named or numbered).
// Usage: node --experimental-strip-types scripts/bay/crossings.ts <roads.json>
import { readFileSync, writeFileSync } from "node:fs";
const { regionAt } = await import("../../src/lib/cities/region-lookup.ts" as string);
writeStub();
const { streetKey, crossingKey, km } = await import("../../src/lib/reports/roads.ts" as string);
function writeStub() { try { readFileSync("data/bay/crossings.json"); } catch { writeFileSync("data/bay/crossings.json", '{"crossings":{},"routes":{}}'); } }

type P = [number, number];
interface Way { ids: string[]; route: boolean; pts: P[] }
const raw = JSON.parse(readFileSync(process.argv[2], "utf8")).elements as { tags: Record<string, string>; geometry: { lat: number; lon: number }[] }[];
const ways: Way[] = [];
for (const w of raw) {
  if (!w.geometry) continue;
  const nums = [...(w.tags.ref ?? "").matchAll(/\b(?:US|I|CA)\s*(\d{1,3})\b/g)].map((m) => m[1]);
  const names = [w.tags.name, w.tags.alt_name].filter(Boolean).flatMap((n) => n.split(";")).map(streetKey);
  ways.push({ ids: [...new Set<string>([...nums, ...(names as string[])])], route: nums.length > 0, pts: w.geometry.map((g) => [g.lon, g.lat]) });
}
const num = (id: string) => /^\d+$/.test(id);
const cell = 0.005;
const grid = new Map<string, [Way, number][]>();
const cells = (a: P, b: P) => {
  const out: string[] = [];
  for (let x = Math.floor(Math.min(a[0], b[0]) / cell); x <= Math.floor(Math.max(a[0], b[0]) / cell); x++)
    for (let y = Math.floor(Math.min(a[1], b[1]) / cell); y <= Math.floor(Math.max(a[1], b[1]) / cell); y++) out.push(`${x},${y}`);
  return out;
};
for (const w of ways) for (let i = 1; i < w.pts.length; i++) for (const c of cells(w.pts[i - 1], w.pts[i])) (grid.get(c) ?? grid.set(c, []).get(c)!).push([w, i]);
const meet = (a: P, b: P, c: P, d: P): P | null => {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-16) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [a[0] + t * rx, a[1] + t * ry] : null;
};
const found = new Map<string, P[]>();
const add = (k: string, p: P) => {
  if (!regionAt(p[0], p[1])) return;
  const l = found.get(k) ?? found.set(k, []).get(k)!;
  if (!l.some((q) => km(q, p) < 0.8)) l.push([+p[0].toFixed(5), +p[1].toFixed(5)]);
};
const routes = new Map<string, P[]>();
for (const w of ways.filter((x) => x.route)) {
  const mine = w.ids.filter(num);
  for (const r of mine) { const l = routes.get(r) ?? routes.set(r, []).get(r)!; for (const p of w.pts) if (!l.some((q) => km(q, p) < 1.5)) l.push([+p[0].toFixed(4), +p[1].toFixed(4)]); }
  for (let i = 1; i < w.pts.length; i++) for (const c of cells(w.pts[i - 1], w.pts[i])) for (const [o, j] of grid.get(c)!) {
    if (o === w) continue;
    const p = meet(w.pts[i - 1], w.pts[i], o.pts[j - 1], o.pts[j]);
    if (p) for (const r of mine) for (const id of o.ids) if (id !== r && !w.ids.includes(id) && !o.ids.includes(r)) add(crossingKey(r, id), p);
  }
}
// Freeways that meet only through ramps: the closest point, when within 600 m.
const rs = [...routes.keys()];
const fine = new Map<string, P[]>(rs.map((r) => [r, ways.filter((w) => w.ids.includes(r) && w.route).flatMap((w) => w.pts)]));
for (const a of rs) for (const b of rs) {
  if (+a >= +b || found.has(crossingKey(a, b))) continue;
  let best = 0.6, at: P | null = null;
  const near = routes.get(b)!.filter((q) => routes.get(a)!.some((p) => km(p, q) < 4));
  if (!near.length) continue;
  for (const p of fine.get(a)!) if (near.some((q) => km(p, q) < 4)) for (const q of fine.get(b)!) { const d = km(p, q); if (d < best) { best = d; at = p; } }
  if (at) add(crossingKey(a, b), at);
}
const sort = (m: Map<string, P[]>) => Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync("data/bay/crossings.json", JSON.stringify({ source: "OpenStreetMap contributors, ODbL", crossings: sort(found), routes: sort(routes) }).replace(/\],"/g, '],\n"') + "\n");
console.log(found.size, "crossings", routes.size, "routes");
