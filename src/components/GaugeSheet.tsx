"use client";

import type { GaugeCategory, RiverGauge } from "@/lib/conditions/gauges";
import { formatAge } from "@/lib/freshness";
import { Head, LINK, card, shell } from "./HelpSheet";

export const GAUGE_LABEL: Record<GaugeCategory, string> = {
  action: "Near flood stage",
  minor: "Minor flooding",
  moderate: "Moderate flooding",
  major: "Major flooding",
};
export const gaugeStatus = (g: RiverGauge) => (g.category ? GAUGE_LABEL[g.category] : `${GAUGE_LABEL[g.forecast!.category]} forecast`);

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

export function GaugeSheet({ gauge: g, now, onClose }: { gauge: RiverGauge; now: number; onClose: () => void }) {
  return (
    <div className={shell}>
      <div className={card}>
        <Head title={g.name} onClose={onClose} />
        <p className="mt-1 text-[11px] uppercase tracking-wide text-amber-300">Official · NOAA / NWS river gauge</p>
        <p className="mt-2 text-sm font-semibold text-amber-200">{gaugeStatus(g)}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-400">
          <dt>Water level</dt>
          <dd className="text-slate-200">{g.stageFt.toFixed(1)} ft (gauge height, not depth on streets)</dd>
          <dt>Measured</dt>
          <dd className="text-slate-200">{formatAge(g.observedAt, now)}</dd>
          {g.forecast && (
            <>
              <dt>Forecast</dt>
              <dd className="text-slate-200">
                {g.forecast.stageFt.toFixed(1)} ft, {when(g.forecast.time)} ({GAUGE_LABEL[g.forecast.category].toLowerCase()} level)
              </dd>
            </>
          )}
        </dl>
        <a href={g.url} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-block text-sm ${LINK}`}>
          Source: NOAA water gauge page ↗
        </a>
      </div>
    </div>
  );
}
