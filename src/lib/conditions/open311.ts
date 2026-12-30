// Flooding calls to a city's 311 line, through the Open311 GeoReport v2 standard. Free, no key.
// OBSERVED but unverified: residents report these, and the city closes a case once it has dealt with it.
// Another city plugs in by adding an `open311` block to its entry in cities/server.ts. No next/* imports.
import type { Report } from "../types";

export interface Open311Config {
  /** GeoReport v2 base, without a trailing slash. */
  baseUrl: string;
  serviceCode: string;
  /** Request details that must match exactly for a call to count as street flooding. */
  match: Record<string, string>;
  /** Public page for one request: the id is appended. */
  recordUrl: string;
}

export interface Raw311 {
  service_request_id?: string;
  status?: string;
  requested_datetime?: string;
  address?: string;
  lat?: number | string;
  long?: number | string;
  details?: Record<string, unknown> | null;
}

const UA = "flood-map/1.0";
const PAGE = 100;
const MAX_PAGES = 4;
const WINDOW_MS = 12 * 3600_000; // same as X posts
const MERGE_KM = 0.08;

/** "1880 Illinois St" -> "1800 block of Illinois St"; a corner keeps its two streets. House numbers are never shown. */
export function blockOf(address: string): { label: string; corner: boolean } | null {
  const a = address.split(/,\s*(?:virtual|san francisco)\b/i)[0].trim();
  const corner = /^intersection\s+(.+?),\s*(.+)$/i.exec(a);
  if (corner) return { label: `${corner[1].trim()} & ${corner[2].trim()}`, corner: true };
  const m = /^(\d+)\S*\s+(.+)$/.exec(a);
  if (!m) return null;
  const street = m[2].replace(/\s*(?:#|\b(?:apt|unit|suite|ste)\b).*$/i, "").replace(/,.*$/, "").trim();
  const block = Math.floor(Number(m[1]) / 100) * 100;
  return street ? { label: block ? `${block} block of ${street}` : `first block of ${street}`, corner: false } : null;
}

/** Raw requests -> open street-flooding calls, newest first, one per spot. The caller's words and photo are not kept. */
export function parse311(raw: Raw311[], cfg: Open311Config, nowMs: number, placeOf: (lng: number, lat: number) => string | null): Report[] {
  const out: Report[] = [];
  const sorted = [...raw].sort((a, b) => Date.parse(b.requested_datetime ?? "") - Date.parse(a.requested_datetime ?? ""));
  const seen = new Set<string>();
  for (const r of sorted) {
    const id = r.service_request_id;
    if (!id || !/^[\w-]+$/.test(id) || seen.has(id) || r.status !== "open") continue;
    seen.add(id);
    if (!Object.entries(cfg.match).every(([k, v]) => r.details?.[k] === v)) continue;
    const at = Date.parse(r.requested_datetime ?? "");
    if (!Number.isFinite(at) || nowMs - at > WINDOW_MS || at - nowMs > 10 * 60_000) continue;
    const lat = Number(r.lat);
    const lng = Number(r.long);
    const where = blockOf(r.address ?? "");
    const neighborhood = lat && lng ? placeOf(lng, lat) : null;
    if (!where || !neighborhood) continue;
    const near = out.find((o) => Math.hypot((o.lng - lng) * 88, (o.lat - lat) * 111) <= MERGE_KM);
    if (near) {
      near.alsoReportedBy = (near.alsoReportedBy ?? 0) + 1;
      continue;
    }
    // A house address is rounded to about a block, so the pin never marks one home.
    const digits = where.corner ? 5 : 3;
    out.push({
      id: `311-${id}`,
      source: "311",
      url: cfg.recordUrl + id,
      createdAt: new Date(at).toISOString(),
      summary: `Street flooding: ${where.label}`,
      severity: "low", // 311 does not say how deep
      neighborhood,
      crossStreet: where.label,
      locationEvidence: "text",
      confidence: 0.5,
      isFirsthand: true,
      lng: Number(lng.toFixed(digits)),
      lat: Number(lat.toFixed(digits)),
      approximate: !where.corner,
    });
  }
  return out;
}

export async function fetch311(
  cfg: Open311Config,
  nowMs: number,
  placeOf: (lng: number, lat: number) => string | null,
  fetchFn: typeof fetch = fetch,
): Promise<Report[]> {
  const start = new Date(nowMs - WINDOW_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
  const signal = AbortSignal.timeout(15_000);
  const all: Raw311[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const q = new URLSearchParams({ service_code: cfg.serviceCode, status: "open", start_date: start, per_page: String(PAGE), page: String(page) });
    const res = await fetchFn(`${cfg.baseUrl}/requests.json?${q}`, { headers: { "User-Agent": UA }, signal, cache: "no-store" });
    if (!res.ok) throw new Error(`311 ${res.status}`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error("311: unexpected response");
    all.push(...(rows as Raw311[]));
    if (rows.length < PAGE) break;
  }
  return parse311(all, cfg, nowMs, placeOf);
}
