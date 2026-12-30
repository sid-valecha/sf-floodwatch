// NOAA hilo JSON (GMT, MLLW ft) -> { station, highs: [[iso, ft], ...] }. Called by tide-table.sh.
import { readFileSync } from "node:fs";
const { predictions } = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!predictions?.length) throw new Error("no predictions");
const highs = predictions.filter((p) => p.type === "H").map((p) => [p.t.replace(" ", "T") + ":00Z", Math.round(Number(p.v) * 100) / 100]);
console.log(`{"station":"9414290","datum":"MLLW","highs":[\n${highs.map((h) => JSON.stringify(h)).join(",\n")}\n]}`);
