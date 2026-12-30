"use client";

import { REGIONS, type RegionId } from "@/lib/cities/regions";

/** Bottom tab bar: one tap to any part of the Bay. Real links, so they can be copied, shared or opened in a new tab. */
export function RegionBar({ current, counts, onSelect }: { current: RegionId; counts: Record<RegionId, number>; onSelect: (id: RegionId) => void }) {
  return (
    <nav
      aria-label="Bay Area regions"
      className="absolute inset-x-0 bottom-0 z-10 border-t border-white/10 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid h-14 max-w-xl grid-cols-6">
        {REGIONS.map((r) => {
          const on = r.id === current;
          const n = counts[r.id];
          return (
            <li key={r.id}>
              <a
                href={r.path}
                aria-current={on ? "page" : undefined}
                aria-label={`${r.name}${n ? `, ${n} update${n === 1 ? "" : "s"}` : ""}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  onSelect(r.id);
                }}
                className={`flex h-full flex-col items-center justify-center gap-0.5 border-t-2 text-[11px] font-semibold leading-none ${
                  on ? "border-sky-400 bg-sky-400/10 text-white" : "border-transparent text-slate-400"
                }`}
              >
                <span
                  className={`min-w-6 rounded-full px-1.5 py-1 text-center text-[11px] font-bold tabular-nums leading-none ${
                    n ? "bg-rose-500 text-white" : "bg-slate-800 text-slate-500"
                  }`}
                >
                  {n > 99 ? "99+" : n || "–"}
                </span>
                <span className="whitespace-nowrap">{r.tab}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
