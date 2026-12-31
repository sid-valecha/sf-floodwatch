// Server-side per-city settings: NWS points, tide station, CHP dispatch, neighborhoods file.
// No next/* imports so node --test can load it. LA values come from data/la/city.json.
import laCity from "../../../data/la/city.json" with { type: "json" };

import type { Open311Config } from "../conditions/open311";
import type { RegionId } from "./regions";

export type ServerCityId = RegionId | "la";

export interface ServerCity {
  id: ServerCityId;
  /** NWS alert lookup points ("lat,lon"). The first one also drives the hourly forecast. */
  nwsPoints: string[];
  /** "lat,lon" for the hourly forecast when the first lookup is not a point. */
  forecastPoint?: string;
  /** Where NWS alerts link to. */
  forecastUrl: string;
  /** Include each alert's affected area (areaDesc) in the payload. */
  showAlertArea: boolean;
  tide: {
    station: string;
    stationName: string; // fallback name if NOAA metadata is missing
    fallbackMinorFt: number;
    /** NWS text names the gauge ("At the <gauge> tidal gauge"). */
    gauge: string;
  };
  chp: {
    dispatchCodes: string[];
    bbox: { minLat: number; maxLat: number; minLng: number; maxLng: number };
    /** Relative to the project root. */
    neighborhoodsFile: string;
    /** Drop incidents that fall in no neighborhood polygon (LACC covers all of LA County). */
    requireNeighborhood: boolean;
  };
  /** The city's 311 line, when it has an Open311 feed. */
  open311?: Open311Config;
}

const SF: ServerCity = {
  id: "sf",
  // By county and forecast zone: a single point misses a warning polygon that covers only part of the city.
  nwsPoints: ["zones:CAC075,CAZ006"],
  forecastPoint: "37.7749,-122.4194",
  forecastUrl: "https://forecast.weather.gov/MapClick.php?lat=37.7749&lon=-122.4194",
  showAlertArea: false,
  tide: { station: "9414290", stationName: "San Francisco", fallbackMinorFt: 7.04, gauge: "San Francisco" },
  chp: {
    dispatchCodes: ["GGCC"],
    bbox: { minLat: 37.7, maxLat: 37.84, minLng: -122.53, maxLng: -122.35 },
    neighborhoodsFile: "public/data/neighborhoods.geojson",
    requireNeighborhood: false,
  },
  open311: {
    baseUrl: "https://mobile311.sfgov.org/open311/v2",
    serviceCode: "PUC:Water:Sewer",
    match: { "oform.puc_sewer.Nature_of_request": "Flooding", "oform.puc_sewer.Request_type": "On street" },
    recordUrl: "https://mobile311.sfgov.org/tickets/",
  },
};

// Four points: one point cannot see the whole city. Downtown, Santa Monica, Long Beach and the San Fernando Valley.
const LA_POINTS = ["34.0522,-118.2437", "34.0195,-118.4912", "33.7701,-118.1937", "34.1866,-118.4487"];
const [[minLng, minLat], [maxLng, maxLat]] = laCity.map.maxBounds as [[number, number], [number, number]];

const LA: ServerCity = {
  id: "la",
  // Plus every LA County storm polygon that touches the mapped area (extent of data/la neighborhoods).
  nwsPoints: [...LA_POINTS, "zone:CAC037@-118.92,33.70,-118.06,34.34"],
  forecastUrl: "https://www.weather.gov/lox/",
  showAlertArea: true,
  tide: {
    station: laCity.tide.station,
    stationName: "Los Angeles",
    fallbackMinorFt: laCity.tide.minorFloodMllwFt,
    // Unverified: no LA coastal flood alert was active when this was written, so the gauge wording is a guess.
    // If the text differs, no numbers parse and the "alert without numbers" path is used.
    gauge: "Los Angeles",
  },
  chp: {
    dispatchCodes: laCity.chp.dispatchCodes,
    bbox: { minLat, maxLat, minLng, maxLng },
    neighborhoodsFile: "public/data/la/neighborhoods.geojson",
    requireNeighborhood: true,
  },
};

// Bay Area regions: one NWS request per region, by county and forecast zone codes (checked 2026-12-30 with /points).
const ZONES: Record<Exclude<RegionId, "bay" | "sf">, string[]> = {
  peninsula: ["CAC081", "CAZ508", "CAZ509"],
  "south-bay": ["CAC085", "CAZ512", "CAZ513", "CAZ514"],
  "east-bay": ["CAC001", "CAC013", "CAZ508", "CAZ510", "CAZ515"],
  "north-bay": ["CAC041", "CAC055", "CAC095", "CAC097", "CAZ155", "CAZ502", "CAZ503", "CAZ504", "CAZ505", "CAZ506"],
};
const BAY_ZONES = [...new Set(["CAC075", "CAZ006", ...Object.values(ZONES).flat()])];
const bayRegion = (id: Exclude<RegionId, "sf">, zones: string[], forecastPoint: string, forecastUrl: string): ServerCity => ({
  ...SF,
  id,
  nwsPoints: [`zones:${zones.join(",")}`],
  forecastPoint,
  forecastUrl,
  showAlertArea: true,
  chp: {
    // Golden Gate covers most of the Bay; Monterey's center handles the Gilroy side of Santa Clara County.
    dispatchCodes: ["GGCC", "MYCC"],
    bbox: { minLat: 36.89, maxLat: 38.88, minLng: -123.6, maxLng: -121.2 },
    neighborhoodsFile: "public/data/bay/neighborhoods.geojson",
    requireNeighborhood: false,
  },
});
const point = (p: string) => `https://forecast.weather.gov/MapClick.php?lat=${p.split(",")[0]}&lon=${p.split(",")[1]}`;
const region = (id: Exclude<RegionId, "bay" | "sf">, p: string) => bayRegion(id, ZONES[id], p, point(p));

const ALL: Record<ServerCityId, ServerCity> = {
  bay: bayRegion("bay", BAY_ZONES, "37.8044,-122.2712", "https://www.weather.gov/mtr/"),
  sf: SF,
  peninsula: region("peninsula", "37.563,-122.3255"),
  "south-bay": region("south-bay", "37.3382,-121.8863"),
  "east-bay": region("east-bay", "37.8044,-122.2712"),
  "north-bay": region("north-bay", "37.9735,-122.5311"),
  la: LA,
};
export const getServerCity = (id: ServerCityId): ServerCity => ALL[id];
