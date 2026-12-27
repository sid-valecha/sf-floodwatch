import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { sortAlerts } from "./fetch.ts";

// Event names from the live SF alerts response on 2026-12-27, in the order NWS returned them.
const LIVE = ["Flood Watch", "High Wind Watch", "Coastal Flood Watch", "Coastal Flood Advisory", "High Surf Advisory", "Beach Hazards Statement"];

test("sortAlerts: Warning > Watch > Advisory > Statement, flood before wind/surf within a tier", () => {
  const sorted = sortAlerts(LIVE.map((event) => ({ event }))).map((a: { event: string }) => a.event);
  assert.deepEqual(sorted, [
    "Flood Watch",
    "Coastal Flood Watch",
    "High Wind Watch",
    "Coastal Flood Advisory",
    "High Surf Advisory",
    "Beach Hazards Statement",
  ]);
});

test("sortAlerts: a wind warning outranks a flood watch; unknown events last; stable otherwise", () => {
  const ev = ["Special Weather Statement", "Flood Watch", "High Wind Warning", "Hazardous Weather Outlook", "Flash Flood Warning", "Flood Advisory"];
  assert.deepEqual(
    sortAlerts(ev.map((event) => ({ event }))).map((a: { event: string }) => a.event),
    ["Flash Flood Warning", "High Wind Warning", "Flood Watch", "Flood Advisory", "Special Weather Statement", "Hazardous Weather Outlook"],
  );
  assert.deepEqual(sortAlerts([]), []);
});
