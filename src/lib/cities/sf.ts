// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { HOTSPOTS } from "../hotspots.ts";
import {
  ADOPT_A_DRAIN,
  ALERTSF,
  FLOODWATER_GRANT,
  HAZARD_DASHBOARD,
  REPORT_FLOODING,
  SANDBAG_SITES,
  SANDBAG_SOURCE,
  SANDBAG_RULES,
  SFPUC_FLOOD_MAP,
// @ts-expect-error TS5097
} from "../resources.ts";
import type { CityConfig } from "./types";

export const SF: CityConfig = {
  id: "sf",
  name: "San Francisco",
  shortName: "SF",
  title: "SF Flood Watch",
  description: "Live map of San Francisco flood reports and flood risk during the storm.",
  path: "/sf",
  dataDir: "/data",
  map: {
    center: [-122.437, 37.765],
    zoom: 11.6,
    minZoom: 10,
    maxBounds: [
      [-122.75, 37.6],
      [-122.25, 37.9],
    ],
  },
  layers: { sfpuc: true, drains: true, transit: true, sandbagPins: true, snapshotBadge: true },
  labels: { fema: "Coastal flood risk (FEMA)", hotspots: "Coastal hotspots", hotspotTag: "Modeled · coastal hotspot" },
  risk: {
    sfpuc: true,
    coastalOnlyCoastal: false,
    femaLabel: "Coastal flood zone",
    femaDetail: "in FEMA high-risk coastal zone",
  },
  hotspots: HOTSPOTS,
  sandbags: { sites: SANDBAG_SITES, flyTo: [-122.43, 37.775, 11.6] },
  nws: {
    areaName: "downtown San Francisco",
    forecastUrl: "https://forecast.weather.gov/MapClick.php?lat=37.7749&lon=-122.4194",
    showArea: false,
  },
  tide: {
    station: "9414290",
    stationLabel: "San Francisco",
    stationUrl: "https://tidesandcurrents.noaa.gov/stationhome.html?id=9414290",
    note:
      "Low-lying shoreline areas (Embarcadero, Mission Creek, Islais Creek, Marina, Ocean Beach parking) face the most risk around these high tides, especially with rain or storm surge. NOAA predictions are astronomical only and exclude surge. NWS forecasts are long range and can change; high tide timing can differ by up to 90 minutes around the Bay.",
  },
  officialSources: "NWS, NOAA, sf.gov and CHP",
  disclaimer: "Informational, not an official safety tool. Follow NWS / AlertSF / 511. No reports ≠ no flooding.",
  help: {
    alerts: {
      text: ALERTSF.text,
      actions: [
        { label: "Text now", url: ALERTSF.sms, internal: true },
        { label: "alertsf.org ↗", url: ALERTSF.web },
      ],
    },
    report: {
      phone: REPORT_FLOODING.phone,
      phoneNote: `${REPORT_FLOODING.phoneOutsideSF} outside SF`,
      page: REPORT_FLOODING.page,
      onlineLabel: "report online ↗",
      buttonLabel: "Report online (sf.gov) ↗",
      emergency: REPORT_FLOODING.emergency,
    },
    sandbags: { rules: SANDBAG_RULES, links: [{ label: "sf.gov/urban-flooding ↗", url: SANDBAG_SOURCE }] },
    extras: [
      { lead: "Adopt a Drain.", link: { label: "adoptadrain.sfwater.org ↗", url: ADOPT_A_DRAIN } },
      { lead: "Property owner?", link: { label: "Floodwater Grant, up to $100k ↗", url: FLOODWATER_GRANT } },
    ],
    maps: [
      { label: "SFPUC 100-Year Storm Flood Risk Map ↗", url: SFPUC_FLOOD_MAP },
      { label: "SF Storm and Flood Hazard dashboard ↗", url: HAZARD_DASHBOARD },
    ],
  },
  reportsNote: "",
};
