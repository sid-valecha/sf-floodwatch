// Per-city pieces of /api/reports that do not need next/*.
import type { ReportsPayload } from "../types";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { createKicker } from "./keyed.ts";

export const KICK_EVERY_MS = 20_000; // per city, per instance: at most one refresh check per 20 s; the real pacing is shared in the store

/** One kicker for the module: the 20 s gap and the in-flight guard are per city id, so LA never blocks SF. */
export const kickRefresh = createKicker(KICK_EVERY_MS);

/**
 * A city with no live source and no data of its own (never another city's snapshot, news or pins).
 * `mode` stays "snapshot" because that is what the client treats as "not live".
 */
export function emptyReportsPayload(note: string, nowMs: number): ReportsPayload {
  return { reports: [], mode: "snapshot", fetchedAt: new Date(nowMs).toISOString(), note };
}
