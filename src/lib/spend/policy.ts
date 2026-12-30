// Spending policy for the paid report sources (X API reads, Grok analysis). Pure: no I/O, no clock.

export const POLICY = {
  // Per Pacific-time day.
  xPostsPerDayGlobal: 1000,
  xPostsPerDayCity: 500,
  grokPostsPerDayGlobal: 600,
  grokPostsPerDayCity: 300,
  // Per refresh.
  xPostsPerRefresh: 25,
  grokPostsPerRefresh: 25,
  // A search whose last post read is older than this has a gap to fill (see ReportsCity.catchUpPosts).
  catchUpAfterMs: 45 * 60_000,
  // Refresh interval by storm level. Quiet = no paid calls at all.
  activeIntervalMs: 10 * 60_000,
  watchIntervalMs: 30 * 60_000,
  // At this share of any city/global budget the interval doubles.
  slowdownFraction: 0.8,
  // Cities with active flooding come first: a watch-level city may only draw while the global count is under
  // this share, so the rest of the day's global budget is always held for active cities.
  watchGlobalShare: 0.4,
  // Without a shared store (no Redis) every daily cap is divided by this, and only SF may spend.
  unsharedDivisor: 3,
  unsharedCityIds: ["bay", "sf"],
  // The Bay Area map is the only paid feed today, so it may use the whole (unchanged) global budget.
  soloCityIds: ["bay"],
  // Grok x_search fallback (no readable post cap): active only, once an hour per city, flat reservation.
  grokSearchReserve: 20,
  grokSearchMinIntervalMs: 3600_000,
  // Windows and TTLs.
  liveWindowMs: 12 * 3600_000, // same as the map: X posts disappear after 12 h
  postCacheTtlSec: 24 * 3600,
  dayKeyTtlSec: 48 * 3600,
  lockTtlSec: 70,
  backoffSec: 10 * 60,
  levelCacheSec: 5 * 60,
  maxAttemptsPerPost: 2,
} as const;

export type Level = "active" | "watch" | "quiet";
export type Kind = "x" | "grok";

const ACTIVE_EVENTS = new Set(["flood warning", "flash flood warning", "coastal flood warning", "flood advisory"]);
const WATCH_EVENTS = new Set(["flood watch", "flash flood watch", "coastal flood watch", "coastal flood advisory"]); // coastal advisories are often dry-weather tides

/** `null` means the NWS lookup failed: assume watch, never active. */
export function levelFromEvents(events: string[] | null): Level {
  if (events === null) return "watch";
  const names = events.map((e) => e.trim().toLowerCase());
  if (names.some((e) => ACTIVE_EVENTS.has(e))) return "active";
  if (names.some((e) => WATCH_EVENTS.has(e))) return "watch";
  return "quiet";
}

export interface Caps {
  xGlobal: number;
  xCity: number;
  grokGlobal: number;
  grokCity: number;
}

export function dailyCaps(shared: boolean, cityId?: string): Caps {
  const solo = !!cityId && (POLICY.soloCityIds as readonly string[]).includes(cityId);
  const d = shared ? 1 : POLICY.unsharedDivisor;
  return {
    xGlobal: Math.floor(POLICY.xPostsPerDayGlobal / d),
    xCity: Math.floor((solo ? POLICY.xPostsPerDayGlobal : POLICY.xPostsPerDayCity) / d),
    grokGlobal: Math.floor(POLICY.grokPostsPerDayGlobal / d),
    grokCity: Math.floor((solo ? POLICY.grokPostsPerDayGlobal : POLICY.grokPostsPerDayCity) / d),
  };
}

/** The global limit a city at this level may push the shared counter up to. Unknown level counts as watch. */
export function globalLimitFor(level: Level | null, globalCap: number): number {
  if (level === "active") return globalCap;
  if (level === "quiet") return 0;
  return Math.floor(globalCap * POLICY.watchGlobalShare);
}

/** Without a shared store only the listed cities may spend. */
export function mayCitySpend(cityId: string, shared: boolean): boolean {
  return shared || (POLICY.unsharedCityIds as readonly string[]).includes(cityId);
}

/** Milliseconds between paid refreshes, or null for quiet (never). `fractions` are used/limit for each budget. */
export function refreshIntervalMs(level: Level, fractions: number[]): number | null {
  if (level === "quiet") return null;
  const base = level === "active" ? POLICY.activeIntervalMs : POLICY.watchIntervalMs;
  return fractions.some((f) => f >= POLICY.slowdownFraction) ? base * 2 : base;
}

/** Pacific calendar day (YYYY-MM-DD) for a timestamp. */
export function ptDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(ms));
}

export function counterKeys(kind: Kind, cityId: string, ms: number) {
  const day = ptDay(ms);
  return { globalKey: `spend:${day}:${kind}:global`, cityKey: `spend:${day}:${kind}:city:${cityId}` };
}
