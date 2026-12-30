// The Bay Area map is one map with a tab per region. Client-safe, no imports.
export type RegionId = "bay" | "sf" | "peninsula" | "south-bay" | "east-bay" | "north-bay";
/** A region a place can belong to (every tab except "All Bay"). */
export type PlaceRegion = Exclude<RegionId, "bay">;

export interface Region {
  id: RegionId;
  tab: string; // bottom tab label
  name: string; // "South Bay"
  title: string; // page title and share card
  covers: string; // counties, for descriptions
  path: string;
  /** What the map frames when the tab is chosen: [west, south], [east, north]. */
  bounds: [[number, number], [number, number]];
  /** What the region's flood-zone file covers. Wider than `bounds`: Gilroy is in the South Bay file, not the tab's frame. */
  floodBounds?: [[number, number], [number, number]];
}

export const REGIONS: Region[] = [
  { id: "bay", tab: "All Bay", name: "Bay Area", title: "Bay Area Flood Watch", covers: "all nine Bay Area counties", path: "/", bounds: [[-122.85, 37.0], [-121.6, 38.5]] },
  { id: "sf", tab: "SF", name: "San Francisco", title: "SF Flood Watch", covers: "San Francisco", path: "/sf", bounds: [[-122.52, 37.705], [-122.355, 37.815]], floodBounds: [[-122.53, 37.59], [-122.32, 37.88]] },
  { id: "peninsula", tab: "Peninsula", name: "Peninsula", title: "Peninsula Flood Watch", covers: "San Mateo County", path: "/peninsula", bounds: [[-122.53, 37.42], [-122.08, 37.7]], floodBounds: [[-122.53, 37.1], [-122.08, 37.72]] },
  { id: "south-bay", tab: "South", name: "South Bay", title: "South Bay Flood Watch", covers: "San Jose and Santa Clara County", path: "/south-bay", bounds: [[-122.16, 37.12], [-121.7, 37.47]], floodBounds: [[-122.21, 36.84], [-121.28, 37.52]] },
  { id: "east-bay", tab: "East", name: "East Bay", title: "East Bay Flood Watch", covers: "Alameda and Contra Costa counties", path: "/east-bay", bounds: [[-122.42, 37.47], [-121.68, 38.06]], floodBounds: [[-122.44, 37.4], [-121.31, 38.45]] },
  { id: "north-bay", tab: "North", name: "North Bay", title: "North Bay Flood Watch", covers: "Marin, Sonoma, Napa and Solano counties", path: "/north-bay", bounds: [[-123.02, 37.84], [-122.0, 38.55]], floodBounds: [[-123.54, 37.81], [-121.4, 38.96]] },
];

export const PLACE_REGIONS = REGIONS.map((r) => r.id).filter((id): id is PlaceRegion => id !== "bay");
export const getRegion = (id: RegionId): Region => REGIONS.find((r) => r.id === id)!;
export const regionFromPath = (path: string): RegionId => REGIONS.find((r) => r.path === path.replace(/\/+$/, ""))?.id ?? "bay";
