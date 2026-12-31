"use client";

import { PinIcon } from "./PinIcon";
import type { PinKind } from "@/lib/pins";
import type { CityConfig } from "@/lib/cities";
import type { SandbagView } from "@/lib/resources";
import type { RoadIncident } from "@/lib/conditions/types";
import { formatAge } from "@/lib/freshness";
import {
  SOURCE_LABEL,
  dayLabel,
  highestUpcoming,
  levelFor,
  timeLabel,
  type TideOutlook,
} from "@/lib/conditions/tides";
import { BART_ADVISORIES_URL, type TransitAlert } from "@/lib/transit/bart";
import type { TransitPayload } from "@/lib/transit/sources";
import { useEffect, useState } from "react";

export const LINK = "text-amber-300 underline underline-offset-2";
export const shell =
  "absolute inset-x-0 bottom-0 z-20 p-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] sm:left-auto sm:right-3 sm:bottom-3 sm:w-96";
export const card = "max-h-[70dvh] overflow-y-auto rounded-2xl bg-slate-950/95 p-4 shadow-2xl ring-1 ring-white/10 backdrop-blur";

/** OFFICIAL: report flooding to 311 (amber outline). Used in RiskCard and ReportSheet. */
export function ReportFloodingButton({ city }: { city: CityConfig }) {
  const r = city.help.report;
  return (
    <div className="mt-3">
      {city.id === "sf" && (
        <a
          href={`tel:${r.phone}`}
          className="flex min-h-11 items-center justify-center rounded-lg border border-amber-400 px-3 text-center text-sm font-semibold text-amber-300 hover:bg-amber-400/10"
        >
          Report flooding here · call {r.phone}
        </a>
      )}
      {city.id !== "sf" && <p className="mt-1 text-xs text-slate-300">To report street flooding here, call your city or county public works.</p>}
      <p className="mt-1 text-[11px] text-slate-400">
        Emergency? Call {r.emergency}.{" "}
        <a href={r.page} target="_blank" rel="noopener noreferrer" className={LINK}>
          {r.buttonLabel}
        </a>
      </p>
    </div>
  );
}

export function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-base font-semibold leading-tight">{title}</h2>
      <button onClick={onClose} className="-m-2.5 h-11 w-11 shrink-0 text-slate-400" aria-label="Close">
        ✕
      </button>
    </div>
  );
}

/** First line of a card: the pin's own symbol, who says so, and what it is. */
export function Kind({ pin, children }: { pin: PinKind; children: React.ReactNode }) {
  return (
    <p className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${pin === "x" || pin === "news" || pin === "311" ? "text-rose-200" : "text-amber-200"}`}>
      <PinIcon kind={pin} size={20} />
      {children}
    </p>
  );
}

export function SandbagSheet({ city, site, onClose }: { city: CityConfig; site: SandbagView; onClose: () => void }) {
  return (
    <div className={shell}>
      <div className={card}>
        <Head title={site.name} onClose={onClose} />
        <Kind pin="sandbag">Official · Sandbag pickup</Kind>
        <p className={`mt-2 text-sm font-semibold ${site.status.open ? "text-emerald-300" : "text-slate-100"}`}>
          {site.status.label}
        </p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-400">
          <dt>Where</dt>
          <dd className="text-slate-200">
            {site.location}
            {site.approxPin && (
              <span className="mt-0.5 block text-amber-300">Pin approximate. Go by the cross streets above.</span>
            )}
          </dd>
          <dt>Hours</dt>
          <dd className="text-slate-200">
            {site.hours}
            {site.notes ? ` · ${site.notes}` : ""}
          </dd>
          <dt>Rules</dt>
          <dd className="text-slate-200">{city.help.sandbags.rules}</dd>
        </dl>
        <a href={city.help.sandbags.links[0]?.url} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-block text-sm ${LINK}`}>
          Source: {city.help.sandbags.links[0]?.label}
        </a>
      </div>
    </div>
  );
}

