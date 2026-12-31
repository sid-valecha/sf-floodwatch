"use client";

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { CityConfig } from "@/lib/cities";
import { PLACE_REGIONS, getRegion, type RegionId } from "@/lib/cities/regions";
import { gaugeRank, type RiverGauge } from "@/lib/conditions/gauges";
import { freshnessOpacity } from "@/lib/freshness";
import type { Report } from "@/lib/types";
import type { RoadIncident } from "@/lib/conditions/types";

export type LayerKey = "sfpuc" | "fema" | "hotspots" | "reports" | "radar" | "alerts" | "drains" | "sandbags" | "chp" | "gauges";
export type LayerVisibility = Record<LayerKey, boolean>;

// Map-layer ids grouped by toggle key.
const LAYER_IDS: Record<LayerKey, string[]> = {
  sfpuc: ["sfpuc-fill", "sfpuc-line"],
  fema: PLACE_REGIONS.flatMap((r) => [`fema-fill-${r}`, `fema-line-${r}`]),
  hotspots: ["hotspots-halo", "hotspots-dot"],
  reports: ["reports-halo", "reports-dot"],
  radar: ["radar"],
  alerts: ["alerts-fill", "alerts-line"],
  drains: ["drains-dot"],
  sandbags: ["sandbags-dot"],
  chp: ["chp-ring", "chp-dot"],
  gauges: ["gauges-dot"],
};

// Visual language: MODELED = cyan/blue fills, OFFICIAL = amber, OBSERVED = hot pink pins.
export const COLORS = {
  modeled: "#38bdf8",
  modeledStrong: "#2563eb",
  official: "#f59e0b",
  observed: "#f43f5e",
  news: "#e879f9",
  call311: "#fda4af",
};

const STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

/** HTML-escape text that goes into a MapLibre popup (setHTML). */
function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

interface Props {
  city: CityConfig;
  visibility: LayerVisibility;
  reports: Report[];
  radarTileUrl: string | null;
  alertsGeoJSON: GeoJSON.FeatureCollection | null;
  sandbagSites: { id: string; lng: number; lat: number }[];
  roadIncidents: RoadIncident[];
  onSelectChp: (id: string) => void;
  gauges: RiverGauge[];
  onSelectGauge: (id: string) => void;
  /** Region the map frames; `key` changes when the tab is tapped again. */
  frame: { region: RegionId; key: number };
  onSelectSandbag: (id: string) => void;
  onSelectReport: (r: Report) => void;
  onSelectNeighborhood: (name: string, lngLat: [number, number]) => void;
  selectedNhood?: string | null;
  flyTo?: { lng: number; lat: number; zoom?: number; padBottom?: number; key: number } | null;
}

function reportsToGeoJSON(reports: Report[]): GeoJSON.FeatureCollection {
  const now = Date.now();
  return {
    type: "FeatureCollection",
    features: reports.map((r) => ({
      type: "Feature",
      id: r.id,
      geometry: { type: "Point", coordinates: [r.lng, r.lat] },
      properties: {
        id: r.id,
        source: r.source,
        severity: r.severity,
        opacity: freshnessOpacity(r.createdAt, now),
        approximate: r.approximate,
      },
    })),
  };
}

