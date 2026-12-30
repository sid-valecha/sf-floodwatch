"use client";

import { useEffect, useState } from "react";
import type { LivePayload } from "../serve/live";
import type { ConditionsPayload } from "./types";

const REFRESH_MS = 5 * 60_000;
/** After this long without a successful fetch, data is treated as unavailable, never shown as current. */
const MAX_AGE_MS = 15 * 60_000;

/** Runs `load` when the phone comes back to the page or regains signal, instead of waiting for the next poll. */
function onReturn(load: () => void): () => void {
  const visible = () => {
    if (document.visibilityState === "visible") load();
  };
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("online", load);
  return () => {
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("online", load);
  };
}

// Last good answer per region, so switching tabs back and forth is instant.
const lastGood = new Map<string, { at: number; data: ConditionsPayload }>();
const recent = (city: string) => {
  const e = lastGood.get(city);
  return e && Date.now() - e.at < MAX_AGE_MS ? e.data : null;
};

/**
 * Polls /api/conditions for one region (null = off). `data` is always that region's own data, never the previous tab's;
 * failed is true while the latest attempt failed (retries in 30 s).
 */
export function useConditions(city: string | null): { data: ConditionsPayload | null; failed: boolean } {
  const [state, setState] = useState<{ city: string; data: ConditionsPayload | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!city) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    const load = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      let ok = false;
      try {
        const r = await fetch(`/api/conditions?city=${city}`, { signal: AbortSignal.timeout(20_000) });
        const p: ConditionsPayload | null = r.ok ? await r.json() : null;
        if (p) {
          lastGood.set(city, { at: Date.now(), data: p });
          ok = true;
        }
      } catch {}
      busy = false;
      if (cancelled) return;
      setState({ city, data: recent(city), failed: !ok });
      timer = setTimeout(load, ok ? REFRESH_MS : 30_000);
    };
    load();
    const off = onReturn(load);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      off();
    };
  }, [city]);
  if (!city) return { data: null, failed: false };
  if (state?.city === city) return state;
  return { data: null, failed: false };
}

const LIVE_REFRESH_MS = 2 * 60_000;

/** Road flooding and river gauges for the whole Bay. */
export function useLive(): { data: LivePayload | null; failed: boolean } {
  const [data, setData] = useState<LivePayload | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let tries = 0; // a slow source usually lands within seconds: look again soon, then back off
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let okAt = 0;
    const load = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      let p: LivePayload | null = null;
      try {
        const r = await fetch("/api/live", { signal: AbortSignal.timeout(20_000) });
        p = r.ok ? await r.json() : null;
      } catch {}
      busy = false;
      if (cancelled) return;
      if (p) {
        okAt = Date.now();
        setData(p);
      } else if (Date.now() - okAt > MAX_AGE_MS) setData(null);
      setFailed(!p);
      timer = setTimeout(load, p && !p.failed.length ? LIVE_REFRESH_MS : tries++ < 3 ? 8_000 : 30_000);
    };
    load();
    const off = onReturn(load);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      off();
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
