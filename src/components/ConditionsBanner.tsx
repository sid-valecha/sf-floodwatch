"use client";

import { useEffect, useState } from "react";
import type { ConditionsPayload, ConditionsSource } from "@/lib/conditions/types";
import type { CityConfig } from "@/lib/cities";
import { tideBannerLine, type TideOutlook } from "@/lib/conditions/tides";

const PT = "America/Los_Angeles";
const SOURCE_NAME: Record<ConditionsSource, string> = {
  "nws-alerts": "NWS alerts",
  "nws-alerts-partial": "some NWS alerts",
  "nws-forecast": "rain forecast",
  "noaa-water-level": "current tide level",
  "noaa-predictions": "high tide times",
};

function hour(iso: string, withMinutes = false): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    ...(withMinutes ? { minute: "2-digit" } : {}),
    timeZone: PT,
  });
}

/** OFFICIAL info (NWS + NOAA): amber, collapsible, one line by default. */
export function ConditionsBanner({
  city,
  data,
  failed: fetchFailed = false,
  onOpenTides,
  transitWeather = false,
  onOpenTransit,
}: {
  city: CityConfig;
  data: ConditionsPayload | null;
  failed?: boolean;
  onOpenTides?: () => void;
  transitWeather?: boolean;
  onOpenTransit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Tide line comes from the tide outlook (NOAA predictions + NWS surge forecast); hidden when nothing is near/above the flood level.
  const [tideLine, setTideLine] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    // A failed lookup keeps the previous line and looks again in a minute; it never clears a tide warning.
    const load = () => {
      let ok = false;
      fetch(`/api/tides?city=${city.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((o: TideOutlook | null) => {
          if (cancelled || !o || o.failed) return;
          ok = o.surge === "ok";
          const now = new Date();
          const ymd = now.toLocaleDateString("en-CA", { timeZone: PT });
          const hm = now.toLocaleTimeString("en-GB", { timeZone: PT, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
          setTideLine(tideBannerLine(o, ymd, hm));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) timer = setTimeout(load, ok ? 30 * 60_000 : 60_000);
        });
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [city.id]);

  if (!data) {
    return (
      <div className="rounded-xl bg-slate-950/80 px-3 py-1.5 text-[11px] text-slate-400 ring-1 ring-amber-400/30 backdrop-blur">
        <span className="font-semibold text-amber-400">OFFICIAL</span> · {fetchFailed ? "NWS / NOAA unavailable · retrying" : "loading NWS / NOAA…"}
      </div>
    );
  }

  const { alerts, rain, tide, hourly, failed } = data;
  const flood = alerts.filter((a) => /flood/i.test(a.event));
  const others = [...new Set(alerts.filter((a) => !/flood/i.test(a.event)).map((a) => a.event))];
  const top = flood[0] ?? alerts[0]; // this is a flood map: a flood alert always leads
  const alertLabel = top
    ? alerts.length > 1
      ? `${top.event} +${alerts.length - 1}`
      : top.event
    : failed.some((f) => f.startsWith("nws-alerts"))
      ? "NWS alerts unavailable"
      : "No active NWS alerts";
  const tideNow = tide.waterLevelFt != null ? `${tide.waterLevelFt.toFixed(1)} ft` : null;
  const high = tide.nextHigh ? `high ${hour(tide.nextHigh.time, true)}` : null;

  return (
    <div className="space-y-1">
    <div className="rounded-xl bg-slate-950/80 text-[11px] shadow-lg ring-1 ring-amber-400/40 backdrop-blur">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left"
      >
        <span className="shrink-0 rounded bg-amber-400 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-slate-950">
          Official
        </span>
        <span className={`min-w-0 flex-1 truncate ${top ? "font-semibold text-amber-300" : "text-slate-300"}`}>
          {alertLabel}
          {rain && <span className="font-normal text-slate-300"> · Rain risk {rain.peakChance}%</span>}
          {tideNow && (
            <span className="font-normal text-slate-300">
              {" "}
              · Tide {tideNow}
              {high ? `, ${high}` : ""}
            </span>
          )}
        </span>
        <span className="shrink-0 text-slate-400">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="max-h-[50dvh] space-y-2 overflow-y-auto border-t border-white/10 px-2.5 py-2">
          {alerts.length === 0 ? (
            <p className="text-slate-300">
              {failed.includes("nws-alerts")
                ? "NWS alerts can't be loaded right now. There may be active alerts: check weather.gov."
                : failed.includes("nws-alerts-partial")
                  ? "Some NWS alerts can't be loaded right now, so this list may be incomplete."
                  : `No active NWS alerts for ${city.nws.areaName}.`}
            </p>
          ) : (
            flood.map((a) => (
              <div key={a.id ?? a.event + a.ends}>
                <p className="font-semibold text-amber-300">{a.event}</p>
                {a.area && <p className="line-clamp-2 text-slate-400">Area: {a.area}</p>}
                {a.headline && <p className="text-slate-300">{a.headline}</p>}
              </div>
            ))
          )}
          {others.length > 0 && <p className="text-slate-300">Also in effect: {others.join(", ")}.</p>}
          {alerts.length > 0 && (
            <a
              href={alerts[0].url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-amber-400 underline underline-offset-2"
            >
              NWS forecast page ↗
            </a>
          )}

          <div>
            <p className="mb-0.5 text-[10px] uppercase tracking-wide text-slate-400">
              Rain risk, next 6h <span className="normal-case">(NWS)</span>
            </p>
            {hourly.length ? (
              <ul className="grid grid-cols-[auto_auto_1fr] gap-x-2 gap-y-0.5 text-slate-300">
                {hourly.map((h) => (
                  <li key={h.time} className="contents">
                    <span className="tabular-nums text-slate-400">{hour(h.time)}</span>
                    <span className="tabular-nums font-medium">{h.precipChance ?? "–"}%</span>
                    <span className="truncate">{h.shortForecast}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-slate-400">Hourly forecast unavailable.</p>
            )}
          </div>

          <div>
            <p className="mb-0.5 text-[10px] uppercase tracking-wide text-slate-400">
              Tide, {tide.stationName} <span className="normal-case">(NOAA {tide.stationId})</span>
            </p>
            <p className="text-slate-300">
              {tideNow ? `Water level ${tideNow} MLLW` : "Water level unavailable"}
              {tide.nextHigh && ` · next high ${hour(tide.nextHigh.time, true)} (${tide.nextHigh.heightFt.toFixed(1)} ft)`}
            </p>
          </div>

          {tideLine && (
            <button onClick={onOpenTides} className="block text-left text-amber-300 underline underline-offset-2">
              {tideLine} · Tide outlook ›
            </button>
          )}

          {failed.length > 0 && <p className="text-slate-500">Unavailable right now: {failed.map((f) => SOURCE_NAME[f]).join(", ")}</p>}
        </div>
      )}
    </div>
    {transitWeather && (
      <button
        onClick={onOpenTransit}
        className="flex items-center gap-1.5 rounded-xl bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-amber-300 shadow-lg ring-1 ring-amber-400/40 backdrop-blur"
      >
        <span className="rounded bg-amber-400 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-slate-950">Official</span>
        BART: possible weather impact ›
      </button>
    )}
    </div>
  );
}
