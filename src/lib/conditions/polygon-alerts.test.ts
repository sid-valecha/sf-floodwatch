import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { fetchMergedAlerts } from "./alerts.ts";
// @ts-expect-error TS5097
import { getServerCity } from "../cities/server.ts";
// @ts-expect-error TS5097
import { scoreNeighborhood } from "../risk.ts";

const sq = (x: number, y: number, r: number) => ({ type: "Polygon", coordinates: [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]] });
const feat = (id: string, event: string, geometry: unknown) => ({ geometry, properties: { id, event } });

test("a flash flood polygon between LA's points is found through the county; far or area-wide county alerts are not", async () => {
  const urls: string[] = [];
  const f = (async (u: string) => {
    urls.push(String(u));
    const features = String(u).includes("zone=CAC037")
      ? [feat("pasadena", "Flash Flood Warning", sq(-118.14, 34.15, 0.03)), feat("lancaster", "Flash Flood Warning", sq(-118.14, 34.7, 0.05)), feat("snow", "Winter Storm Watch", null)]
      : [];
    return new Response(JSON.stringify({ features }));
  }) as typeof fetch;
  const m = await fetchMergedAlerts(getServerCity("la").nwsPoints, f);
  assert.deepEqual(m.features.map((x: { properties?: Record<string, unknown> }) => x.properties?.id), ["pasadena"]);
  assert.equal(urls.filter((u) => u.includes("point=")).length, 4);
  assert.deepEqual(getServerCity("sf").nwsPoints, ["zones:CAC075,CAZ006"]);
});

test("a polygon warning raises risk only where it touches; an alert without a polygon still counts", () => {
  const stats = (x: number, y: number) => ({ sfpucPct: 0, femaHighPct: 0, femaModPct: 0, centroid: [x, y] as [number, number], bbox: [x - 0.02, y - 0.02, x + 0.02, y + 0.02] as [number, number, number, number], coastal: false });
  const cond = (alerts: { event: string; geometry?: { type: string } }[]) => ({ rainPeakChance: null, rainWindow: null, rainInchesNext6h: null, nextHighTide: null, alerts });
  const has = (x: number, y: number, a: { event: string; geometry?: { type: string } }) =>
    scoreNeighborhood("n", stats(x, y), cond([a]), [], 0).factors.some((f: { label: string }) => f.label === "NWS flood alert");
  const ffw = { event: "Flash Flood Warning", geometry: sq(-118.14, 34.15, 0.03) };
  assert.equal(has(-118.14, 34.15, ffw), true);
  assert.equal(has(-118.19, 33.77, ffw), false);
  assert.equal(has(-118.19, 33.77, { event: "Flood Watch" }), true);
});
