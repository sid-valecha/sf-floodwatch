import type { Metadata } from "next";
import type { Region } from "./cities/regions";

/** Title, description and share card for a region link. */
export function pageMetadata(r: Region): Metadata {
  const description = `Live flood map for ${r.covers}: flood reports, road flooding, river levels, NWS alerts and flood zones.`;
  const image = { url: `/og/${r.id}.png`, width: 1200, height: 630, alt: `${r.title}: live flood map` };
  return {
    title: r.title,
    description,
    openGraph: { title: r.title, description, url: r.path, siteName: "Bay Area Flood Watch", type: "website", images: [image] },
    twitter: { card: "summary_large_image", title: r.title, description, images: [image] },
  };
}
