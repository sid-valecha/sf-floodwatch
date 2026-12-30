// Post sources for the reports pipeline. No next/* imports here so scripts/ can use this under tsx.

export interface RawPost {
  id: string;
  text: string;
  createdAt: string; // ISO
  author: string;
  url: string;
  imageUrls: string[];
}

/** One city's paid-report settings (see cities.ts). */
export interface ReportsCity {
  id: string;
  name: string; // used in prompts, e.g. "San Francisco"
  query: string; // X recent-search query
  /** More searches run on every refresh, each with its own place marker and reservation. */
  extraQueries?: string[];
  /** Posts to read per search after a long gap (or on the first run), so the busiest hours are not skipped. */
  catchUpPosts?: number;
  nwsPoint: string; // "lat,lon" for the NWS alert lookup
  /** All points to check when one is not enough (a large city). Defaults to [nwsPoint]. */
  nwsPoints?: string[];
  neighborhoods: string[];
  /** The same names grouped by area, for the prompt. */
  areas?: Record<string, string[]>;
}

export interface XReadOptions {
  /** Newest post id already read (shared). Wins over startTime. */
  sinceId?: string;
  /** ISO start of the window, used when there is no usable sinceId. */
  startTime?: string;
  max: number;
  signal?: AbortSignal;
}

// ---- X API v2 recent search ----
interface XMedia {
  media_key: string;
  type: string;
  url?: string;
  preview_image_url?: string;
}
interface XSearchResponse {
  data?: { id: string; text: string; created_at: string; author_id: string; attachments?: { media_keys?: string[] } }[];
  includes?: { media?: XMedia[]; users?: { id: string; username: string }[] };
  meta?: { result_count: number };
  errors?: unknown[];
}

export class XHttpError extends Error {
  readonly status: number;
  constructor(status: number, body: string) {
    super(`X API ${status}: ${body}`);
    this.status = status;
  }
}

export class XApiSource {
  name = "x-api";
  private token: string;
  private city: ReportsCity;
  private fetchImpl: typeof fetch;
  constructor(token: string, city: ReportsCity, fetchImpl: typeof fetch = fetch) {
    this.token = token;
    this.city = city;
    this.fetchImpl = fetchImpl;
  }

  /** The caller reserves the budget first; this makes exactly one request. */
  async fetchPosts(o: XReadOptions): Promise<RawPost[]> {
    const params = new URLSearchParams({
      query: this.city.query,
      max_results: String(o.max),
      expansions: "attachments.media_keys,author_id",
      "media.fields": "url,preview_image_url,type",
      "tweet.fields": "created_at,author_id,attachments",
      "user.fields": "username",
    });
    if (o.sinceId) params.set("since_id", o.sinceId);
    else if (o.startTime) params.set("start_time", o.startTime);
    const t0 = Date.now();
    console.log("[reports] upstream call: X API recent search");
    const res = await this.fetchImpl(`https://api.x.com/2/tweets/search/recent?${params}`, {
      headers: { Authorization: `Bearer ${this.token}`, "User-Agent": "flood-map/1.0" },
      signal: o.signal ? AbortSignal.any([AbortSignal.timeout(10_000), o.signal]) : AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new XHttpError(res.status, (await res.text()).slice(0, 200));
    const j = (await res.json()) as XSearchResponse;
    const tweets = j.data ?? [];
    const media = new Map((j.includes?.media ?? []).map((m) => [m.media_key, m]));
    const users = new Map((j.includes?.users ?? []).map((u) => [u.id, u.username]));
    const posts = tweets.map((t) => {
      const author = users.get(t.author_id) ?? t.author_id;
      const imageUrls = (t.attachments?.media_keys ?? [])
        .map((k) => media.get(k))
        .map((m) => (m ? (m.type === "photo" ? m.url : m.preview_image_url) : undefined))
        .filter((u): u is string => !!u);
      return {
        id: t.id,
        text: t.text,
        createdAt: t.created_at,
        author,
        url: `https://x.com/${author}/status/${t.id}`,
        imageUrls,
      };
    });
    console.log(`[reports] X API: ${posts.length} posts in ${Date.now() - t0}ms`);
    return posts;
  }
}

// ---- Fallback: Grok with the x_search tool (xAI Responses API) ----
// Minimal. Asking for JSON (strict schema or plain) made Grok answer [] without searching, so we ask
// for one line per post and parse the status URLs. Image URLs are whatever Grok reports (often none).
export const GROK_MODEL = "grok-4.20-non-reasoning"; // grok-4.7 + x_search exceeded 60 s in testing

export class GrokXSearchSource {
  name = "grok-x-search";
  private apiKey: string;
  private city: ReportsCity;
  private fetchImpl: typeof fetch;
  constructor(apiKey: string, city: ReportsCity, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.city = city;
    this.fetchImpl = fetchImpl;
  }

  /** Paid, with no readable post cap: the caller reserves a flat amount and rate-limits it. */
  async fetchPosts(signal?: AbortSignal): Promise<RawPost[]> {
    const t0 = Date.now();
    const now = Date.now();
    const from = new Date(now - 24 * 3600_000).toISOString().slice(0, 10);
    const to = new Date(now + 24 * 3600_000).toISOString().slice(0, 10);
    console.log("[reports] upstream call: xAI x_search");
    const res = await this.fetchImpl("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json", "User-Agent": "flood-map/1.0" },
      signal: signal ? AbortSignal.any([AbortSignal.timeout(45_000), signal]) : AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model: GROK_MODEL,
        store: false,
        tools: [{ type: "x_search", from_date: from, to_date: to }],
        input: [
          {
            role: "user",
            content:
              `Search X for recent posts (last 6 hours) about street flooding in ${this.city.name}, preferring posts with photos. List up to 20 with their post URLs. ` +
              "Format each post as ONE line: <post URL> | <created_at ISO time> | <full post text on one line> | <attached image URLs separated by spaces, or none>",
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`xAI x_search ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const text = outputText(await res.json());
    if (process.env.DEBUG_XS) console.log(text.slice(0, 1200));
    const seen = new Set<string>();
    const posts: RawPost[] = [];
    for (const line of text.split("\n")) {
      const m = line.match(/https:\/\/(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/);
      if (!m || seen.has(m[2])) continue;
      seen.add(m[2]);
      const parts = line.split("|").map((s) => s.trim());
      const when = parts.find((s) => /^\d{4}-\d{2}-\d{2}T/.test(s));
      if (!when || isNaN(Date.parse(when))) continue; // no parseable time: drop rather than default to now
      const body = (parts.length >= 4 ? parts.slice(2, -1) : parts.slice(2)).join(" | ") || line;
      posts.push({
        id: m[2],
        text: body,
        createdAt: new Date(when).toISOString(),
        author: m[1],
        url: `https://x.com/${m[1]}/status/${m[2]}`,
        imageUrls: line.match(/https:\/\/pbs\.twimg\.com\/[^\s|)\]]+/g) ?? [],
      });
    }
    console.log(`[reports] Grok x_search: ${posts.length} posts in ${Date.now() - t0}ms`);
    return posts;
  }
}

/** Extracts the output_text of the message item from a Responses API result. */
export function outputText(j: unknown): string {
  const out = (j as { output?: { type: string; content?: { type: string; text?: string }[] }[] }).output ?? [];
  const msg = out.find((o) => o.type === "message");
  const text = msg?.content?.find((c) => c.type === "output_text")?.text;
  if (!text) throw new Error("xAI response had no output_text");
  return text;
}
