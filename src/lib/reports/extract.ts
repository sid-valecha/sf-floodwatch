// Grok vision extraction: one batched xAI Responses call over post texts + photos.
import { outputText } from "./sources.ts";
import type { RawPost, ReportsCity } from "./sources";

// Non-reasoning Grok 4.20 accepts ["text","image"] (GET /v1/language-models) and is fast enough for a
// request-time refresh; grok-4.7 (reasoning) took >90 s on a 25-post vision batch.
export const EXTRACT_MODEL = "grok-4.20-non-reasoning";
const BATCH = 5;


export interface Extraction {
  post_id: string;
  neighborhood: string | null;
  cross_street: string | null;
  location_evidence: string;
  severity: "low" | "med" | "high";
  summary: string;
  is_firsthand: boolean;
  is_flooding: boolean;
  /** false: the post looks back at earlier flooding. Missing in old data. */
  is_current?: boolean;
  confidence: number;
  incident_key: string;
}

const schemaFor = (neighborhoods: string[]) => ({
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "post_id",
          "neighborhood",
          "cross_street",
          "location_evidence",
          "severity",
          "summary",
          "is_firsthand",
          "is_flooding",
          "is_current",
          "confidence",
          "incident_key",
        ],
        properties: {
          post_id: { type: "string" },
          neighborhood: { type: ["string", "null"], enum: [...neighborhoods, null] },
          cross_street: { type: ["string", "null"] },
          location_evidence: { type: "string" },
          severity: { type: "string", enum: ["low", "med", "high"] },
          summary: { type: "string" },
          is_firsthand: { type: "boolean" },
          is_flooding: { type: "boolean" },
          is_current: { type: "boolean" },
          confidence: { type: "number" },
          incident_key: { type: "string" },
        },
      },
    },
  },
});

const instructionsFor = (city: ReportsCity) => `You analyze X posts about possible street flooding in ${city.name} during a storm.
For EACH post below, return one item with:
- post_id: the post's id exactly as given.
- neighborhood: one value copied exactly from this list, or null if you cannot tell: ${JSON.stringify(city.areas ?? city.neighborhoods)}${city.areas ? "\n  The list is grouped by area; return only the place name. For a freeway or creek, choose the place it runs through at that spot. For the SFO airport use Millbrae. If a post names a city that is in the list, that is enough: use it. The Bay Area here means nine counties: San Francisco, San Mateo, Santa Clara, Alameda, Contra Costa, Marin, Sonoma, Napa and Solano. Santa Cruz, Monterey and San Benito counties are outside it: set is_flooding false. If a post names only a whole county or 'the Bay Area', or only a direction from a city ('north of San Francisco'), return null. In a statewide or national news story, do not use the reporter's backdrop as the place: return null." : ""}
- cross_street: the intersection or street address (e.g. "Folsom St & 17th St"; for a freeway, the freeway and the crossing road, e.g. "US-101 & Alum Rock Ave"), or null.
- location_evidence: how you located it: "text", "image: street sign", "image: landmark", "image: business", or "both" (text and photo agree).
- severity: low (ponding/puddles), med (lane or sidewalk flooded, cars slowed), high (deep water, stalled cars, water entering buildings). Judge by the water only: downed trees or power lines do not raise it.
- summary: at most 15 words describing the flooding, not other storm damage.
- is_firsthand: true if the poster appears to be on scene (own photo, present tense).
- is_flooding: true if the post shows or reports real flooding in ${city.name} from the current storm (the last 24 hours before created_at): flooded streets, freeways, homes, lots or runways, roads closed by flooding, water rescues, creeks over their banks. False for general safety advice (even with a photo of a flooded road), anniversaries of old floods ("four years ago today"), forecasts, warnings with no flooding reported, a road that has reopened or cleared, an evacuation that was lifted or residents allowed home, landslides without water, posts mainly about a death or a body found, jokes, other regions, flooding from earlier storms or years, ads or posts promoting a product or app, river statistics with no flooding described, images that look AI-generated or staged (blank or garbled signs, impossible intersections), and unrelated "flood" usage.
- is_current: true if the flooding or closure was happening when the post was made (present tense, a live closure, "ongoing", "remains closed"). False if the post looks back ("last night", "Tuesday", a news recap or compilation, footage someone recorded earlier, or a stated time well before created_at).
- confidence: 0-1, your confidence in the flooding AND the location.
- incident_key: a short lowercase hyphenated slug naming the ONE physical event shown or described (e.g. "waymo-stalled-oak-st", "moscone-ceiling-leak"). Reposts, quote-posts, replies or commentary about the same event MUST share the exact same key, even from different accounts or with different photos. Use a distinct key for each distinct event.
Look carefully at the photos: read street signs, business names and storefronts, transit stops, and landmarks to locate the scene. If the photo is a screenshot of a map, use the roads and places labelled on it.
Return null rather than guess. A sign counts only if you can read a place or street name on it; a reposted clip captioned only with a city name has no neighborhood. If the text names one city and the photo suggests another, trust the text. Never invent a neighborhood or street that isn't supported by the text or photo.`;

