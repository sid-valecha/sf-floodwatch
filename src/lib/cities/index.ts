// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { LA } from "./la.ts";
// @ts-expect-error TS5097
import { SF } from "./sf.ts";
import type { CityConfig, CityId } from "./types";

export type { CityConfig, CityId } from "./types";
export const CITY_IDS: CityId[] = ["sf", "la"];
/** Cities people can open today. LA is built but switched off (2026-12-30). */
export const LIVE_CITY_IDS: CityId[] = ["sf"];
export const DEFAULT_CITY: CityId = "sf";
const ALL: Record<CityId, CityConfig> = { sf: SF, la: LA };

export function getCity(id: CityId): CityConfig {
  return ALL[id];
}

/** `?city=` value -> id. Missing means the default; anything else must match exactly (case-insensitive) or it is null. */
export function parseCity(value: string | null | undefined): CityId | null {
  if (value == null) return DEFAULT_CITY;
  const v = value.trim().toLowerCase();
  return (LIVE_CITY_IDS as string[]).includes(v) ? (v as CityId) : null;
}