export default function FloodMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const loaded = useRef(false);
  const latest = useRef(props);
  // Before every other effect, so map handlers and effects below always see the current props.
  useLayoutEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (!container.current) return;
    // The bundler can't follow MapLibre's `new URL("./maplibre-gl-worker.mjs", import.meta.url)`,
    // so the worker is copied to /public at build time (see "prebuild") and pointed to explicitly.
    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    const city = latest.current.city;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE,
      bounds: getRegion(latest.current.frame.region).bounds,
      fitBoundsOptions: { padding: framePadding() },
      minZoom: city.map.minZoom,
      maxBounds: city.map.maxBounds,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // Phones pinch to zoom; buttons only where there is a mouse.
    if (window.matchMedia("(pointer: fine)").matches) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }),
      "bottom-right",
    );

    // The credit starts expanded and would cover the disclaimer on a phone: start it as the (i) button.
    map.once("load", () => container.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));

    map.on("load", () => {
      // Insert data layers under the basemap labels so street names stay readable.
      const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;

      // Neighborhoods: invisible fill for hit-testing + faint outlines.
      map.addSource("nhoods", { type: "geojson", data: `${city.dataDir}/neighborhoods.geojson` });
      map.addLayer(
        { id: "nhoods-fill", type: "fill", source: "nhoods", paint: { "fill-color": "#000", "fill-opacity": 0 } },
        firstSymbol,
      );
      map.addLayer(
        {
          id: "nhoods-line",
          type: "line",
          source: "nhoods",
          paint: { "line-color": "#94a3b8", "line-opacity": 0.25, "line-width": 0.8 },
        },
        firstSymbol,
      );

      // Selected neighborhood outline (filter set via applyAll).
      map.addLayer({
        id: "nhoods-selected",
        type: "line",
        source: "nhoods",
        filter: ["==", ["get", "nhood"], ""],
        paint: { "line-color": "#ffffff", "line-width": 2 },
      });

      // MODELED: FEMA flood zones. One file per region, loaded when its tab is chosen or it is in view zoomed in,
      // so a phone on cellular never downloads all five.
      const addFema = () => {
        const v = map.getBounds();
        const zoomedIn = map.getZoom() >= 10;
        const chosen = latest.current.frame.region;
        for (const r of PLACE_REGIONS) {
          const src = `fema-${r}`;
          const region = getRegion(r);
          const [[w, s], [e, n]] = region.floodBounds ?? region.bounds;
          if (map.getSource(src)) continue;
          if (r !== chosen && (!zoomedIn || v.getWest() > e || v.getEast() < w || v.getSouth() > n || v.getNorth() < s)) continue;
          map.addSource(src, { type: "geojson", data: `${city.dataDir}/fema-${r}.geojson` });
          const below = map.getLayer("sfpuc-fill") ? "sfpuc-fill" : firstSymbol;
          map.addLayer(
            {
              id: `fema-fill-${r}`,
              type: "fill",
              source: src,
              paint: {
                "fill-color": ["match", ["get", "risk"], "high", COLORS.modeledStrong, "#1e3a8a"],
                "fill-opacity": ["match", ["get", "risk"], "high", 0.4, 0.25],
              },
            },
            below,
          );
          map.addLayer(
            {
              id: `fema-line-${r}`,
              type: "line",
              source: src,
              paint: { "line-color": COLORS.modeledStrong, "line-width": 0.6, "line-opacity": 0.6 },
            },
            below,
          );
          applyVisibility(map, latest.current.visibility);
        }
      };

      // MODELED: SFPUC 100-year storm runoff risk zone (San Francisco only).
      if (city.layers.sfpuc) {
        map.addSource("sfpuc", { type: "geojson", data: "/data/sfpuc-100yr.geojson" });
        map.addLayer(
          {
            id: "sfpuc-fill",
            type: "fill",
            source: "sfpuc",
            paint: { "fill-color": COLORS.modeled, "fill-opacity": 0.38 },
          },
          firstSymbol,
        );
        map.addLayer(
          {
            id: "sfpuc-line",
            type: "line",
            source: "sfpuc",
            paint: { "line-color": COLORS.modeled, "line-width": 0.7, "line-opacity": 0.8 },
          },
          firstSymbol,
        );
      }

      // OFFICIAL: NWS alert polygons (filled in later via setData).
      map.addSource("alerts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "alerts-fill",
        type: "fill",
        source: "alerts",
        paint: { "fill-color": COLORS.official, "fill-opacity": 0.08 },
      });
      map.addLayer({
        id: "alerts-line",
        type: "line",
        source: "alerts",
        paint: { "line-color": COLORS.official, "line-width": 1.2, "line-opacity": 0.8, "line-dasharray": [2, 2] },
      });

      // MODELED: hand-placed hotspots (coastal for SF; known flood spots with a source for LA).
      map.addSource("hotspots", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: city.hotspots.map((h) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [h.lng, h.lat] },
            properties: { name: h.name, why: h.why, source: h.source ?? "", sourceTitle: h.sourceTitle ?? "" },
          })),
        },
      });
      map.addLayer({
        id: "hotspots-halo",
        type: "circle",
        minzoom: 9.5,
        source: "hotspots",
        paint: { "circle-radius": 14, "circle-color": COLORS.modeled, "circle-opacity": 0.15 },
      });
      map.addLayer({
        id: "hotspots-dot",
        type: "circle",
        minzoom: 9.5,
        source: "hotspots",
        paint: {
          "circle-radius": 5,
          "circle-color": "#0f172a",
          "circle-stroke-color": COLORS.modeled,
          "circle-stroke-width": 2,
        },
      });

      // OBSERVED: report pins.
      map.addSource("reports", { type: "geojson", data: reportsToGeoJSON(latest.current.reports) });
      map.addLayer({
        id: "reports-halo",
        type: "circle",
        source: "reports",
        paint: {
          "circle-radius": ["match", ["get", "severity"], "high", 20, "med", 15, 11],
          "circle-color": ["match", ["get", "source"], "news", COLORS.news, "311", COLORS.call311, COLORS.observed],
          "circle-opacity": ["*", 0.22, ["get", "opacity"]],
          "circle-blur": 0.4,
        },
      });
      map.addLayer({
        id: "reports-dot",
        type: "circle",
        source: "reports",
        paint: {
          "circle-radius": ["match", ["get", "severity"], "high", 8, "med", 7, 6],
          "circle-color": ["match", ["get", "source"], "news", COLORS.news, "311", COLORS.call311, COLORS.observed],
          "circle-opacity": ["get", "opacity"],
          "circle-stroke-color": "#fff",
          "circle-stroke-width": ["case", ["get", "approximate"], 0.5, 1.5],
          "circle-stroke-opacity": ["get", "opacity"],
        },
      });

      // OFFICIAL: sandbag pickup sites (amber, dark stroke). Under report pins.
      map.addSource("sandbags", { type: "geojson", data: sandbagsToGeoJSON(latest.current.sandbagSites) });
      map.addLayer(
        {
          id: "sandbags-dot",
          type: "circle",
          minzoom: 9.5,
          source: "sandbags",
          paint: {
            "circle-radius": 8,
            "circle-color": COLORS.official,
            "circle-stroke-color": "#0f172a",
            "circle-stroke-width": 2.5,
          },
        },
        "reports-halo",
      );

      // OFFICIAL: CHP roadway flooding (amber ring + dot, distinct from solid sandbag pins). Under report pins.
      map.addSource("chp", { type: "geojson", data: chpToGeoJSON(latest.current.roadIncidents) });
      map.addLayer(
        {
          id: "chp-ring",
          type: "circle",
          source: "chp",
          paint: {
            "circle-radius": 11,
            "circle-color": COLORS.official,
            "circle-opacity": ["*", 0.18, ["get", "opacity"]],
            "circle-stroke-color": COLORS.official,
            "circle-stroke-width": 2.5,
            "circle-stroke-opacity": ["get", "opacity"],
          },
        },
        "reports-halo",
      );
      map.addLayer(
        {
          id: "chp-dot",
          type: "circle",
          source: "chp",
          paint: {
            "circle-radius": 3.5,
            "circle-color": COLORS.official,
            "circle-opacity": ["get", "opacity"],
          },
        },
        "reports-halo",
      );

      // OFFICIAL: river gauges near or above flood stage. Bigger and darker = higher category.
      map.addSource("gauges", { type: "geojson", data: gaugesToGeoJSON(latest.current.gauges) });
      map.addLayer(
        {
          id: "gauges-dot",
          type: "circle",
          source: "gauges",
          paint: {
            "circle-radius": ["match", ["get", "rank"], 4, 11, 3, 9.5, 2, 8, 6],
            "circle-color": ["match", ["get", "rank"], 4, "#c2410c", 3, "#ea580c", 2, "#f59e0b", "#fde68a"],
            "circle-stroke-color": "#e0f2fe",
            "circle-stroke-width": 2,
          },
        },
        "reports-halo",
      );

      loaded.current = true;
      applyAll(map, latest.current);
      addFema();
      map.on("moveend", addFema);

      // MODELED: storm drains. Fetched lazily, only once the user zooms in close,
      // so phones don't download it at the city view.
      const addDrains = () => {
        if (!city.layers.drains) return;
        if (map.getSource("drains")) return;
        map.addSource("drains", { type: "geojson", data: "/data/storm-drains.geojson" });
        // Sit below hotspots and report pins.
        const beforeId = map.getLayer("hotspots-halo") ? "hotspots-halo" : map.getLayer("reports-halo") ? "reports-halo" : undefined;
        map.addLayer({
          id: "drains-dot",
          type: "circle",
          source: "drains",
          minzoom: 15,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 15, 2, 18, 3],
            "circle-color": COLORS.modeled,
            "circle-opacity": 0.7,
            "circle-stroke-color": "#0f172a",
            "circle-stroke-width": 0.5,
          },
        }, beforeId);
        applyVisibility(map, latest.current.visibility);
      };
      // San Francisco is the only place with a storm-drain file (2.5 MB): load it only when zoomed in there.
      const onDrainMove = () => {
        const c = map.getCenter();
        const [[w, s], [e, n]] = getRegion("sf").bounds;
        if (map.getZoom() < 14.5 || c.lng < w || c.lng > e || c.lat < s || c.lat > n) return;
        map.off("moveend", onDrainMove);
        addDrains();
      };
      if (city.layers.drains) map.on("moveend", onDrainMove);
    });

    // Report pins win over neighborhoods; neighborhoods open the risk card.
    map.on("click", (e) => {
      const hits = map.queryRenderedFeatures(
        [
          [e.point.x - 10, e.point.y - 10],
          [e.point.x + 10, e.point.y + 10],
        ],
        { layers: ["reports-dot", "chp-ring", "chp-dot", "gauges-dot", "sandbags-dot", "hotspots-dot"].filter((id) => map.getLayer(id)) },
      );
      const rep = hits.find((h) => h.layer.id === "reports-dot");
      if (rep) {
        const r = latest.current.reports.find((x) => x.id === rep.properties.id);
        if (r) return latest.current.onSelectReport(r);
      }
      const chp = hits.find((h) => h.layer.id === "chp-ring" || h.layer.id === "chp-dot");
      if (chp) return latest.current.onSelectChp(String(chp.properties.id));
      const ga = hits.find((h) => h.layer.id === "gauges-dot");
      if (ga) return latest.current.onSelectGauge(String(ga.properties.id));
      const sb = hits.find((h) => h.layer.id === "sandbags-dot");
      if (sb) return latest.current.onSelectSandbag(String(sb.properties.id));
      const hs = hits.find((h) => h.layer.id === "hotspots-dot");
      if (hs) {
        new maplibregl.Popup({ closeButton: false, className: "fw-popup" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div class="text-[11px] uppercase tracking-wide text-sky-300">${esc(city.labels.hotspotTag)}</div><div class="font-semibold">${esc(hs.properties.name)}</div><div class="text-slate-300 text-xs">${esc(hs.properties.why)}</div>${
              hs.properties.source && /^https?:\/\//.test(String(hs.properties.source))
                ? `<a class="mt-1 inline-block text-xs text-amber-300 underline underline-offset-2" href="${esc(hs.properties.source)}" target="_blank" rel="noopener noreferrer">Source: ${esc(hs.properties.sourceTitle || "link")} ↗</a>`
                : ""
            }`,
          )
          .addTo(map);
        return;
      }
      const nh = map.queryRenderedFeatures(e.point, { layers: ["nhoods-fill"] })[0];
      if (nh) latest.current.onSelectNeighborhood(nh.properties.nhood, [e.lngLat.lng, e.lngLat.lat]);
    });
    map.on("mousemove", "reports-dot", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "reports-dot", () => (map.getCanvas().style.cursor = ""));
    map.on("mousemove", "chp-ring", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "chp-ring", () => (map.getCanvas().style.cursor = ""));
    map.on("mousemove", "sandbags-dot", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "sandbags-dot", () => (map.getCanvas().style.cursor = ""));

    return () => {
      loaded.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Separate effects so setData only runs when its own input changes.
  const { reports, alertsGeoJSON, radarTileUrl, visibility, selectedNhood, sandbagSites, roadIncidents, gauges, frame } = props;
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applySelected(map, selectedNhood);
  }, [selectedNhood]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applyReports(map, reports);
  }, [reports]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applySandbags(map, sandbagSites);
  }, [sandbagSites]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applyChp(map, roadIncidents);
  }, [roadIncidents]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applyGauges(map, gauges);
  }, [gauges]);
  // Tab change (or a second tap on the same tab): frame that region. The first frame comes from the constructor.
  const framed = useRef(frame.key);
  useEffect(() => {
    if (framed.current === frame.key) return;
    framed.current = frame.key;
    mapRef.current?.fitBounds(getRegion(frame.region).bounds, { padding: framePadding(), duration: 900 });
  }, [frame]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) applyAlerts(map, alertsGeoJSON);
  }, [alertsGeoJSON]);
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) {
      applyRadar(map, radarTileUrl);
      applyVisibility(map, visibility);
    }
  }, [radarTileUrl, visibility]);

  useEffect(() => {
    const f = props.flyTo;
    if (f && mapRef.current) mapRef.current.flyTo({
        center: [f.lng, f.lat],
        zoom: f.zoom ?? 15,
        padding: { top: 0, left: 0, right: 0, bottom: f.padBottom ?? 0 },
        essential: true,
      });
  }, [props.flyTo]);

  // MapLibre adds `.maplibregl-map { position: relative }` to the container, which would override
  // `absolute inset-0` and collapse it to 0px tall. So position a wrapper and size the container to it.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" />
    </div>
  );
}

function sandbagsToGeoJSON(sites: { id: string; lng: number; lat: number }[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: sites.map((s) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      properties: { id: s.id },
    })),
  };
}

function applySandbags(map: MLMap, sites: { id: string; lng: number; lat: number }[]) {
  (map.getSource("sandbags") as GeoJSONSource | undefined)?.setData(sandbagsToGeoJSON(sites));
}

function chpToGeoJSON(items: RoadIncident[]): GeoJSON.FeatureCollection {
  const now = Date.now();
  return {
    type: "FeatureCollection",
    features: items.map((i) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [i.lng, i.lat] },
      properties: { id: i.id, opacity: freshnessOpacity(i.createdAt, now) },
    })),
  };
}

function applyChp(map: MLMap, items: RoadIncident[]) {
  (map.getSource("chp") as GeoJSONSource | undefined)?.setData(chpToGeoJSON(items));
}

function gaugesToGeoJSON(items: RiverGauge[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: items.map((g) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [g.lng, g.lat] },
      properties: { id: g.id, rank: gaugeRank(g.category) },
    })),
  };
}

function applyGauges(map: MLMap, items: RiverGauge[]) {
  (map.getSource("gauges") as GeoJSONSource | undefined)?.setData(gaugesToGeoJSON(items));
}

/** Room for the header and the bottom bar, so a region is framed in the visible part of a phone screen. */
function framePadding() {
  return { top: 130, bottom: 150, left: 14, right: 14 };
}

function applyAll(map: MLMap, p: Props) {
  applyGauges(map, p.gauges);
  applyChp(map, p.roadIncidents);
  applySandbags(map, p.sandbagSites);
  applySelected(map, p.selectedNhood);
  applyReports(map, p.reports);
  applyAlerts(map, p.alertsGeoJSON);
  applyRadar(map, p.radarTileUrl);
  applyVisibility(map, p.visibility);
}

function applySelected(map: MLMap, name: string | null | undefined) {
  if (map.getLayer("nhoods-selected")) map.setFilter("nhoods-selected", ["==", ["get", "nhood"], name ?? ""]);
}

function applyReports(map: MLMap, reports: Report[]) {
  (map.getSource("reports") as GeoJSONSource | undefined)?.setData(reportsToGeoJSON(reports));
}

function applyAlerts(map: MLMap, alerts: GeoJSON.FeatureCollection | null) {
  if (alerts) (map.getSource("alerts") as GeoJSONSource | undefined)?.setData(alerts);
}

// Radar raster: swap the tile source when the frame URL changes.
function applyRadar(map: MLMap, url: string | null) {
  const src = map.getSource("radar") as maplibregl.RasterTileSource | undefined;
  const currentUrl = src ? (src as unknown as { tiles?: string[] }).tiles?.[0] : undefined;
  if (url && currentUrl !== url) {
    if (map.getLayer("radar")) map.removeLayer("radar");
    if (src) map.removeSource("radar");
    map.addSource("radar", { type: "raster", tiles: [url], tileSize: 256, maxzoom: 7 });
    map.addLayer(
      { id: "radar", type: "raster", source: "radar", paint: { "raster-opacity": 0.55 } },
      map.getLayer("alerts-fill") ? "alerts-fill" : undefined,
    );
  }
}

function applyVisibility(map: MLMap, visibility: LayerVisibility) {
  for (const [key, ids] of Object.entries(LAYER_IDS) as [LayerKey, string[]][]) {
    for (const id of ids) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility[key] ? "visible" : "none");
    }
  }
}