function buildInput(city: ReportsCity, posts: RawPost[], withImages: boolean) {
  const content: ({ type: "input_text"; text: string } | { type: "input_image"; image_url: string; detail: string })[] = [
    { type: "input_text", text: instructionsFor(city) },
  ];
  for (const p of posts) {
    content.push({
      type: "input_text",
      text: `--- POST post_id=${p.id} author=@${p.author} created_at=${p.createdAt}\n${p.text}${
        withImages && p.imageUrls[0] ? "\n(photo follows)" : ""
      }`,
    });
    if (withImages && p.imageUrls[0]) content.push({ type: "input_image", image_url: p.imageUrls[0], detail: "high" });
  }
  return [{ role: "user", content }];
}

export interface ExtractContext {
  city: ReportsCity;
  apiKey: string;
  /** Reserve `n` posts of Grok budget before each paid call (the text retry reserves again); false = refuse. */
  reserve: (n: number) => Promise<boolean>;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

async function callGrok(ctx: ExtractContext, posts: RawPost[], withImages: boolean): Promise<Extraction[]> {
  console.log(`[reports] upstream call: xAI extract (${posts.length} posts, ${withImages ? "vision" : "text"})`);
  const { signal } = ctx;
  const res = await (ctx.fetchImpl ?? fetch)("https://api.x.ai/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.apiKey}`, "Content-Type": "application/json", "User-Agent": "flood-map/1.0" },
    signal: signal ? AbortSignal.any([AbortSignal.timeout(45_000), signal]) : AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model: EXTRACT_MODEL,
      store: false,
      input: buildInput(ctx.city, posts, withImages),
      text: { format: { type: "json_schema", name: "flood_extractions", strict: true, schema: schemaFor(ctx.city.neighborhoods) } },
    }),
  });
  if (!res.ok) throw new Error(`xAI extract ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (JSON.parse(outputText(await res.json())) as { items: Extraction[] }).items;
}

interface BatchResult {
  items: Extraction[];
  /** false when the budget refused, so nothing was sent and this is not an attempt. */
  attempted: boolean;
  mode: string;
}

async function extractBatch(ctx: ExtractContext, posts: RawPost[]): Promise<BatchResult> {
  if (!(await ctx.reserve(posts.length))) return { items: [], attempted: false, mode: "budget" };
  try {
    return { items: await callGrok(ctx, posts, true), attempted: true, mode: "vision" };
  } catch (e) {
    if (ctx.signal?.aborted) return { items: [], attempted: true, mode: "failed" }; // overall deadline hit: no retry
    console.warn(`[reports] Grok vision batch failed (${(e as Error).message.slice(0, 160)}); retrying text-only`);
    // The text retry is a second paid call: it needs its own reservation (the first one is kept, we may have been billed).
    if (!(await ctx.reserve(posts.length))) return { items: [], attempted: true, mode: "failed" };
    try {
      return { items: await callGrok(ctx, posts, false), attempted: true, mode: "text" };
    } catch (e2) {
      console.warn(`[reports] Grok text batch failed (${(e2 as Error).message.slice(0, 160)})`);
      return { items: [], attempted: true, mode: "failed" };
    }
  }
}

export interface ExtractResult {
  items: Extraction[];
  /** Posts that were sent in a batch that failed, or that a successful batch left out. These count as an attempt. */
  failedIds: string[];
  /** Posts that were sent at all. */
  attemptedIds: string[];
}

/** Extracts in parallel batches of 5 posts. The caller limits how many posts it passes (policy: 15 per refresh). */
export async function extract(ctx: ExtractContext, posts: RawPost[]): Promise<ExtractResult> {
  if (!posts.length) return { items: [], failedIds: [], attemptedIds: [] };
  const t0 = Date.now();
  const batches: RawPost[][] = [];
  for (let i = 0; i < posts.length; i += BATCH) batches.push(posts.slice(i, i + BATCH));
  const results = await Promise.all(batches.map((b) => extractBatch(ctx, b)));
  const ids = new Set(posts.map((p) => p.id));
  const items: Extraction[] = [];
  const attemptedIds: string[] = [];
  const failedIds: string[] = [];
  results.forEach((r, bi) => {
    if (!r.attempted) return;
    const batchIds = batches[bi].map((p) => p.id);
    attemptedIds.push(...batchIds);
    if (r.mode === "failed") {
      failedIds.push(...batchIds);
      return;
    }
    const got = new Set<string>();
    for (const i of r.items) {
      if (!batchIds.includes(i.post_id) || got.has(i.post_id) || !ids.has(i.post_id)) continue; // unknown or duplicate id
      got.add(i.post_id);
      items.push(i);
    }
    for (const id of batchIds) if (!got.has(id)) failedIds.push(id);
  });
  const modes = results.map((r) => r.mode).join(",");
  console.log(`[reports] Grok ${EXTRACT_MODEL} [${modes}]: ${posts.length} posts -> ${items.length} items in ${Date.now() - t0}ms`);
  return { items, failedIds, attemptedIds };
}
