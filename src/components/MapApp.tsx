"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { LayerKey, LayerVisibility, PinRef } from "./FloodMap";
import { ReportSheet } from "./ReportSheet";
import { ConditionsBanner } from "./ConditionsBanner";
import { NEAR, RiskCard, type NearbyItems } from "./RiskCard";
import { GaugeSheet } from "./GaugeSheet";
import { PileSheet } from "./PileSheet";
import { PinIcon } from "./PinIcon";
import { isStanding, LiveFeed, type FeedItem } from "./LiveFeed";
import { RegionBar } from "./RegionBar";
import { ChpSheet, HelpSheet, SandbagSheet, TideSheet, TransitSheet } from "./HelpSheet";
import { sandbagStatus, type SandbagView } from "@/lib/resources";
import { getCity, type CityConfig } from "@/lib/cities";
import { REGIONS, getRegion, regionFromPath, type PlaceRegion, type RegionId } from "@/lib/cities/regions";
import { scoreNeighborhood, type NeighborhoodStats, type RiskConditions } from "@/lib/risk";
import type { ConditionsPayload } from "@/lib/conditions/types";
import { useConditions, useLive, useRadarTileUrl } from "@/lib/conditions/client";
import { useTransit } from "@/lib/transit/client";
import { gaugeRank } from "@/lib/conditions/gauges";
import { ageMs, formatAge, maxAgeMs } from "@/lib/freshness";
import { findNeighborhood, type NhoodFeature } from "@/lib/geo";
import { closestPlace, nearby, type LngLat } from "@/lib/nearby";
import { PINS, type PinKind } from "@/lib/pins";
import type { Report, ReportsPayload } from "@/lib/types";

const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-[#0b0f17]" />,
});

type Toggle = { key: LayerKey; label: string; kind: "observed" | "official" | "modeled" };
/** Layers menu for a city: a layer the city has no data for is left out, never shown as an empty toggle. */
function togglesFor(city: CityConfig): Toggle[] {
  const all: (Toggle & { show: boolean })[] = [
    { key: "reports", label: "Live reports", kind: "observed", show: true },
    { key: "alerts", label: "NWS alerts", kind: "official", show: true },
    { key: "sandbags", label: "Sandbag pickup", kind: "official", show: city.layers.sandbagPins },
    { key: "chp", label: "Road flooding", kind: "official", show: true },
    { key: "gauges", label: "Rivers near flood stage", kind: "official", show: true },
    { key: "radar", label: "Rain radar", kind: "official", show: true },
    { key: "sfpuc", label: "Storm flood risk (SF only)", kind: "modeled", show: city.layers.sfpuc },
    { key: "fema", label: city.labels.fema, kind: "modeled", show: true },
    { key: "hotspots", label: city.labels.hotspots, kind: "modeled", show: true },
    { key: "drains", label: "Storm drains (SF, zoom in)", kind: "modeled", show: city.layers.drains },
  ];
  return all.filter((t) => t.show);
}

const PT = "America/Los_Angeles";
function hourLabel(iso: string) {
  return new Date(iso)
    .toLocaleTimeString("en-US", { hour: "numeric", timeZone: PT })
    .replace(" ", "")
    .toLowerCase();
}
function toRiskConditions(c: ConditionsPayload | null): RiskConditions {
  const rain = c?.rain;
  let rainWindow: string | null = null;
  if (rain?.windowStart && rain.windowEnd) {
    const a = hourLabel(rain.windowStart);
    const b = hourLabel(rain.windowEnd);
    rainWindow = a === b ? a : a.slice(-2) === b.slice(-2) ? `${a.slice(0, -2)}–${b}` : `${a}–${b}`;
  }
  return {
    rainPeakChance: rain?.peakChance ?? null,
    rainWindow,
    rainInchesNext6h: null,
    alerts: (c?.alerts ?? []).map((a) => ({ event: a.event, geometry: a.geometry })),
    nextHighTide: c?.tide.nextHigh ? { time: c.tide.nextHigh.time, ft: c.tide.nextHigh.heightFt } : null,
  };
}

/** `at` is the phone's position when the card came from "Near me". It stays in the page. */
type PlaceSheet = { type: "nhood"; name: string; at?: LngLat };
/** `from`: the area card this one was opened from, so closing it goes back there. */
type Sheet =
  | { type: "report"; report: Report; from?: PlaceSheet }
  | PlaceSheet
  | { type: "help" }
  | { type: "tides" }
  | { type: "transit" }
  | { type: "sandbag"; id: string }
  | { type: "chp"; id: string; from?: PlaceSheet }
  | { type: "gauge"; id: string; from?: PlaceSheet }
  | null;
