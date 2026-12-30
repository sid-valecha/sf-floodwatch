// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { BAY, EAST_BAY, NORTH_BAY, PENINSULA, SOUTH_BAY } from "./bay.ts";
// @ts-expect-error TS5097
import { LA } from "./la.ts";
// @ts-expect-error TS5097
import { SF } from "./sf.ts";
import type { CityConfig, CityId } from "./types";

export type { CityConfig, CityId } from "./types";
export const CITY_IDS: CityId[] = ["bay", "sf", "peninsula", "south-bay", "east-bay", "north-bay", "la"];
/** What people can open today. LA is built but switched off (2026-12-30). */
export const LIVE_CITY_IDS: CityId[] = CITY_IDS.filter((id) => id !== "la");
export const DEFAULT_CITY: CityId = "bay";
const ALL: Record<CityId, CityConfig> = {
  bay: BAY,
  sf: SF,
  peninsula: PENINSULA,
  "south-bay": SOUTH_BAY,
  "east-bay": EAST_BAY,
  "north-bay": NORTH_BAY,
  la: LA,
};

export function getCity(id: CityId): CityConfig {
  return ALL[id];
}

/** `?city=` value -> id. Missing means the whole Bay; anything else must match a live id (case-insensitive) or it is null. */
export function parseCity(value: string | null | undefined): CityId | null {
  if (value == null) return DEFAULT_CITY;
  const v = value.trim().toLowerCase();
  return (LIVE_CITY_IDS as string[]).includes(v) ? (v as CityId) : null;
}
