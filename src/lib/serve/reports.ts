// Per-city pieces of /api/reports that do not need next/*.
import type { ReportsPayload } from "../types";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { createKicker } from "./keyed.ts";
// @ts-expect-error TS5097
import { POLICY, type Level } from "../spend/policy.ts";

export const KICK_EVERY_MS = 60_000; // per city, per instance: at most one refresh check per minute; the real pacing is shared in the store

/** One kicker for the module: the 60 s gap and the in-flight guard are per city id, so LA never blocks SF. */
export const kickRefresh = createKicker(KICK_EVERY_MS);

/**
 * Is a refresh check worth making? A check costs several store commands (the free Redis plan has 500K a month), so skip it
 * when what we just read already says nothing can be due. The check itself still decides whether anything paid runs.
 */
export function refreshMayBeDue(s: { payload: ReportsPayload | null; level: Level | null; backoff: boolean }, nowMs: number): boolean {
  if (s.backoff || s.level === "quiet") return false; // both expire in the store within minutes
  const at = Date.parse(s.payload?.fetchedAt ?? "");
  return !Number.isFinite(at) || nowMs - at >= POLICY.activeIntervalMs - 60_000;
}

/**
 * A city with no live source and no data of its own (never another city's snapshot, news or pins).
 * `mode` stays "snapshot" because that is what the client treats as "not live".
 */
export function emptyReportsPayload(note: string, nowMs: number): ReportsPayload {
  return { reports: [], mode: "snapshot", fetchedAt: new Date(nowMs).toISOString(), note };
}
