"use client";

import { useEffect, useState } from "react";
import type { LivePayload } from "../serve/live";
import type { ConditionsPayload } from "./types";

const REFRESH_MS = 5 * 60_000;

// Last good answer per region, so switching tabs back and forth is instant.
const lastGood = new Map<string, ConditionsPayload>();

/**
 * Polls /api/conditions for one region (null = off). `data` is always that region's own data, never the previous tab's;
 * failed is true while the latest attempt failed (retries in 30 s).
 */
export function useConditions(city: string | null): { data: ConditionsPayload | null; failed: boolean } {
  const [state, setState] = useState<{ city: string; data: ConditionsPayload | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!city) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let ok = false;
      try {
        const r = await fetch(`/api/conditions?city=${city}`);
        const p: ConditionsPayload | null = r.ok ? await r.json() : null;
        if (p) {
          lastGood.set(city, p);
          ok = true;
        }
      } catch {}
      if (cancelled) return;
      setState({ city, data: lastGood.get(city) ?? null, failed: !ok });
      timer = setTimeout(load, ok ? REFRESH_MS : 30_000);
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [city]);
  if (!city) return { data: null, failed: false };
  if (state?.city === city) return state;
  return { data: lastGood.get(city) ?? null, failed: false };
}

const LIVE_REFRESH_MS = 2 * 60_000;

/** Road flooding and river gauges for the whole Bay. */
export function useLive(): { data: LivePayload | null; failed: boolean } {
  const [data, setData] = useState<LivePayload | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let tries = 0; // a slow source usually lands within seconds: look again soon, then back off
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let p: LivePayload | null = null;
      try {
        const r = await fetch("/api/live");
        p = r.ok ? await r.json() : null;
      } catch {}
      if (cancelled) return;
      if (p) setData(p);
      setFailed(!p);
      timer = setTimeout(load, p && !p.failed.length ? LIVE_REFRESH_MS : tries++ < 3 ? 8_000 : 30_000);
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  return { data, failed };
}

interface RainViewerIndex {
  host: string;
  radar: { past: { time: number; path: string }[] };
}

/** Tile URL template for the latest RainViewer past radar frame (latest frame only, no animation). */
export function useRadarTileUrl(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("https://api.rainviewer.com/public/weather-maps.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((j: RainViewerIndex | null) => {
          const last = j?.radar?.past?.at(-1);
          if (!cancelled && j && last) setUrl(`${j.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  return url;
}
