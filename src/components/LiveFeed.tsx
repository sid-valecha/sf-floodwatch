"use client";

import { Fragment, useState } from "react";
import type { RiverGauge } from "@/lib/conditions/gauges";
import type { RoadIncident } from "@/lib/conditions/types";
import { ageMs, formatAge, freshnessOpacity } from "@/lib/freshness";
import type { Report } from "@/lib/types";
import { PINS, type PinKind } from "@/lib/pins";
import { gaugeStatus } from "./GaugeSheet";
import { PinIcon } from "./PinIcon";

export type FeedItem =
  | { kind: "report"; at: string; r: Report }
  | { kind: "road"; at: string; i: RoadIncident }
  | { kind: "gauge"; at: string; g: RiverGauge };

/** Still in effect until lifted: evacuation orders and closed roads. Listed first, never hidden by the time filter. */
export const isStanding = (it: FeedItem) => (it.kind === "report" ? !!(it.r.evacuation || it.r.closed) : it.kind === "road" && it.i.agency === "caltrans");

function PinSlot({ kind }: { kind: PinKind }) {
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center">
      <PinIcon kind={kind} size={28} />
    </span>
  );
}

function Thumb({ r }: { r: Report }) {
  const [bad, setBad] = useState(false);
  return r.imageUrl && !bad ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={r.imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="h-12 w-12 shrink-0 rounded-md object-cover" />
  ) : (
    <PinSlot kind={r.closed ? "road" : r.source} />
  );
}

function row(it: FeedItem, now: number) {
  if (it.kind === "report")
    return { id: it.r.id, title: it.r.summary, sub: `${it.r.neighborhood} · ${it.r.recap ? "earlier flooding, posted " : ""}${formatAge(it.at, now)}`, pin: (it.r.closed ? "road" : it.r.source) as PinKind };
  if (it.kind === "road")
    return { id: it.i.id, title: `${it.i.agency === "caltrans" ? it.i.type : "Road flooding"}: ${it.i.location}`, sub: `${it.i.neighborhood ?? `${it.i.area} area`} · ${formatAge(it.at, now)}`, pin: "road" as PinKind };
  return { id: it.g.id, title: it.g.name, sub: `${gaugeStatus(it.g)} · ${it.g.stageFt.toFixed(1)} ft · ${formatAge(it.at, now)}`, pin: "river" as PinKind };
}

export const feedKey = (it: FeedItem) => (it.kind === "report" ? `report-${it.r.id}` : it.kind === "road" ? `road-${it.i.id}` : `gauge-${it.g.id}`);

/** One update: photo or pin symbol, what happened, and what kind of source it is. */
export function FeedRow({ item: it, now, onSelect }: { item: FeedItem; now: number; onSelect: (it: FeedItem) => void }) {
  const x = row(it, now);
  return (
    <button
      onClick={() => onSelect(it)}
      style={{ opacity: it.kind === "gauge" || isStanding(it) ? 1 : Math.max(0.8, freshnessOpacity(it.at, now)) }}
      className="flex min-h-14 w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-white/5"
    >
      {it.kind === "report" ? <Thumb r={it.r} /> : <PinSlot kind={x.pin} />}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] font-medium leading-snug">{x.title}</span>
        <span className="flex min-w-0 items-center gap-1 text-[11px] text-slate-400">
          {it.kind === "report" && it.r.imageUrl && <PinIcon kind={x.pin} size={12} />}
          <span className={`shrink-0 font-semibold ${it.kind === "report" && !it.r.closed ? "text-rose-300" : "text-amber-300"}`}>{PINS[x.pin].short}</span>
          <span className="truncate">· {x.sub}</span>
        </span>
      </span>
    </button>
  );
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
  older,
  onShowOlder,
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
  /** Updates hidden by the time filter. */
  older: number;
  onShowOlder: () => void;
}) {
  const n = items.length;
  const old = (it: FeedItem) => it.kind !== "gauge" && !isStanding(it) && ageMs(it.at, now) > 6 * 3600_000;
  const firstOld = items.findIndex(old);
  const standing = items.filter(isStanding).length;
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
              return (
                <Fragment key={feedKey(it)}>
                {i === 0 && standing > 0 && <p className="px-2 pb-1 pt-2 text-[11px] font-semibold text-amber-300">Evacuations and closed roads</p>}
                {i === standing && standing > 0 && i !== firstOld && <p className="border-t border-white/10 px-2 pb-1 pt-3 text-[11px] font-semibold text-slate-400">Latest</p>}
                {i === firstOld && (
                  <p className="border-t border-white/10 px-2 pb-1 pt-3 text-[11px] font-semibold text-slate-400">Earlier: over 6 hours ago, may have changed</p>
                )}
                <FeedRow item={it} now={now} onSelect={onSelect} />
                </Fragment>
              );
            })
          )}
          {older > 0 && (
            <button onClick={onShowOlder} className="mt-1 min-h-11 w-full rounded-lg bg-white/5 text-xs font-medium text-slate-200">
              Show {older} older
            </button>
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
