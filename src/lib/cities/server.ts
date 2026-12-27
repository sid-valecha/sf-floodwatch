// Server-side per-city settings: NWS points, tide station, CHP dispatch, neighborhoods file.
// No next/* imports so node --test can load it. LA values come from data/la/city.json.
import laCity from "../../../data/la/city.json" with { type: "json" };

export type ServerCityId = "sf" | "la";

export interface ServerCity {
  id: ServerCityId;
  /** NWS alert lookup points ("lat,lon"). The first one also drives the hourly forecast. */
  nwsPoints: string[];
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
}

const SF: ServerCity = {
  id: "sf",
  nwsPoints: ["37.7749,-122.4194"],
  forecastUrl: "https://forecast.weather.gov/MapClick.php?lat=37.7749&lon=-122.4194",
  showAlertArea: false,
  tide: { station: "9414290", stationName: "San Francisco", fallbackMinorFt: 7.04, gauge: "San Francisco" },
  chp: {
    dispatchCodes: ["GGCC"],
    bbox: { minLat: 37.7, maxLat: 37.84, minLng: -122.53, maxLng: -122.35 },
    neighborhoodsFile: "public/data/neighborhoods.geojson",
    requireNeighborhood: false,
  },
};

// Four points: one point cannot see the whole city. Coordinates are the brief's, not from city.json.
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

const ALL: Record<ServerCityId, ServerCity> = { sf: SF, la: LA };
export const getServerCity = (id: ServerCityId): ServerCity => ALL[id];
