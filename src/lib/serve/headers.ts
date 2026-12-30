/** Shared CDN copy for a few seconds: a burst of visitors from one link becomes one function call. */
export const cdnCache = (seconds: number): HeadersInit => ({
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Vercel-CDN-Cache-Control": `max-age=${seconds}, stale-while-revalidate=${seconds}`,
});