export function ChpSheet({ incident, now, onClose }: { incident: RoadIncident; now: number; onClose: () => void }) {
  return (
    <div className={shell}>
      <div className={card}>
        <Head title={incident.agency === "caltrans" ? incident.type : "Road flooding"} onClose={onClose} />
        <Kind pin="road">Official · {incident.agency === "caltrans" ? "Caltrans" : "Highway Patrol (CHP)"}</Kind>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-400">
          <dt>Where</dt>
          <dd className="text-slate-200">{incident.location}</dd>
          {incident.area && (
            <>
              <dt>Area</dt>
              <dd className="text-slate-200">{incident.area}</dd>
            </>
          )}
          <dt>{incident.agency === "caltrans" ? "Confirmed" : "Reported"}</dt>
          <dd className="text-slate-200">{formatAge(incident.createdAt, now)}</dd>
          {incident.latestDetail && (
            <>
              <dt>Latest</dt>
              <dd className="text-slate-200">{incident.latestDetail}</dd>
            </>
          )}
        </dl>
        <a href={incident.url} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-block text-sm ${LINK}`}>
          Source: {incident.agency === "caltrans" ? "Caltrans QuickMap" : "CHP incident feed"} ↗
        </a>
      </div>
    </div>
  );
}

const BAR = { above: "bg-rose-400", near: "bg-amber-400", normal: "bg-slate-500" } as const;
const MARK = { above: "bg-rose-300", near: "bg-amber-300", normal: "bg-sky-300" } as const;
const dayInitial = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return "SMTWTFS"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};
const nowPt = () => {
  const n = new Date();
  return {
    ymd: n.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }),
    hm: n.toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  };
};
export function TideSheet({ city, onClose }: { city: CityConfig; onClose: () => void }) {
  const [outlook, setOutlook] = useState<TideOutlook | null>(null);
  const [now, setNow] = useState<{ ymd: string; hm: string } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/tides?city=${city.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("tides"))))
      .then((o: TideOutlook) => {
        if (cancelled) return;
        setNow(nowPt());
        setOutlook(o);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [city.id]);
  const unavailable = error || outlook?.failed || (outlook && outlook.days.length === 0);
  const days = outlook?.days ?? [];
  const thr = outlook?.minorFloodFt ?? 0;
  const thrLabel = `${thr.toFixed(2)} ft`;
  // Two decimals near the line so a 7.03 ft peak doesn't read as "7.0" against a "7.0" threshold.
  const fmt = (ft: number) => ft.toFixed(Math.abs(ft - thr) < 0.1 ? 2 : 1);
  // Chart scale: 0 .. a bit above the highest of threshold/peaks/NWS forecasts. Bars are px-based inside a fixed-height box.
  const H = 96;
  const top = Math.max(thr, ...days.map((d) => Math.max(d.peakFt, d.nwsFt ?? 0))) + 0.5;
  const yf = (ft: number) => (ft / top) * H; // unrounded: bars and the threshold line share one scale
  const anyNws = days.some((d) => d.nwsFt != null);
  const anyAlertOnly = days.some((d) => d.alert && d.nwsFt == null);
  const alertNames = [...new Set((outlook?.coastalAlerts ?? []).map((a) => a.event))];
  const headline = outlook && now ? highestUpcoming(days, now.ymd, now.hm) : null;
  const headLevel = headline ? levelFor(headline.ft, thr) : "normal";
  const lvlBadge = (ft: number) => {
    const l = levelFor(ft, thr);
    return l === "above" ? <b className="text-rose-300">At/above flood level</b> : l === "near" ? <b className="text-amber-300">Near flood level</b> : null;
  };
  return (
    <div className={shell}>
      <div className={card}>
        <Head title="Tide outlook" onClose={onClose} />
        <p className="mt-1 text-[11px] uppercase tracking-wide text-amber-300">Official · NOAA predictions + NWS forecast</p>
        {!outlook && !error && <p className="mt-3 text-sm text-slate-400">Loading tide predictions…</p>}
        {unavailable && (
          <p className="mt-3 text-sm text-slate-300">
            Tide predictions are unavailable right now.{" "}
            <a href={city.tide.stationUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
              NOAA station page ↗
            </a>
          </p>
        )}
        {outlook && !unavailable && (
          <>
            {headline && (
              <p className="mt-2 text-sm leading-snug text-slate-100">
                Highest upcoming high tide: <b>{headline.ft.toFixed(1)} ft</b>, {dayLabel(headline.date)} {timeLabel(headline.time)}{" "}
                <span className={headLevel === "above" ? "text-rose-300" : headLevel === "near" ? "text-amber-300" : "text-slate-400"}>
                  ({SOURCE_LABEL[headline.source]})
                </span>
                {headLevel === "above" && <> · at/above the {thrLabel} flood level</>}
                {headLevel === "near" && <> · near the {thrLabel} flood level</>}
              </p>
            )}
            {outlook.surge === "unavailable" && (
              <p className="mt-2 rounded-lg bg-white/5 p-2 text-xs leading-snug text-slate-300">
                Surge information from the NWS is unavailable right now. These are tide predictions only; storm surge, wind and rain can
                push water higher.
              </p>
            )}
            {outlook.surge === "ok" && alertNames.length > 0 && !anyNws && (
              <p className="mt-2 rounded-lg bg-amber-400/10 p-2 text-xs leading-snug text-amber-200">
                The NWS has a coastal flood alert in effect ({alertNames.join(", ")}) but gave no tide heights we could read. The bars
                exclude surge, so water may run higher than shown.{" "}
                <a href={city.nws.forecastUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                  NWS forecast ↗
                </a>
              </p>
            )}
            <p className="mt-2 text-[10px] uppercase tracking-wide text-slate-400">Highest high tide each day (ft above MLLW)</p>
            <div
              role="img"
              aria-label={`Daily high tide for the next ${days.length} days: NOAA tide prediction only${anyNws ? " and NWS forecast including surge" : ""}, against the NWS minor flood level of ${thrLabel}`}
            >
              <div className="relative mt-5" style={{ height: H }}>
                <div className="absolute inset-x-0 z-10 border-t border-dashed border-amber-300" style={{ bottom: yf(thr) }} />
                <div className="absolute inset-0 flex gap-1 border-b border-white/20">
                  {days.map((d) => {
                    const predH = Math.max(yf(d.peakFt), 2);
                    return (
                      <div
                        key={d.date}
                        className={`relative min-w-0 flex-1 ${d.alert && d.nwsFt == null ? "rounded-t border border-dashed border-amber-400/70 bg-amber-400/10" : ""}`}
                      >
                        <div className={`absolute inset-x-0 bottom-0 rounded-t ${BAR[levelFor(d.peakFt, thr)]}`} style={{ height: predH }} />
                        {/* Prediction value sits inside the bar top so the threshold line never crosses it. */}
                        <span
                          className={`absolute inset-x-0 text-center text-[9px] font-medium tabular-nums ${levelFor(d.peakFt, thr) === "normal" ? "text-slate-100" : "text-slate-950"}`}
                          style={{ top: H - predH + 3 }}
                        >
                          {fmt(d.peakFt)}
                        </span>
                        {d.nwsFt != null && (
                          <>
                            <div
                              className={`absolute inset-x-0 z-20 h-[3px] rounded-full ring-1 ring-slate-950 ${MARK[levelFor(d.nwsFt, thr)]}`}
                              style={{ bottom: yf(d.nwsFt) - 1 }}
                            />
                            {d.nwsFt > d.peakFt && (
                              <span
                                className="absolute inset-x-0 z-20 text-center text-[9px] font-semibold tabular-nums text-sky-200"
                                style={{ bottom: yf(d.nwsFt) + 3 }}
                              >
                                {fmt(d.nwsFt)}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="mt-0.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                {days.map((d) => (
                  <span key={d.date} className="text-center text-[10px] tabular-nums text-slate-400">
                    {dayInitial(d.date)} {Number(d.date.slice(8))}
                  </span>
                ))}
              </div>
            </div>
            <ul className="mt-1.5 space-y-0.5 text-[10px] text-slate-400">
              <li>
                <span className="mr-1 inline-block h-2 w-3 rounded-sm bg-slate-500 align-middle" />
                Tide prediction only (NOAA, no surge) · <span className="text-amber-300">amber</span> within 0.5 ft of the level,{" "}
                <span className="text-rose-300">red</span> at or above it
              </li>
              {anyNws && (
                <li>
                  <span className="mr-1 inline-block h-[3px] w-3 rounded-full bg-sky-300 align-middle" />
                  NWS forecast incl. surge (from the active NWS coastal flood alert)
                </li>
              )}
              {anyAlertOnly && (
                <li>
                  <span className="mr-1 inline-block h-2 w-3 rounded-sm border border-dashed border-amber-400/70 bg-amber-400/10 align-middle" />
                  NWS coastal flood alert covers this day; no surge numbers, so the bar excludes surge
                </li>
              )}
              <li>
                <span className="mr-1 inline-block w-3 border-t border-dashed border-amber-300 align-middle" />
                NWS minor flood level {thrLabel}
              </li>
            </ul>

            <ul className="mt-3 space-y-1.5 text-sm">
              {days.map((d) => (
                <li key={d.date} className="space-y-0.5">
                  {d.highs.map((h) => (
                    <p key={"p" + h.time} className="flex flex-wrap gap-x-1.5 text-slate-200">
                      <span>
                        {dayLabel(d.date)} · {timeLabel(h.time)} · {fmt(h.ft)} ft <span className="text-slate-400">tide prediction only</span>
                      </span>
                      {lvlBadge(h.ft)}
                    </p>
                  ))}
                  {(d.nwsHighs ?? []).map((h) => (
                    <p key={"n" + h.time} className="flex flex-wrap gap-x-1.5 text-sky-100">
                      <span>
                        {dayLabel(d.date)} · {timeLabel(h.time)} · {fmt(h.ft)} ft <span className="text-sky-300">NWS forecast incl. surge</span>
                      </span>
                      {lvlBadge(h.ft)}
                    </p>
                  ))}
                  {d.alert && d.nwsFt == null && (
                    <p className="text-xs text-amber-300">
                      {dayLabel(d.date)} · NWS {d.alert} in effect; surge is not included in the numbers above.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 text-xs leading-snug text-slate-300">{city.tide.note}</p>
        <p className="mt-2 text-xs">
          <a href={city.tide.stationUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
            NOAA tide predictions, {city.tide.stationLabel} ({city.tide.station}) ↗
          </a>
          <span className="block text-slate-400">Flood level: NWS minor coastal flood threshold, converted from station datum to MLLW.</span>
        </p>
      </div>
    </div>
  );
}

function TransitItem({ a, now }: { a: TransitAlert; now: number }) {
  return (
    <li className="rounded-lg bg-white/5 p-2 text-sm">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-slate-700 px-1.5 text-[10px] font-bold leading-5 text-slate-100">{a.agency}</span>
        {a.weatherRelated && <span className="rounded bg-amber-400 px-1.5 text-[10px] font-bold uppercase leading-5 text-slate-950">Weather-related</span>}
        {a.postedAt && now > 0 && <span className="text-[11px] text-slate-400">Updated {formatAge(a.postedAt, now)}</span>}
      </p>
      <p className="mt-1 text-slate-200">{a.text}</p>
      <a href={a.url} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-block text-xs ${LINK}`}>
        Source: BART ↗
      </a>
    </li>
  );
}

