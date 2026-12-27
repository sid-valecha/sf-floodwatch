// Los Angeles. Values come from data/la/*.json (checked 2026-12-27); only wording is written here.
// Nothing in this file may point at San Francisco (tests/cities.test.ts checks).
import cityJson from "../../../data/la/city.json" with { type: "json" };
import hotspotsJson from "../../../data/la/hotspots.json" with { type: "json" };
import resourcesJson from "../../../data/la/resources.json" with { type: "json" };
import type { CityConfig, HelpLink } from "./types";

const { map, tide } = cityJson;
const res = resourcesJson;
const link = (id: string) => {
  const l = res.links.find((x) => x.id === id);
  if (!l) throw new Error(`missing LA link ${id}`);
  return l;
};
const fromLink = (id: string, label?: string): HelpLink => ({ label: `${label ?? link(id).title} ↗`, url: link(id).url });

export const LA: CityConfig = {
  id: "la",
  name: cityJson.name,
  shortName: "LA",
  title: "LA Flood Watch",
  description: "Live map of Los Angeles flood risk, official alerts and tides during the storm.",
  path: "/la",
  dataDir: "/data/la",
  // data/la/city.json says its center/zoom still needed a visual check. At 390 px, its zoom 9.8 shows only ~0.3 deg of
  // longitude (Santa Monica to downtown), so the start view is zoomed out to take in the coast and downtown together
  // (checked in a 390x844 viewport). maxBounds comes from the file; wide screens are clamped by it.
  map: {
    center: [-118.34, 34.0],
    zoom: 9.3,
    minZoom: 8.4,
    maxBounds: map.maxBounds as [[number, number], [number, number]],
  },
  layers: { sfpuc: false, drains: false, transit: false, sandbagPins: false, snapshotBadge: false },
  labels: { fema: "FEMA flood zones", hotspots: "Known flood spots", hotspotTag: "Known flood spot · from a published source" },
  risk: {
    sfpuc: false,
    coastalOnlyCoastal: true,
    femaLabel: "FEMA flood zone",
    femaDetail: "in FEMA high-risk flood zone",
    modelNote:
      "LA has no citywide storm-runoff model in this map. Only FEMA flood zones are shown, so a low score does not mean low risk from street or storm-drain flooding.",
  },
  hotspots: hotspotsJson.map((h) => ({
    name: h.name,
    lng: h.lng,
    lat: h.lat,
    why: h.why,
    source: h.source,
    sourceTitle: h.sourceTitle,
  })),
  sandbags: { sites: [], flyTo: [-118.34, 34.0, 9.3] },
  nws: {
    areaName: "Los Angeles",
    forecastUrl: link("nws-lox").url,
    showArea: true,
  },
  tide: {
    station: tide.station,
    stationLabel: "Los Angeles",
    stationUrl: tide.stationUrl,
    note:
      "Low-lying coastal areas (Naples and the Peninsula in Long Beach, Marina del Rey, the Venice Canals, Playa del Rey) face the most risk around these high tides, especially with rain or storm surge. NOAA predictions are astronomical only and exclude surge. NWS forecasts are long range and can change.",
  },
  officialSources: "NWS, NOAA, LA City and County, and CHP",
  disclaimer: "Informational, not an official safety tool. Follow NWS / NotifyLA / LA County alerts. No reports ≠ no flooding.",
  help: {
    alerts: {
      text: `${res.alerts.name}: free City of LA alerts by phone, text or email.`,
      actions: [
        { label: "Sign up ↗", url: res.alerts.signup },
        { label: "About NotifyLA ↗", url: res.alerts.page },
        fromLink("county-ready", "Ready LA County alerts"),
      ],
    },
    report: {
      phone: res.report.phone,
      phoneNote: res.report.phoneDirect,
      page: res.report.web,
      onlineLabel: "MyLA311 online ↗",
      buttonLabel: "Report online (MyLA311) ↗",
      emergency: res.report.emergency,
    },
    sandbags: {
      text: "Free ready-to-fill bags are available at LAFD neighborhood fire stations, up to 25 per household. Call the station first; supplies can run out.",
      links: [
        { label: "LAFD sandbag page ↗", url: res.sandbags.page },
        { label: "Find a fire station ↗", url: res.sandbags.stationsMap },
        { label: "LA County sandbag stations (outside the City of LA) ↗", url: res.sandbags.countyPage },
      ],
    },
    extras: [
      {
        lead: "Storm damage or burn areas.",
        text: "LA County Public Works 24-hour dispatch: 800-675-HELP (4357).",
        link: fromLink("county-pw-dispatch", "Mud and debris flows in burn areas"),
      },
      { lead: "Roads.", link: fromLink("county-road-closures", "LA County road closures") },
    ],
    maps: [
      fromLink("county-flood-zone", "LA County flood zone viewer"),
      fromLink("city-rain-readiness", "City of LA: Rainstorm Readiness & Safety"),
      fromLink("nws-lox"),
    ],
  },
  reportsNote: "X reports are not on for Los Angeles yet.",
};