type FlyTo = { lng: number; lat: number; zoom?: number; padBottom?: number; key: number };

const KIND_STYLE = {
  observed: "bg-rose-500",
  official: "bg-amber-400",
  modeled: "bg-sky-400",
};

type WindowKey = "30m" | "1h" | "3h" | "6h" | "all";
const WINDOWS: { key: WindowKey; label: string; ms: number }[] = [
  { key: "30m", label: "30m", ms: 30 * 60_000 },
  { key: "1h", label: "1h", ms: 60 * 60_000 },
  { key: "3h", label: "3h", ms: 3 * 60 * 60_000 },
  { key: "6h", label: "6h", ms: 6 * 60 * 60_000 },
  { key: "all", label: "All", ms: Infinity },
];
const WINDOW_NAME: Record<WindowKey, string> = { "30m": "Last 30 min", "1h": "Last hour", "3h": "Last 3 hours", "6h": "Last 6 hours", all: "All updates" };

const spotOf = (it: FeedItem) => (it.kind === "report" ? it.r : it.kind === "road" ? it.i : it.g);

// The map, its layers and its data always cover the whole Bay. The region tab decides what is framed, listed and counted.
const MAP = getCity("bay");
const toggles = togglesFor(MAP);
type PlaceStats = NeighborhoodStats & { region: PlaceRegion };

