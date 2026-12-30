// One config per city. Client-safe: everything here may ship in the browser bundle.
// Server-only values (X query, centroids, NWS points, CHP codes) live in server.ts and reports/.
import type { Hotspot } from "../types";
import type { SandbagSite } from "../resources";

import type { RegionId } from "./regions";

export type CityId = RegionId | "la";

export interface HelpLink {
  label: string;
  url: string;
  /** Same-tab, non-http links such as sms: and tel:. */
  internal?: boolean;
}

export interface CityConfig {
  id: CityId;
  name: string; // "San Francisco"
  shortName: string; // "SF"
  title: string; // "SF Flood Watch"
  description: string;
  /** Canonical path. `/` for SF. */
  path: string;
  /** Where this city's neighborhoods / FEMA / stats files are served from. */
  dataDir: string;
  map: {
    center: [number, number];
    zoom: number;
    minZoom: number;
    maxBounds: [[number, number], [number, number]];
  };
  /** Which layers and rows exist at all. Missing ones are hidden, never shown as empty or "low". */
  layers: {
    sfpuc: boolean;
    drains: boolean;
    transit: boolean;
    sandbagPins: boolean;
    /** Show the "snapshot" badge when reports are served from a snapshot. */
    snapshotBadge: boolean;
  };
  labels: {
    fema: string; // Layers toggle
    hotspots: string; // Layers toggle and popup group name
    hotspotTag: string; // popup heading
  };
  risk: {
    /** Count SFPUC storm-runoff % as a factor. */
    sfpuc: boolean;
    /** Coastal flood alerts and tides apply only to neighborhoods flagged coastal. */
    coastalOnlyCoastal: boolean;
    femaLabel: string;
    femaDetail: string; // follows "<n>% "
    /** Shown on the risk card when a modeled layer does not exist for this city. */
    modelNote?: string;
  };
  hotspots: Hotspot[];
  sandbags: { sites: SandbagSite[]; flyTo: [number, number, number] };
  nws: {
    /** Words after "No active NWS alerts for ". */
    areaName: string;
    forecastUrl: string;
    /** Show each alert's affected area. */
    showArea: boolean;
  };
  tide: {
    station: string;
    stationLabel: string; // "San Francisco"
    stationUrl: string;
    note: string; // paragraph under the tide chart
  };
  /** Words in the "Official" legend line. */
  officialSources: string;
  disclaimer: string; // shown in footer and Help
  help: {
    alerts: { text: string; actions: HelpLink[] };
    report: {
      phone: string;
      phoneNote: string;
      page: string;
      onlineLabel: string; // "report online ↗"
      buttonLabel: string; // "Report online (sf.gov) ↗"
      emergency: string;
    };
    sandbags: { text?: string; rules?: string; links: HelpLink[] };
    extras: { lead: string; text?: string; link: HelpLink }[];
    maps: HelpLink[];
  };
  reportsNote: string;
}
