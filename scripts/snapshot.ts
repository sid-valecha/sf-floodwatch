// Runs the live reports pipeline once and writes data/reports.snapshot.json + data/geocode-cache.json.
//   npx tsx --env-file=.env.local scripts/snapshot.ts --posts-from f.json  # extraction (Grok only) on saved posts
// This script never reads X: the guarded live refresh lives in the app (src/lib/spend). It bypasses the spend
// caps, so run it by hand and rarely.
import { readFileSync, writeFileSync } from "node:fs";
import { CITIES } from "../src/lib/reports/cities";
import { runPipeline } from "../src/lib/reports/pipeline";
import { geocodeCache } from "../src/lib/reports/place";
import type { RawPost } from "../src/lib/reports/sources";
import type { ReportsPayload } from "../src/lib/types";

function arg(name: string) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  if (!process.env.XAI_API_KEY) throw new Error("XAI_API_KEY not set (use --env-file=.env.local)");
  console.log(`keys: X_BEARER_TOKEN ${process.env.X_BEARER_TOKEN ? "set" : "unset"}, XAI_API_KEY set`);
  const from = arg("--posts-from");
  if (!from) throw new Error("--posts-from <file.json> is required (this script no longer reads X)");
  const posts = JSON.parse(readFileSync(from, "utf8")) as RawPost[];
  const source = arg("--source") ?? "file"; // label, e.g. "X API"
  const r = { ...(await runPipeline(CITIES.sf, posts)), source };

  const payload: ReportsPayload = {
    reports: r.reports,
    mode: "snapshot",
    fetchedAt: new Date().toISOString(),
    note: `Snapshot of ${r.reports.length} X reports (from ${r.stats.fetched} posts via ${r.source}).`,
  };
  writeFileSync("data/reports.snapshot.json", JSON.stringify(payload, null, 1) + "\n");
  writeFileSync("data/geocode-cache.json", JSON.stringify(Object.fromEntries(geocodeCache), null, 1) + "\n");
  console.log(`source=${r.source} stats=${JSON.stringify(r.stats)}`);
  console.log(`with image: ${r.reports.filter((x) => x.imageUrl).length}, geocoded: ${r.stats.geocoded}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
