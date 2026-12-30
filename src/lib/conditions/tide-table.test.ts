import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { nextHighFromTable, tablePredictions } from "./tide-table.ts";

test("stored tides: next high, in Pacific time, only for the covered station and dates", () => {
  const now = Date.parse("2026-12-31T00:00:00-08:00");
  assert.deepEqual(nextHighFromTable("9414290", now), { time: "2026-12-31T13:35:00Z", heightFt: 5.86 });
  assert.equal(nextHighFromTable("9410660", now), null);
  assert.equal(nextHighFromTable("9414290", Date.parse("2026-01-01T00:00:00Z")), null);
  assert.equal(nextHighFromTable("9414290", Date.parse("2099-01-01T00:00:00Z")), null);
  assert.deepEqual(tablePredictions("9414290", "20261231", "20261231").map((p: { t: string }) => p.t), ["2026-12-31 05:35", "2026-12-31 18:32"]);
});
