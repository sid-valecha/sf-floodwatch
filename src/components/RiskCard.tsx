"use client";

import { useState } from "react";
import type { RiskResult } from "@/lib/risk";
import type { CityConfig } from "@/lib/cities";
import { ReportFloodingButton } from "./HelpSheet";
import { feedKey, FeedRow, type FeedItem } from "./LiveFeed";

const PILL = {
  Low: "bg-sky-500/20 text-sky-200 ring-sky-400/40",
  Moderate: "bg-amber-500/20 text-amber-200 ring-amber-400/50",
  High: "bg-rose-500/25 text-rose-200 ring-rose-400/60",
} as const;

const DOT = { modeled: "bg-sky-400", official: "bg-amber-400", observed: "bg-rose-500" } as const;

/** Miles around the place (or the phone) that each list covers. */
export const NEAR = { evacuations: 10, roads: 5, reports: 3 } as const;
export interface NearbyItems {
  evacuations: FeedItem[];
  roads: FeedItem[];
  reports: FeedItem[];
}

/** One answer for one area: its risk, closed or flooded roads, and what people report nearby. */
export function RiskCard({
  city,
  name,
  located = false,
  risk,
  unavailable = false,
  missing = [],
  items,
  loading = false,
  now,
  onSelect,
  onClose,
}: {
  city: CityConfig;
  name: string;
  /** Opened from the phone's location, not from search or a tap. */
  located?: boolean;
  risk: RiskResult | null;
  /** Official data is missing (not just loading), so no rating is shown. */
  unavailable?: boolean;
  /** Live sources that failed: the lists and the rating may miss something. */
  missing?: string[];
  items: NearbyItems;
  /** Roads or reports have not arrived yet: never say "none" before they do. */
  loading?: boolean;
  now: number;
  onSelect: (it: FeedItem) => void;
  onClose: () => void;
}) {
  const factors = risk ? [...risk.factors].sort((a, b) => b.points - a.points) : [];
  const top = factors.filter((f) => f.points > 0).slice(0, 3).map((f) => f.label);
  const around = located ? "of you" : "";
  return (
    <div className="fw-sheet absolute inset-x-0 bottom-0 z-20 p-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:left-auto sm:right-3 sm:bottom-3 sm:w-96">
      <div className="max-h-[60dvh] overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/95 px-4 pb-4 shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <div className="sticky top-0 z-10 -mx-4 flex items-center gap-2 bg-slate-950 px-4 py-2.5">
          <h2 className="min-w-0 flex-1 text-base font-semibold leading-tight">
            {located && <span className="block text-[11px] font-medium text-slate-400">You&apos;re in or near</span>}
            {name}
          </h2>
          {risk && <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ring-1 ${PILL[risk.level]}`}>{risk.level} risk</span>}
          <button onClick={onClose} className="-mr-2.5 h-11 w-11 shrink-0 text-slate-400" aria-label="Close">
            ✕
          </button>
        </div>

        {items.evacuations.map((it) => (
          <button
            key={feedKey(it)}
            onClick={() => onSelect(it)}
            className="mb-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-rose-700 px-3 py-2 text-left text-xs font-semibold text-white"
          >
            <span className="min-w-0 flex-1">{it.kind === "report" ? it.r.summary : null}</span>
            <span aria-hidden>›</span>
          </button>
        ))}

        {risk ? (
          top.length > 0 && <p className="text-xs text-slate-300">Main reasons: {top.join(", ")}.</p>
        ) : (
          <p className="text-sm text-slate-300">
            {unavailable
              ? "No rating right now: some official data is unavailable. That does not mean low risk. Retrying."
              : "Checking alerts and forecast…"}
          </p>
        )}
        {missing.length > 0 && (
          <p className="mt-2 text-xs text-amber-200">Not loading right now: {missing.join(" and ")}. The real risk may be higher.</p>
        )}

        <Section
          title="Closed or flooded roads"
          color="text-amber-300"
          items={items.roads}
          empty={loading ? "Loading…" : `None listed within ${NEAR.roads} miles${around && ` ${around}`}. Check 511 before you drive.`}
          now={now}
          onSelect={onSelect}
        />
        <Section
          title="Reported nearby"
          color="text-rose-300"
          items={items.reports}
          empty={loading ? "Loading…" : `Nothing recent within ${NEAR.reports} miles${around && ` ${around}`}. That doesn't mean no flooding.`}
          now={now}
          onSelect={onSelect}
        />

        {risk && (
          <details className="mt-3 rounded-xl ring-1 ring-white/10">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">Why {risk.level.toLowerCase()} risk?</summary>
            <div className="px-3 pb-3">
              <ul className="space-y-2">
                {factors.map((f) => (
                  <li key={f.label} className="flex items-start gap-2 text-sm">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[f.kind]}`} />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{f.label}</span>
                      <span className="block text-xs text-slate-400">{f.detail}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-200">+{f.points}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between border-t border-white/10 pt-2 text-sm">
                <span className="text-slate-400">Total</span>
                <span className="font-semibold tabular-nums">{risk.score}</span>
              </p>
              {city.risk.modelNote && <p className="mt-2 text-xs leading-snug text-slate-300">{city.risk.modelNote}</p>}
            </div>
          </details>
        )}

        <ReportFloodingButton city={city} />

        <p className="mt-3 text-[11px] leading-snug text-slate-400">
          Risk estimate from modeled zones + forecast + reports. Not a prediction. No reports ≠ no flooding.
          {located && " Your location stays on your phone: we don't save it."}
        </p>
      </div>
    </div>
  );
}

const SHOWN = 3;
function Section({ title, color, items, empty, now, onSelect }: { title: string; color: string; items: FeedItem[]; empty: string; now: number; onSelect: (it: FeedItem) => void }) {
  const [all, setAll] = useState(false);
  const rest = items.length - SHOWN;
  return (
    <section className="mt-3">
      <h3 className={`text-xs font-semibold ${color}`}>
        {title}
        {items.length > 0 && ` · ${items.length}`}
      </h3>
      {items.length === 0 ? (
        <p className="mt-0.5 text-xs text-slate-400">{empty}</p>
      ) : (
        <div className="-mx-1.5">
          {(all ? items : items.slice(0, SHOWN)).map((it) => (
            <FeedRow key={feedKey(it)} item={it} now={now} onSelect={onSelect} />
          ))}
        </div>
      )}
      {rest > 0 && !all && (
        <button onClick={() => setAll(true)} className="min-h-11 w-full rounded-lg bg-white/5 text-xs font-medium text-slate-200">
          Show {rest} more
        </button>
      )}
    </section>
  );
}
