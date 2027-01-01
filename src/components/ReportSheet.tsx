"use client";

import { useState } from "react";
import { formatAge } from "@/lib/freshness";
import type { Report } from "@/lib/types";
import type { CityConfig } from "@/lib/cities";
import { Kind, ReportFloodingButton } from "./HelpSheet";

const LOCATED_BY: Record<Report["locationEvidence"], string> = {
  text: "Located from post text",
  image: "Located from photo",
  both: "Located from text + photo",
  neighborhood: "Neighborhood-level only",
};

export function ReportSheet({ city, report: r, onClose }: { city: CityConfig; report: Report; onClose: () => void }) {
  const isNews = r.source === "news";
  const is311 = r.source === "311";
  const [imgBad, setImgBad] = useState(false);
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 p-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:left-auto sm:right-3 sm:bottom-3 sm:w-96">
      <div className="max-h-[70dvh] overflow-y-auto rounded-2xl bg-slate-950/95 shadow-2xl ring-1 ring-white/10 backdrop-blur">
        {r.imageUrl && !imgBad && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.imageUrl} alt="" className="max-h-40 w-full rounded-t-2xl object-cover" referrerPolicy="no-referrer" onError={() => setImgBad(true)} />
        )}
        <div className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <Kind pin={r.closed ? "road" : r.source}>{r.evacuation ? "Official · Evacuation order" : r.closed ? "Official · Road closed" : is311 ? "Observed · 311 call, not verified" : `Observed · ${isNews ? "News report" : "X post"} · ${r.severity} severity`}</Kind>
            <button onClick={onClose} className="-m-2 p-2 text-slate-400" aria-label="Close">
              ✕
            </button>
          </div>
          <p className="text-[15px] font-medium leading-snug">{r.summary}</p>
          {r.evacuation && (
            <p className="text-sm text-rose-200">
              Orders can change or be lifted. Check your county&apos;s emergency page or{" "}
              <a href="https://protect.genasys.com" target="_blank" rel="noopener noreferrer" className="underline">evacuation zones ↗</a>.
            </p>
          )}
          {is311 && (
            <p className="text-xs text-slate-300">Someone reported this to the city. The case is still open. It leaves the map when the city closes it, or after 12 hours.</p>
          )}
          {r.recap && <p className="text-xs text-amber-200">Looks back at earlier flooding. It may have cleared since.</p>}
          <p className="text-sm text-slate-300">
            {r.crossStreet && !is311 ? `${r.crossStreet}, ` : ""}
            {r.neighborhood}
          </p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-400">
            <dt>{r.evacuation ? "Updated" : r.closed ? "Confirmed" : is311 ? "Reported" : "Posted"}</dt>
            <dd className="text-slate-200">{formatAge(r.createdAt)}</dd>
            <dt>Location</dt>
            <dd className="text-slate-200">
              {is311 ? (r.approximate ? "City block" : "Street corner") : isNews && r.locationEvidence === "text" ? "Located from article text" : LOCATED_BY[r.locationEvidence]}
              {r.approximate && !is311 ? " (approx.)" : ""}
            </dd>
            {r.locationDetail && !(r.locationDetail in LOCATED_BY) && (
              <>
                <dt>How</dt>
                <dd className="text-slate-200">{r.locationDetail}</dd>
              </>
            )}
            {!isNews && !is311 && (
              <>
                <dt>Confidence</dt>
                <dd className="text-slate-200">{Math.round(r.confidence * 100)}%</dd>
              </>
            )}
          </dl>
          {!!r.alsoReportedBy && r.alsoReportedBy > 0 && (
            <p className="text-xs text-slate-400">
              +{r.alsoReportedBy} {is311 ? "more " : "similar "}{is311 ? "call" : "post"}{r.alsoReportedBy === 1 ? "" : "s"}{is311 ? " about this spot" : ""}
              {r.relatedUrls?.map((u, i) => (
                <span key={u}>
                  {" "}
                  <a href={u} target="_blank" rel="noopener noreferrer" className="text-slate-200 underline">
                    [{i + 1}]
                  </a>
                </span>
              ))}
            </p>
          )}
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/15"
          >
            {r.evacuation ? "Check your zone ↗" : is311 ? "Open the 311 record ↗" : isNews ? "Open article ↗" : "Open source ↗"}{r.author ? ` ${isNews ? "· " : "@"}${r.author}` : ""}
          </a>
          <ReportFloodingButton city={city} />
        </div>
      </div>
    </div>
  );
}
