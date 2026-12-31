"use client";

import { Fragment, useState } from "react";
import type { RiverGauge } from "@/lib/conditions/gauges";
import type { RoadIncident } from "@/lib/conditions/types";
import { ageMs, formatAge, freshnessOpacity } from "@/lib/freshness";
import type { Report } from "@/lib/types";
import { gaugeStatus } from "./GaugeSheet";

export type FeedItem =
  | { kind: "report"; at: string; r: Report }
  | { kind: "road"; at: string; i: RoadIncident }
  | { kind: "gauge"; at: string; g: RiverGauge };

function Thumb({ r }: { r: Report }) {
  const [bad, setBad] = useState(false);
  return r.imageUrl && !bad ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={r.imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="h-12 w-12 shrink-0 rounded-md object-cover" />
  ) : (
    <span className={`h-12 w-1 shrink-0 rounded ${r.source === "news" ? "bg-fuchsia-400" : r.source === "311" ? "bg-rose-300" : "bg-rose-500"}`} />
  );
}

const CHIP = {
  x: "bg-rose-500/25 text-rose-200",
  news: "bg-fuchsia-500/25 text-fuchsia-200",
  "311": "bg-rose-300/20 text-rose-100",
  official: "bg-amber-400/20 text-amber-200",
} as const;

function row(it: FeedItem, now: number) {
  if (it.kind === "report")
    return { id: it.r.id, title: it.r.summary, sub: `${it.r.neighborhood} · ${it.r.recap ? "earlier flooding, posted " : ""}${formatAge(it.at, now)}`, chip: it.r.source === "x" ? "X" : it.r.source, tone: it.r.source };
  if (it.kind === "road")
    return { id: it.i.id, title: `${it.i.agency === "caltrans" ? it.i.type : "Road flooding"}: ${it.i.location}`, sub: `${it.i.neighborhood ?? `${it.i.area} area`} · ${formatAge(it.at, now)}`, chip: it.i.agency === "caltrans" ? "Caltrans" : "CHP", tone: "official" as const };
  return { id: it.g.id, title: it.g.name, sub: `${gaugeStatus(it.g)} · ${it.g.stageFt.toFixed(1)} ft · ${formatAge(it.at, now)}`, chip: "river", tone: "official" as const };
}

/** Everything happening in the current region, newest first, in one list. */
export function LiveFeed({
  regionName,
  items,
  note,
  loading,
  unavailable,
  now,
  open,
  onToggle,
  onSelect,
}: {
  regionName: string;
  items: FeedItem[];
  note?: string;
  loading: boolean;
  /** Sources that are down, in plain words. */
  unavailable: string[];
  now: number;
  open: boolean;
  onToggle: () => void;
  onSelect: (it: FeedItem) => void;
}) {
  const n = items.length;
  const old = (it: FeedItem) => it.kind !== "gauge" && ageMs(it.at, now) > 6 * 3600_000;
  const firstOld = items.findIndex(old);
  const label = n ? `${n} update${n === 1 ? "" : "s"} · ${regionName}` : loading ? "Loading updates…" : unavailable.length ? "Some updates unavailable" : `No updates · ${regionName}`;
  return (
    <div className="pointer-events-auto mb-2 w-[min(24rem,100%)]">
      {open && (
        <div className="mb-2 max-h-[45dvh] overflow-y-auto rounded-xl bg-slate-950/95 p-1 shadow-xl ring-1 ring-white/10 backdrop-blur">
          {note && <p className="px-2 pt-2 text-[11px] text-slate-400">{note}</p>}
          {unavailable.length > 0 && <p className="px-2 pt-2 text-[11px] text-amber-300">Unavailable right now: {unavailable.join(", ")}.</p>}
          {n === 0 ? (
            <p className="p-3 text-xs text-slate-300">
              {loading ? "Loading…" : `Nothing reported for ${regionName} in this time window. That doesn't mean streets are dry.`}
            </p>
          ) : (
            items.map((it, i) => {
              const x = row(it, now);
              return (
                <Fragment key={`${it.kind}-${x.id}`}>
                {i === firstOld && (
                  <p className="border-t border-white/10 px-2 pb-1 pt-3 text-[11px] font-semibold text-slate-400">Earlier: over 6 hours ago, may have changed</p>
                )}
                <button
                  onClick={() => onSelect(it)}
                  style={{ opacity: it.kind === "gauge" ? 1 : Math.max(0.6, freshnessOpacity(it.at, now)) }}
                  className="flex min-h-14 w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-white/5"
                >
                  {it.kind === "report" ? <Thumb r={it.r} /> : <span className="h-12 w-1 shrink-0 rounded bg-amber-400" />}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-xs font-medium leading-snug">{x.title}</span>
                    <span className="block truncate text-[11px] text-slate-400">{x.sub}</span>
                  </span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${CHIP[x.tone]}`}>{x.chip}</span>
                </button>
                </Fragment>
              );
            })
          )}
        </div>
      )}
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-full bg-slate-950/90 px-4 text-sm font-semibold text-rose-200 shadow-lg ring-1 ring-rose-500/50 backdrop-blur"
      >
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${n ? "bg-rose-500" : "ring-2 ring-rose-500"}`} />
        <span className="truncate">{label}</span>
        {n > 0 && unavailable.length > 0 && <span className="shrink-0 text-xs font-medium text-amber-300">some missing</span>}
        <span className="text-slate-400">{open ? "▾" : "▴"}</span>
      </button>
    </div>
  );
}
