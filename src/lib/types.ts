// Shared types. Every item on the map belongs to exactly one information kind,
// and the UI keeps the three visually distinct.
import type { PlaceRegion } from "./cities/regions";

export type InfoKind = "observed" | "official" | "modeled";

export type Severity = "low" | "med" | "high";

export type ReportSourceName = "x" | "news" | "311";

export type LocationEvidence = "text" | "image" | "both" | "neighborhood";

export interface Report {
  id: string;
  source: ReportSourceName;
  url: string;
  createdAt: string; // ISO
  author?: string;
  text?: string;
  summary: string;
  severity: Severity;
  neighborhood: string;
  /** Bay Area region. Set on seeded news items; X reports get it from their neighborhood. */
  region?: PlaceRegion;
  crossStreet: string | null;
  locationEvidence: LocationEvidence;
  /** Grok's own words about how it located the post, e.g. "image: street sign" */
  locationDetail?: string;
  confidence: number; // 0-1
  isFirsthand: boolean;
  /** An evacuation order confirmed by hand (never set from a post): shown at the top of the map for 12 h. */
  evacuation?: boolean;
  /** A road closure checked by hand and still in effect: stays on the map whatever the time filter, until its entry is removed. */
  closed?: boolean;
  /** The post looks back at earlier flooding, so its age is not the age of the flooding. */
  recap?: boolean;
  imageUrl?: string;
  lng: number;
  lat: number;
  /** true when the pin is placed at a neighborhood centroid, not a geocoded street */
  approximate: boolean;
  /** Other posts about the same incident that were merged into this pin */
  alsoReportedBy?: number;
  relatedUrls?: string[];
}

export interface ReportsPayload {
  reports: Report[];
  mode: "live" | "snapshot";
  fetchedAt: string;
  note?: string;
}

export interface Hotspot {
  name: string;
  lng: number;
  lat: number;
  why: string;
  /** Where the claim came from (shown as a link). */
  source?: string;
  sourceTitle?: string;
}