export function TransitSheet({ data, failed, now, onClose }: { data: TransitPayload | null; failed: boolean; now: number; onClose: () => void }) {
  const advisories = (data?.alerts ?? []).filter((a) => a.kind === "advisory");
  const weather = advisories.filter((a) => a.weatherRelated);
  const other = advisories.filter((a) => !a.weatherRelated);
  const elevators = (data?.alerts ?? []).filter((a) => a.kind === "elevator");
  const bartDown = !data ? failed : data.failed.includes("BART");
  return (
    <div className={shell}>
      <div className={card}>
        <Head title="Transit" onClose={onClose} />
        <p className="mt-1 text-[11px] uppercase tracking-wide text-amber-300">Official · BART</p>
        {!data && !failed && <p className="mt-3 text-sm text-slate-400">Loading BART advisories…</p>}
        {bartDown && (
          <p className="mt-3 text-sm text-slate-300">
            BART advisories are unavailable right now.{" "}
            <a href={BART_ADVISORIES_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
              BART advisories ↗
            </a>
          </p>
        )}
        {data && !bartDown && (
          <>
            {advisories.length === 0 && <p className="mt-3 text-sm text-slate-300">No BART advisories posted.</p>}
            {weather.length > 0 && (
              <ul className="mt-3 space-y-2">
                {weather.map((a) => (
                  <TransitItem key={a.id} a={a} now={now} />
                ))}
              </ul>
            )}
            {other.length > 0 && (
              <>
                {weather.length > 0 && <p className="mb-1 mt-3 text-[10px] uppercase tracking-wide text-slate-400">Other advisories</p>}
                <ul className={`${weather.length > 0 ? "" : "mt-3 "}space-y-2`}>
                  {other.map((a) => (
                    <TransitItem key={a.id} a={a} now={now} />
                  ))}
                </ul>
              </>
            )}
            {elevators.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-slate-300">Elevators ({elevators.length})</summary>
                <ul className="mt-2 space-y-2">
                  {elevators.map((a) => (
                    <TransitItem key={a.id} a={a} now={now} />
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        {data && data.pending.length > 0 && (
          <p className="mt-3 text-xs text-slate-400">{data.pending.join(", ").replace(/, ([^,]*)$/, " and $1")} alerts coming soon.</p>
        )}
        <p className="mt-2 text-xs text-slate-400">Service status only. Check the agency before you travel; flooding can change routes quickly.</p>
      </div>
    </div>
  );
}

export function HelpSheet({
  city,
  sandbags,
  onShowSandbags,
  onClose,
}: {
  city: CityConfig;
  sandbags: SandbagView[];
  onShowSandbags: () => void;
  onClose: () => void;
}) {
  const best = sandbags.find((s) => s.status.open) ?? sandbags[0];
  const h = city.help;
  const ext = (l: { label: string; url: string; internal?: boolean }) =>
    l.internal ? (
      <a key={l.url} href={l.url} className={LINK}>
        {l.label}
      </a>
    ) : (
      <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={LINK}>
        {l.label}
      </a>
    );
  const sandbagLinks = h.sandbags.links.flatMap((l, i) => (i === 0 ? [ext(l)] : [" · ", ext(l)]));
  return (
    <div className={shell}>
      <div className={card}>
        <Head title="Help" onClose={onClose} />

        <p className="mb-1 mt-3 text-[10px] uppercase tracking-wide text-slate-400">What the pins and colors mean</p>
        <ul className="space-y-1.5 text-sm">
          <li className="flex gap-2">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" />
            <span>
              <b>Observed</b>{" "}
              <span className="text-slate-300">
                · posts on X, news reports and SF 311 calls. Pins fade as they age. A dashed edge means the spot is approximate.
              </span>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400" />
            <span>
              <b>Official</b>{" "}
              <span className="text-slate-300">
                · {city.officialSources}: alerts, tides, {city.layers.sandbagPins ? "sandbag sites, " : ""}CHP road flooding, NOAA river gauges near or above flood stage.
              </span>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-sky-400" />
            <span>
              <b>Modeled</b> <span className="text-slate-300">· long-term flood risk zones. Not live water.</span>
            </span>
          </li>
        </ul>

        <p className="mb-1 mt-4 text-[10px] uppercase tracking-wide text-amber-300">What to do (official)</p>
        <ul className="space-y-2 text-sm">
          <li>
            <b>Get alerts.</b> {h.alerts.text}{" "}
            {h.alerts.actions.flatMap((a, i) => (i === 0 ? [ext(a)] : [" · ", ext(a)]))}
          </li>
          <li>
            <b>{h.report.phone ? "Report flooding." : "Before you drive."}</b>{" "}
            {h.report.phone && (
              <>
                Call{" "}
                <a href={`tel:${h.report.phone}`} className={LINK}>
                  {h.report.phone}
                </a>{" "}
                ({h.report.phoneNote}) or{" "}
              </>
            )}
            {!h.report.phone && h.report.phoneNote ? `${h.report.phoneNote} ` : ""}
            <a href={h.report.page} target="_blank" rel="noopener noreferrer" className={LINK}>
              {h.report.onlineLabel}
            </a>
            . Emergency? Call {h.report.emergency}.
          </li>
          <li>
            <b>Sandbags.</b>{" "}
            {city.id === "sf" ? (
              <>
                {best ? (
                  <>
                    {best.name}: {best.status.label}.{" "}
                  </>
                ) : (
                  "No upcoming sites listed. "
                )}
                <button onClick={onShowSandbags} className={LINK}>
                  See map
                </button>
                {" · "}
                {sandbagLinks}
              </>
            ) : (
              <>
                {h.sandbags.text}{" "}
                <span className="block pt-0.5">{sandbagLinks}</span>
              </>
            )}
            {h.sandbags.rules && <span className="block text-xs text-slate-400">{h.sandbags.rules}</span>}
          </li>
          {h.extras.map((x) => (
            <li key={x.link.url}>
              <b>{x.lead}</b> {x.text ? <>{x.text} </> : null}
              {ext(x.link)}
            </li>
          ))}
        </ul>

        <p className="mb-1 mt-4 text-[10px] uppercase tracking-wide text-amber-300">Tides</p>
        <p className="text-sm text-slate-300">
          <b className="text-slate-100">Tide outlook</b> (Layers menu, or the tide line in the banner when a high tide is near the flood level)
          charts the next 10 days of NOAA high tides against the NWS minor flood level. When an NWS coastal flood alert gives tide
          heights, they are shown separately as &quot;NWS forecast incl. surge&quot;; NOAA predictions alone exclude surge, and rain and wind can
          push water higher.
        </p>

        {city.layers.transit && (
          <>
            <p className="mb-1 mt-4 text-[10px] uppercase tracking-wide text-amber-300">Transit</p>
            <p className="text-sm text-slate-300">
              <b className="text-slate-100">Transit</b> (Layers menu) lists official BART service advisories and elevator status. Muni, Caltrain and
              ferry alerts are coming soon.
            </p>
          </>
        )}

        <p className="mb-1 mt-4 text-[10px] uppercase tracking-wide text-sky-300">Official maps</p>
        <ul className="space-y-1 text-sm">
          {h.maps.map((m) => (
            <li key={m.url}>{ext(m)}</li>
          ))}
        </ul>

        <p className="mt-4 text-[11px] leading-snug text-slate-500">{city.disclaimer}</p>
      </div>
    </div>
  );
}
