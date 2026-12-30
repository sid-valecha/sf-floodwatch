// NOAA high tide predictions for San Francisco (9414290), stored so an outage never hides a high tide.
// Astronomical only (no surge). Rebuild with scripts/bay/tide-table.sh before the table runs out.
import table from "../../../data/bay/tide-highs.json" with { type: "json" };

const highs = table.highs as [iso: string, ft: number][];

/** Next high tide after now, or null when the table does not cover this station or date. */
export function nextHighFromTable(station: string, nowMs: number): { time: string; heightFt: number } | null {
  if (station !== table.station || nowMs < Date.parse(highs[0][0])) return null;
  const h = highs.find(([t]) => Date.parse(t) > nowMs);
  return h ? { time: h[0], heightFt: h[1] } : null;
}

const local = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Los_Angeles" }).slice(0, 16);

/** The table in the shape of NOAA's own answer (Pacific time), for YYYYMMDD dates from..to inclusive. */
export function tablePredictions(station: string, from: string, to: string): { t: string; v: string; type: string }[] {
  if (station !== table.station) return [];
  return highs
    .map(([iso, ft]) => ({ t: local(iso), v: String(ft), type: "H" }))
    .filter((p) => {
      const d = p.t.slice(0, 10).replaceAll("-", "");
      return d >= from && d <= to;
    });
}