export default function MapApp({ initialRegion }: { initialRegion: RegionId }) {
  const [frame, setFrame] = useState<{ region: RegionId; key: number }>({ region: initialRegion, key: 0 });
  const regionId = frame.region;
  const region = getRegion(regionId);
  const city = getCity(regionId);
  const [visibility, setVisibility] = useState<LayerVisibility>({
    reports: true,
    alerts: true,
    radar: false, // loud, and easy to mistake for flooding: one tap away in Layers
    sfpuc: true,
    fema: true,
    hotspots: true,
    drains: true,
    sandbags: true,
    chp: true,
    gauges: true,
  });
  const [layersOpen, setLayersOpen] = useState(false);
  const [payload, setPayload] = useState<ReportsPayload | null>(null);
  const [reportsFailed, setReportsFailed] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  /** Pins that sat under one tap. Stays while one of them is open, so closing that card returns to the list. */
  const [pile, setPile] = useState<FeedItem[] | null>(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [stats, setStats] = useState<Record<string, PlaceStats> | null>(null);
  const [flyTo, setFlyTo] = useState<FlyTo | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // Not remembered between visits: a filter left on would make a later visit look falsely quiet.
  const [windowKey, setWindowKey] = useState<WindowKey>("6h");
  const [windowOpen, setWindowOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [locateNote, setLocateNote] = useState("");
  const [noMatch, setNoMatch] = useState("");

  useEffect(() => {
    const t0 = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const delays = [5_000, 15_000, 30_000];
    const load = (attempt: number) => {
      fetch(`${MAP.dataDir}/neighborhood-stats.json`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("stats " + r.status))))
        .then((j) => {
          if (!cancelled) setStats(j);
        })
        .catch(() => {
          if (!cancelled) timer = setTimeout(() => load(attempt + 1), delays[Math.min(attempt, delays.length - 1)]);
        });
    };
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let repoll: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let repolls = 0;
    const load = (): Promise<void> =>
      fetch("/api/reports")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("reports " + r.status))))
        .then((p: ReportsPayload | null) => {
          if (cancelled) return;
          if (!p || !Array.isArray(p.reports)) throw new Error("bad payload");
          setReportsFailed(false);
          // Snapshot served while live data loads: look again every 20 s, a few times.
          if (p.mode === "snapshot" && repolls < 5) {
            repolls++;
            clearTimeout(repoll);
            repoll = setTimeout(() => void load(), 20_000);
          }
          // Stale hiding (12h X, 24h news) happens in the `reports` memo against the ticking `now`.
          // A server that just started has no X reports yet: never let it wipe out the ones on screen (they age out by themselves).
          setPayload((prev) => (p.mode === "snapshot" && prev?.mode === "live" ? prev : p));
        })
        .catch(() => {
          if (cancelled) return;
          setReportsFailed(true);
          clearTimeout(retry);
          retry = setTimeout(() => void load(), 25_000);
        });
    void load();
    const t = setInterval(() => void load(), 2 * 60_000); // the shared CDN copy answers most of these
    return () => {
      cancelled = true;
      clearTimeout(repoll);
      clearTimeout(retry);
      clearInterval(t);
    };
  }, []);

  // A back/forward press lands on another region's path without a reload.
  useEffect(() => {
    const onPop = () => {
      setSheet(null);
      setFrame((f) => ({ region: regionFromPath(window.location.pathname), key: f.key + 1 }));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    document.title = region.title;
  }, [region.title]);

  const { data: bayConditions } = useConditions("bay"); // alert areas on the map
  const { data: conditions, failed: conditionsFailed } = useConditions(regionId); // banner
  const { data: live, failed: liveFailed } = useLive();
  const { data: transit, failed: transitFailed } = useTransit("bay");
  const radarTileUrl = useRadarTileUrl();
  // All recent reports (per-source max age). Risk scoring always uses this unfiltered list.
  const allReports = useMemo(
    () =>
      (now > 0 ? [...(payload?.reports ?? []), ...(live?.calls ?? [])] : [])
        .filter((r) => ageMs(r.createdAt, now) < maxAgeMs(r.source))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [payload, live, now],
  );
  const windowDef = WINDOWS.find((w) => w.key === windowKey) ?? WINDOWS[4];
  // Display list (map pins, feed, counts) narrowed by the time window.
  const reports = useMemo(
    () => allReports.filter((r) => r.evacuation || r.closed || ageMs(r.createdAt, now) <= windowDef.ms),
    [allReports, windowDef, now],
  );
  // Status depends on `now` (state, refreshed each minute); past one-day sites drop out.
  const sandbags = useMemo<SandbagView[]>(
    () =>
      now > 0
        ? MAP.sandbags.sites.map((s) => ({ ...s, status: sandbagStatus(s, now) })).filter((s) => s.status.upcoming)
        : [],
    [now],
  );
  // CHP incidents: hidden after 12h like X posts, and by the time window. Risk uses the unfiltered feed (its own 2h rule).
  // Caltrans closures stay until Caltrans reopens the road.
  const allRoads = useMemo(() => (now > 0 ? (live?.roadIncidents ?? []).filter((i) => ageMs(i.createdAt, now) < maxAgeMs("x")) : []), [live, now]);
  const roadIncidents = useMemo(
    () => allRoads.filter((i) => i.agency === "caltrans" || ageMs(i.createdAt, now) <= windowDef.ms),
    [allRoads, now, windowDef],
  );
  const gauges = useMemo(() => live?.gauges ?? [], [live]);
  // Hand-confirmed evacuation orders, whatever the time filter says.
  const evacuations = useMemo(
    () => allReports.filter((r) => r.evacuation && ageMs(r.createdAt, now) < maxAgeMs("x") && (regionId === "bay" || r.region === regionId)),
    [allReports, now, regionId],
  );
  const regionOfReport = useCallback((r: Report) => r.region ?? stats?.[r.neighborhood]?.region ?? null, [stats]);
  // Everything live, per region: evacuations, closed roads, rivers flooding now, then newest first.
  const feeds = useMemo(() => {
    const all: { region: PlaceRegion | null; item: FeedItem }[] = [
      ...reports.map((r) => ({ region: regionOfReport(r), item: { kind: "report" as const, at: r.createdAt, r } })),
      ...roadIncidents.map((i) => ({ region: i.region ?? null, item: { kind: "road" as const, at: i.createdAt, i } })),
      ...gauges.map((g) => ({ region: g.region, item: { kind: "gauge" as const, at: g.observedAt, g } })),
    ];
    const lead = (f: FeedItem) => (isStanding(f) ? (f.kind === "report" && f.r.evacuation ? 20 : 10) : f.kind === "gauge" && gaugeRank(f.g.category) >= 2 ? gaugeRank(f.g.category) : f.kind === "gauge" ? -1 : 0);
    all.sort((a, b) => lead(b.item) - lead(a.item) || Date.parse(b.item.at) - Date.parse(a.item.at));
    return Object.fromEntries(REGIONS.map((x) => [x.id, all.filter((e) => x.id === "bay" || e.region === x.id).map((e) => e.item)])) as Record<RegionId, FeedItem[]>;
  }, [reports, roadIncidents, gauges, regionOfReport]);
  const counts = useMemo(() => Object.fromEntries(REGIONS.map((x) => [x.id, feeds[x.id].length])) as Record<RegionId, number>, [feeds]);
  const older = useMemo(() => {
    const here = (r: PlaceRegion | null | undefined) => regionId === "bay" || r === regionId;
    const shown = new Set<unknown>([...reports, ...roadIncidents]);
    return allReports.filter((r) => !shown.has(r) && here(regionOfReport(r))).length + allRoads.filter((i) => !shown.has(i) && here(i.region)).length;
  }, [allReports, allRoads, reports, roadIncidents, regionId, regionOfReport]);
  const sandbagPins = useMemo(() => sandbags.map(({ id, lng, lat }) => ({ id, lng, lat })), [sandbags]);
  const names = useMemo(() => (stats ? Object.keys(stats).sort() : []), [stats]);

  const fly = useCallback((lng: number, lat: number, zoom: number) => {
    setFlyTo({ lng, lat, zoom, padBottom: Math.round(window.innerHeight * 0.38), key: Date.now() });
  }, []);
  const closeOverlays = useCallback(() => {
    setPile(null);
    setFeedOpen(false);
    setLayersOpen(false);
    setSearchOpen(false);
    setWindowOpen(false);
    setLocateNote("");
  }, []);
  const openReport = useCallback(
    (r: Report) => {
      closeOverlays();
      setSheet({ type: "report", report: r });
      fly(r.lng, r.lat, 15);
    },
    [fly, closeOverlays],
  );
  const openSandbag = useCallback(
    (id: string) => {
      closeOverlays();
      setNow(Date.now());
      setSheet({ type: "sandbag", id });
      const s = MAP.sandbags.sites.find((x) => x.id === id);
      if (s) fly(s.lng, s.lat, 14.5);
    },
    [fly, closeOverlays],
  );
  const openChp = useCallback(
    (id: string) => {
      closeOverlays();
      setNow(Date.now());
      setSheet({ type: "chp", id });
    },
    [closeOverlays],
  );
  const openGauge = useCallback(
    (id: string) => {
      closeOverlays();
      setNow(Date.now());
      setSheet({ type: "gauge", id });
    },
    [closeOverlays],
  );
  const openFeedItem = (it: FeedItem) => {
    if (it.kind === "report") return openReport(it.r);
    if (it.kind === "road") {
      openChp(it.i.id);
      fly(it.i.lng, it.i.lat, 13.5);
    } else {
      openGauge(it.g.id);
      fly(it.g.lng, it.g.lat, 12.5);
    }
  };
  const openFromPlace = (it: FeedItem) => {
    const from = sheet?.type === "nhood" ? sheet : undefined;
    openFeedItem(it);
    setSheet((s) => (s?.type === "report" || s?.type === "chp" || s?.type === "gauge" ? { ...s, from } : s));
  };
  const openFromPile = (it: FeedItem) => {
    openFeedItem(it);
    setPile(pile);
  };
  const openPins = (pins: PinRef[]) => {
    if (pins.length === 1 && pins[0].kind === "sandbag") return openSandbag(pins[0].id);
    const items = feeds.bay.filter((it) => {
      const id = it.kind === "report" ? it.r.id : it.kind === "road" ? it.i.id : it.g.id;
      return pins.some((p) => p.kind === it.kind && p.id === id);
    });
    if (!items.length) {
      const bag = pins.find((p) => p.kind === "sandbag");
      return bag ? openSandbag(bag.id) : undefined;
    }
    if (items.length === 1) return openFeedItem(items[0]);
    closeOverlays();
    setSheet(null);
    setPile(items);
  };
  const chooseRegion = (id: RegionId) => {
    const path = getRegion(id).path;
    if (window.location.pathname !== path) window.history.pushState(null, "", path);
    setSheet(null);
    closeOverlays();
    setFrame((f) => ({ region: id, key: f.key + 1 }));
  };
  const showSandbags = useCallback(() => {
    setSheet(null);
    setVisibility((v) => ({ ...v, sandbags: true }));
    fly(...MAP.sandbags.flyTo);
  }, [fly]);
  const openHelp = () => {
    closeOverlays();
    setNow(Date.now());
    setSheet((s) => (s?.type === "help" ? null : { type: "help" }));
  };
  const openTides = useCallback(() => {
    closeOverlays();
    setSheet({ type: "tides" });
  }, [closeOverlays]);
  const openTransit = useCallback(() => {
    closeOverlays();
    setNow(Date.now());
    setSheet({ type: "transit" });
  }, [closeOverlays]);
  const openNhood = useCallback(
    (name: string, opts?: { fly?: boolean; at?: LngLat }) => {
      closeOverlays();
      setSheet({ type: "nhood", name, at: opts?.at });
      setNow(Date.now());
      const c = opts?.at ?? stats?.[name]?.centroid;
      if (opts?.fly && c) fly(c[0], c[1], 13.5);
    },
    [fly, stats, closeOverlays],
  );
  const goToPlace = (name: string, at?: LngLat) => {
    // From one region's tab to a place in another: move the tab, list and link along with the map.
    const to = stats?.[name]?.region;
    if (to && regionId !== "bay" && to !== regionId) {
      window.history.pushState(null, "", getRegion(to).path);
      setFrame((f) => ({ ...f, region: to }));
    }
    openNhood(name, { fly: true, at });
    setQuery("");
  };
  const finishSearch = (name: string) => goToPlace(name);
  /** "Near me": find the place the phone is in and open its card. The position never leaves the page. */
  const onLocate = async (at: LngLat | "blocked" | "outside") => {
    if (at === "blocked" || at === "outside") {
      setSheet(null);
      closeOverlays();
      setLocateNote(at === "outside" ? "You're outside the nine Bay Area counties this map covers. Search a city instead." : "Can't get your location. Allow location for this site, or search your city.");
      setSearchOpen(true);
      return;
    }
    if (!stats) {
      setLocateNote("Places are still loading. Try again in a moment.");
      return setSearchOpen(true);
    }
    const features: NhoodFeature[] = await fetch(`${MAP.dataDir}/neighborhoods.geojson`)
      .then((r) => r.json())
      .then((j) => j.features)
      .catch(() => []);
    const found = findNeighborhood(at[0], at[1], features);
    const name = found && stats[found] ? found : closestPlace(at, stats, 5);
    if (name) goToPlace(name, at);
    else void onLocate("outside");
  };
  const onSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setQuery(v);
    setNoMatch("");
    // Only a datalist pick (replacement text) or a programmatic change opens directly.
    const type = (e.nativeEvent as InputEvent).inputType;
    if (type === undefined || type === "insertReplacementText") {
      const hit = names.find((n) => n.toLowerCase() === v.trim().toLowerCase());
      if (hit) finishSearch(hit);
    }
  };
  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;
    const hit = names.find((n) => n.toLowerCase().startsWith(q)) ?? names.find((n) => n.toLowerCase().includes(q));
    if (hit) finishSearch(hit);
    else setNoMatch(query.trim());
  };

  const nhoodName = sheet?.type === "nhood" ? sheet.name : null;
  // Score a place with its own region's alerts and forecast, whichever tab is open.
  const nhoodRegion = nhoodName ? (stats?.[nhoodName]?.region ?? null) : null;
  const placeCity = getCity(nhoodRegion ?? regionId);
  const { data: placeConditions, failed: placeFailed } = useConditions(nhoodRegion);
  // Never show a rating built on missing official data: without alerts or a forecast it would read as falsely low.
  const riskReady = !!placeConditions && !!live && placeConditions.rain !== null && !placeConditions.failed.includes("nws-alerts");
  const riskUnavailable = placeFailed || (!!placeConditions && !riskReady) || (liveFailed && !live);
  const risk = useMemo(() => {
    if (!nhoodName || !stats?.[nhoodName] || !now || !riskReady) return null;
    return scoreNeighborhood(nhoodName, stats[nhoodName], toRiskConditions(placeConditions), allReports, now, live?.roadIncidents ?? [], {
      sfpuc: placeCity.risk.sfpuc,
      coastalOnlyCoastal: placeCity.risk.coastalOnlyCoastal,
      femaLabel: placeCity.risk.femaLabel,
      femaDetail: placeCity.risk.femaDetail,
    }, live?.gauges ?? []);
  }, [nhoodName, stats, placeConditions, riskReady, allReports, now, live, placeCity.risk]);
  const nhoodAt = sheet?.type === "nhood" ? sheet.at : undefined;
  // The card looks past the time filter, like the rating does: closed roads first, then newest, then posts looking back.
  const nhoodItems = useMemo<NearbyItems>(() => {
    const origin = nhoodAt ?? (nhoodName ? stats?.[nhoodName]?.centroid : undefined);
    if (!nhoodName || !origin) return { evacuations: [], roads: [], reports: [] };
    const rank = (it: FeedItem) => (isStanding(it) ? 1 : it.kind === "report" && it.r.recap ? -1 : 0);
    const near = (items: FeedItem[], miles: number) =>
      nearby(items, spotOf, origin, nhoodName, miles).sort((a, b) => rank(b) - rank(a) || Date.parse(b.at) - Date.parse(a.at));
    const all: FeedItem[] = allReports.map((r) => ({ kind: "report", at: r.createdAt, r }));
    const isRoad = (it: FeedItem) => it.kind === "report" && !!it.r.closed;
    const isEvac = (it: FeedItem) => it.kind === "report" && !!it.r.evacuation && ageMs(it.at, now) < maxAgeMs("x");
    return {
      evacuations: near(all.filter(isEvac), NEAR.evacuations),
      roads: near([...all.filter(isRoad), ...allRoads.map((i): FeedItem => ({ kind: "road", at: i.createdAt, i }))], NEAR.roads),
      reports: near([...all.filter((it) => !isRoad(it) && !isEvac(it)), ...gauges.map((g): FeedItem => ({ kind: "gauge", at: g.observedAt, g }))], NEAR.reports),
    };
  }, [nhoodName, nhoodAt, stats, allReports, allRoads, gauges, now]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#0b0f17] text-slate-100">
      <FloodMap
        city={MAP}
        frame={frame}
        gauges={gauges}
        visibility={visibility}
        reports={reports}
        radarTileUrl={radarTileUrl}
        alertsGeoJSON={bayConditions?.alertsGeoJSON ?? null}
        selectedNhood={nhoodName}
        roadIncidents={roadIncidents}
        sandbagSites={sandbagPins}
        flyTo={flyTo}
        onSelectPins={openPins}
        onSelectNeighborhood={(n) => openNhood(n)}
        onLocate={onLocate}
      />

      {/* Top: title row (title + search + layers), banner, optional search input */}
      <header className="pointer-events-none absolute inset-x-3 top-[max(env(safe-area-inset-top),0.75rem)] z-10 min-w-0">
        <div className="relative flex items-center gap-2">
          <div className="pointer-events-auto flex min-h-10 min-w-0 items-center gap-2 rounded-xl bg-slate-950/80 px-3 shadow-lg ring-1 ring-white/10 backdrop-blur">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
            </span>
            <h1 className="min-w-0 leading-none">
              <span className="block truncate text-sm font-semibold leading-tight tracking-tight">{region.name}</span>
              <span className="block truncate text-[10px] font-medium leading-tight text-slate-400">Flood Watch · live</span>
            </h1>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => setSearchOpen((o) => !o)}
            aria-label="Search city or neighborhood"
            aria-expanded={searchOpen}
            className="pointer-events-auto h-10 w-10 shrink-0 rounded-xl bg-slate-950/80 text-base shadow-lg ring-1 ring-white/10 backdrop-blur"
          >
            🔍
          </button>
          <button
            onClick={openHelp}
            aria-label="Help and official resources"
            aria-expanded={sheet?.type === "help"}
            className="pointer-events-auto h-10 w-10 shrink-0 rounded-xl bg-slate-950/80 text-sm font-semibold shadow-lg ring-1 ring-white/10 backdrop-blur"
          >
            ?
          </button>
          <button
            onClick={() => setLayersOpen((o) => !o)}
            aria-expanded={layersOpen}
            className="pointer-events-auto h-10 shrink-0 rounded-xl bg-slate-950/80 px-3 text-xs font-medium shadow-lg ring-1 ring-white/10 backdrop-blur"
          >
            Layers {layersOpen ? "▴" : "▾"}
          </button>
          {layersOpen && (
            <div className="pointer-events-auto absolute right-0 top-12 z-30 w-64 max-w-full rounded-xl bg-slate-950/95 p-2 shadow-xl ring-1 ring-white/10 backdrop-blur">
              {toggles.map((t) => (
                <label key={t.key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-white/5">
                  <input
                    type="checkbox"
                    checked={visibility[t.key]}
                    onChange={(e) => setVisibility((v) => ({ ...v, [t.key]: e.target.checked }))}
                    className="accent-sky-400"
                  />
                  <span className={`h-2 w-2 rounded-full ${KIND_STYLE[t.kind]}`} />
                  <span className="min-w-0 flex-1 truncate">{t.label}</span>
                </label>
              ))}
              <button
                onClick={openTides}
                className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg border-t border-white/10 px-2 text-left text-sm hover:bg-white/5"
              >
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                <span className="min-w-0 flex-1 truncate">Tide outlook</span>
                <span className="text-slate-400">›</span>
              </button>
              {city.layers.transit && (
                <button
                  onClick={openTransit}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-white/5"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span className="min-w-0 flex-1 truncate">Transit</span>
                  <span className="text-slate-400">›</span>
                </button>
              )}
            </div>
          )}
        </div>
        {searchOpen && (
          <form onSubmit={onSearchSubmit} className="pointer-events-auto mt-2 min-w-0">
            <input
              list="nhood-names"
              value={query}
              onChange={onSearchChange}
              placeholder="City or neighborhood…"
              aria-label="Search city or neighborhood"
              enterKeyHint="go"
              autoFocus
              className="block h-10 w-full min-w-0 rounded-xl bg-slate-950/90 px-3 text-sm text-slate-100 shadow-lg ring-1 ring-white/10 backdrop-blur placeholder:text-slate-500"
            />
            {locateNote && !noMatch && (
              <p role="status" className="mt-1 rounded-lg bg-slate-950/90 px-3 py-2 text-xs text-slate-200 ring-1 ring-white/10">{locateNote}</p>
            )}
            {noMatch && (
              <p role="status" className="mt-1 rounded-lg bg-slate-950/90 px-3 py-2 text-xs text-slate-200 ring-1 ring-white/10">
                {names.length ? <>No match for “{noMatch}”. Check the spelling, or try a nearby city.</> : "Places are still loading. Try again in a moment."}
              </p>
            )}
          </form>
        )}
        <datalist id="nhood-names">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <div className="pointer-events-auto mt-2 min-w-0">
          <ConditionsBanner city={city} data={conditions} failed={conditionsFailed} onOpenTides={openTides} transitWeather={city.layers.transit && (transit?.alerts ?? []).some((a) => a.kind === "advisory" && a.weatherRelated)} onOpenTransit={openTransit} />
        </div>
        {evacuations.map((r) => (
          <button
            key={r.id}
            onClick={() => openReport(r)}
            className="pointer-events-auto mt-1 flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl bg-rose-700 px-3 text-left text-xs font-semibold text-white shadow-lg ring-1 ring-rose-300/60"
          >
            <span className="min-w-0 flex-1">
              Evacuation order: near {r.neighborhood}
              <span className="font-normal text-rose-100"> · {formatAge(r.createdAt, now)}</span>
            </span>
            <span aria-hidden>›</span>
          </button>
        ))}
        <div className="pointer-events-none mt-2 flex min-w-0 flex-col items-start gap-1">
          {windowOpen ? (
            <div
              role="group"
              aria-label="Show reports from the last"
              className="pointer-events-auto flex items-center gap-0.5 rounded-xl bg-slate-950/80 p-0.5 text-xs shadow-lg ring-1 ring-white/10 backdrop-blur"
            >
              <span className="px-2 text-slate-400">Last</span>
              {WINDOWS.map((w) => (
                <button
                  key={w.key}
                  onClick={() => {
                    setWindowKey(w.key);
                    setWindowOpen(false);
                  }}
                  aria-pressed={windowKey === w.key}
                  className={`min-h-10 min-w-10 rounded-lg px-2 font-medium ${
                    windowKey === w.key ? "bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/50" : "text-slate-300"
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center rounded-xl bg-slate-950/80 text-xs font-medium shadow-lg ring-1 ring-white/10 backdrop-blur">
              <button onClick={() => setWindowOpen(true)} aria-expanded={false} className="min-h-10 px-3">
                {WINDOW_NAME[windowKey]} <span className="text-slate-400">▾</span>
              </button>
              {older > 0 && (
                <button onClick={() => setWindowKey("all")} className="min-h-10 border-l border-white/10 px-3 text-sky-200">
                  Show {older} older
                </button>
              )}
            </div>
          )}
          {now > 0 && windowKey !== "all" && payload && live && counts[regionId] === 0 && (
            <p className="pointer-events-auto max-w-full rounded-lg bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-200 ring-1 ring-white/10 backdrop-blur">
              No updates in the last {windowDef.label}. That doesn&apos;t mean no flooding.
            </p>
          )}
        </div>
      </header>

      {/* Legend + disclaimer */}
      <footer className={`pointer-events-none absolute bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.5rem)] left-3 right-[4.75rem] min-w-0 ${sheet || pile ? "hidden" : ""}`}>
        {now > 0 && (
          <LiveFeed
            regionName={region.name}
            items={feeds[regionId]}
            note={payload?.note || (payload?.mode === "live" ? `X posts last checked ${formatAge(payload.fetchedAt, now)}.` : undefined)}
            loading={(!payload && !reportsFailed) || (!live && !liveFailed)}
            unavailable={[
              ...(reportsFailed && !payload ? ["X and news reports"] : []),
              ...(liveFailed && !live ? ["CHP road flooding", "Caltrans closures", "river gauges", "SF 311 calls"] : []),
              ...(live?.failed.includes("chp") ? ["CHP road flooding"] : []),
              ...(live?.failed.includes("caltrans") ? ["Caltrans closures"] : []),
              ...(live?.failed.includes("gauges") ? ["river gauges"] : []),
              ...(live?.failed.includes("311") && (regionId === "bay" || regionId === "sf") ? ["SF 311 calls"] : []),
            ]}
            now={now}
            open={feedOpen}
            onToggle={() => setFeedOpen((o) => !o)}
            onSelect={openFeedItem}
            older={older}
            onShowOlder={() => setWindowKey("all")}
          />
        )}
        {keyOpen && <div className="pointer-events-auto mb-1 block w-fit max-w-full space-y-1 rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-[11px] ring-1 ring-white/10 backdrop-blur">
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="w-14 font-semibold text-rose-300">Observed</span>
            <Key pin="x" />
            <Key pin="news" />
            <Key pin="311" />
          </p>
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="w-14 font-semibold text-amber-300">Official</span>
            <Key pin="road" />
            <Key pin="river" />
          </p>
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="w-14 font-semibold text-sky-300">Modeled</span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden className="h-3 w-4 rounded-sm bg-blue-600/60 ring-1 ring-blue-400" />
              Flood-risk zone
            </span>
          </p>
        </div>}
        <p className="flex items-center gap-2 text-[11px] leading-tight text-slate-300 [text-shadow:0_1px_2px_#000]">
          <button
            onClick={() => setKeyOpen((o) => !o)}
            aria-expanded={keyOpen}
            className="pointer-events-auto min-h-10 shrink-0 rounded-xl bg-slate-950/80 px-3 text-xs font-medium text-slate-100 shadow-lg ring-1 ring-white/10 backdrop-blur"
          >
            Pin key {keyOpen ? "▾" : "▴"}
          </button>
          <span className="rounded-lg bg-slate-950/70 px-2 py-1">Not an official safety tool. No reports ≠ no flooding.</span>
        </p>
      </footer>

      <RegionBar current={regionId} counts={counts} onSelect={chooseRegion} />

      {pile && !sheet && <PileSheet items={pile} now={now} onSelect={openFromPile} onClose={() => setPile(null)} />}
      {sheet?.type === "report" && <ReportSheet city={getCity(regionOfReport(sheet.report) ?? regionId)} report={sheet.report} onClose={() => setSheet(sheet.from ?? null)} />}
      {sheet?.type === "chp" &&
        (() => {
          const inc = (live?.roadIncidents ?? []).find((x) => x.id === sheet.id);
          return inc ? <ChpSheet incident={inc} now={now} onClose={() => setSheet(sheet.from ?? null)} /> : null;
        })()}
      {sheet?.type === "gauge" &&
        (() => {
          const g = gauges.find((x) => x.id === sheet.id);
          return g ? <GaugeSheet gauge={g} now={now} onClose={() => setSheet(sheet.from ?? null)} /> : null;
        })()}
      {sheet?.type === "help" && <HelpSheet city={city} sandbags={sandbags} onShowSandbags={showSandbags} onClose={() => setSheet(null)} />}
      {sheet?.type === "tides" && <TideSheet city={city} onClose={() => setSheet(null)} />}
      {sheet?.type === "transit" && city.layers.transit && <TransitSheet data={transit} failed={transitFailed} now={now} onClose={() => setSheet(null)} />}
      {sheet?.type === "sandbag" &&
        (() => {
          // Keep an open sheet alive after its event ends (no blank sheet): show "Event ended".
          let s: SandbagView | undefined = sandbags.find((x) => x.id === sheet.id);
          if (!s) {
            const site = MAP.sandbags.sites.find((x) => x.id === sheet.id);
            if (site) s = { ...site, status: { label: "Event ended", open: false, upcoming: false } };
          }
          return s ? <SandbagSheet city={getCity("sf")} site={s} onClose={() => setSheet(null)} /> : null;
        })()}
      {sheet?.type === "nhood" && (
        <RiskCard
          city={placeCity}
          name={sheet.name}
          risk={risk}
          unavailable={riskUnavailable}
          key={sheet.name}
          located={!!sheet.at}
          missing={[...(reportsFailed && !payload ? ["X and news reports"] : []), ...(live?.failed ?? []).filter((f) => f !== "311" || nhoodRegion === "sf").map((f) => ({ chp: "CHP road reports", caltrans: "Caltrans closures", gauges: "river gauges", "311": "SF 311 calls" })[f])]}
          items={nhoodItems}
          loading={(!payload && !reportsFailed) || (!live && !liveFailed)}
          now={now}
          onSelect={openFromPlace}
          onClose={() => setSheet(null)}
        />
      )}
    </main>
  );
}

function Key({ pin }: { pin: PinKind }) {
  return (
    <span className="inline-flex items-center gap-1">
      <PinIcon kind={pin} size={16} />
      {PINS[pin].short}
    </span>
  );
}
