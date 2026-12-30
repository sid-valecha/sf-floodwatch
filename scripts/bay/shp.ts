// Minimal polygon shapefile + DBF reader (no dependencies). Returns GeoJSON-like features (lng/lat, NAD83 ~ WGS84).
import { readFileSync } from "node:fs";

export interface ShpFeature { properties: Record<string, string>; polys: number[][][][] }

function signedArea(ring: number[][]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return a / 2;
}
function inRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function readShp(base: string): ShpFeature[] {
  const shp = readFileSync(`${base}.shp`);
  const dbf = readFileSync(`${base}.dbf`);
  // DBF
  const nRec = dbf.readUInt32LE(4), hdrLen = dbf.readUInt16LE(8), recLen = dbf.readUInt16LE(10);
  const fields: { name: string; len: number }[] = [];
  for (let o = 32; dbf[o] !== 0x0d; o += 32) {
    fields.push({ name: dbf.toString("latin1", o, o + 11).replace(/\0.*$/, ""), len: dbf[o + 16] });
  }
  const attrs: Record<string, string>[] = [];
  for (let i = 0; i < nRec; i++) {
    let o = hdrLen + i * recLen + 1;
    const rec: Record<string, string> = {};
    for (const f of fields) { rec[f.name] = dbf.toString("utf8", o, o + f.len).trim(); o += f.len; }
    attrs.push(rec);
  }
  // SHP
  const out: ShpFeature[] = [];
  let off = 100, idx = 0;
  while (off < shp.length) {
    const len = shp.readUInt32BE(off + 4) * 2;
    const c = off + 8;
    const type = shp.readInt32LE(c);
    if (type === 5) {
      const nParts = shp.readInt32LE(c + 36), nPts = shp.readInt32LE(c + 40);
      const parts: number[] = [];
      for (let i = 0; i < nParts; i++) parts.push(shp.readInt32LE(c + 44 + 4 * i));
      const pb = c + 44 + 4 * nParts;
      const rings: number[][][] = [];
      for (let p = 0; p < nParts; p++) {
        const s = parts[p], e = p + 1 < nParts ? parts[p + 1] : nPts;
        const r: number[][] = [];
        for (let i = s; i < e; i++) r.push([shp.readDoubleLE(pb + 16 * i), shp.readDoubleLE(pb + 16 * i + 8)]);
        rings.push(r);
      }
      // outer rings are clockwise (negative signed area), holes counter-clockwise
      const polys: number[][][][] = [];
      const holes: number[][][] = [];
      for (const r of rings) { if (signedArea(r) < 0) polys.push([r]); else holes.push(r); }
      for (const h of holes) {
        const host = polys.find((p) => inRing(h[0][0], h[0][1], p[0])) ?? polys[0];
        if (host) host.push(h);
      }
      out.push({ properties: attrs[idx], polys });
    }
    off += 8 + len; idx++;
  }
  return out;
}
