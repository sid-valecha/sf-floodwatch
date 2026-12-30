// Bay Area: one config per region tab, plus the "All Bay" view. SF keeps its own config (sf.ts).
import hotspotsJson from "../../../data/bay/hotspots.json" with { type: "json" };
import resourcesJson from "../../../data/bay/resources.json" with { type: "json" };
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { getRegion, type PlaceRegion, type RegionId } from "./regions.ts";
// @ts-expect-error TS5097
import { SF } from "./sf.ts";
import type { CityConfig, HelpLink } from "./types";

type NewRegion = Exclude<PlaceRegion, "sf">;
interface Resources {
  alerts: { text: string; actions: HelpLink[] };
  report: { phone: string | null; phoneNote: string; page: string; onlineLabel: string; buttonLabel: string };
  sandbags: { text: string; links: HelpLink[] };
  extras: { lead: string; text?: string; link: HelpLink }[];
  maps: HelpLink[];
}
const RES = resourcesJson as unknown as Record<NewRegion, Resources>;

const DISCLAIMER = "Informational, not an official safety tool. Follow NWS, county alerts and 511. No reports ≠ no flooding.";
const MODEL_NOTE =
  "Outside San Francisco this map has FEMA flood zones but no street storm-drain model, so a low score does not mean low risk from street flooding.";
const FORECAST: Record<Exclude<RegionId, "sf">, string> = {
  bay: "https://www.weather.gov/mtr/",
  peninsula: "https://forecast.weather.gov/MapClick.php?lat=37.563&lon=-122.3255",
  "south-bay": "https://forecast.weather.gov/MapClick.php?lat=37.3382&lon=-121.8863",
  "east-bay": "https://forecast.weather.gov/MapClick.php?lat=37.8044&lon=-122.2712",
  "north-bay": "https://forecast.weather.gov/MapClick.php?lat=37.9735&lon=-122.5311",
};

const hotspotsOf = (id: RegionId) =>
  hotspotsJson
    .filter((h) => id === "bay" || h.region === id)
    .map((h) => ({ name: h.name, lng: h.lng, lat: h.lat, why: h.why, source: h.source, sourceTitle: h.sourceTitle }));

function base(id: Exclude<RegionId, "sf">): Omit<CityConfig, "help"> {
  const r = getRegion(id);
  return {
    id,
    name: r.name,
    shortName: r.tab,
    title: r.title,
    description: `Live flood map for ${r.covers}: flood reports, road flooding, river levels, NWS alerts and flood zones.`,
    path: r.path,
    dataDir: "/data/bay",
    map: { center: [-122.2, 37.75], zoom: 8.4, minZoom: 7, maxBounds: [[-124.6, 36.3], [-120.4, 39.4]] },
    layers: { sfpuc: true, drains: true, transit: true, sandbagPins: true, snapshotBadge: false },
    labels: { fema: "Flood zones (FEMA)", hotspots: "Known flood spots", hotspotTag: "Known flood spot · from a published source" },
    risk: { sfpuc: false, coastalOnlyCoastal: true, femaLabel: "FEMA flood zone", femaDetail: "in FEMA high-risk flood zone", modelNote: MODEL_NOTE },
    hotspots: hotspotsOf(id),
    sandbags: SF.sandbags,
    nws: { areaName: id === "bay" ? "the Bay Area" : `the ${r.name}`, forecastUrl: FORECAST[id], showArea: true },
    tide: {
      ...SF.tide,
      note:
        "Measured and forecast at the San Francisco gauge, the reference the NWS uses for the Bay. Times and heights differ around the Bay (high tide can be up to 90 minutes earlier or later). High tides slow creeks and storm drains from emptying. NOAA predictions are astronomical only and exclude surge.",
    },
    officialSources: "NWS, NOAA, CHP and BART",
    disclaimer: DISCLAIMER,
    reportsNote: "Live X reports are loading.",
  };
}

function regionConfig(id: NewRegion): CityConfig {
  const res = RES[id];
  return {
    ...base(id),
    help: {
      alerts: res.alerts,
      report: { ...res.report, phone: res.report.phone ?? "", emergency: "911" },
      sandbags: res.sandbags,
      extras: res.extras,
      maps: res.maps,
    },
  };
}

export const PENINSULA = regionConfig("peninsula");
export const SOUTH_BAY = regionConfig("south-bay");
export const EAST_BAY = regionConfig("east-bay");
export const NORTH_BAY = regionConfig("north-bay");
const NEW = [PENINSULA, SOUTH_BAY, EAST_BAY, NORTH_BAY];

export const BAY: CityConfig = {
  ...base("bay"),
  hotspots: [...SF.hotspots, ...hotspotsOf("bay")],
  help: {
    alerts: {
      text: "Sign up with your county:",
      actions: [...SF.help.alerts.actions.filter((a) => !a.internal).map((a) => ({ ...a, label: "AlertSF ↗" })), ...NEW.flatMap((c) => c.help.alerts.actions)],
    },
    report: {
      phone: "",
      phoneNote: "",
      page: "https://511.org/",
      onlineLabel: "511.org for road conditions ↗",
      buttonLabel: "511.org road conditions ↗",
      emergency: "911",
    },
    sandbags: { text: "Pick your region's tab, then Help, for local sandbag sites.", links: NEW.flatMap((c) => c.help.sandbags.links.slice(0, 1)) },
    extras: NEW.flatMap((c) => c.help.extras.slice(0, 1).map((x) => ({ ...x, lead: `${c.name}: ${x.lead}` }))),
    maps: NEW.flatMap((c) => c.help.maps.slice(0, 1)),
  },
};
