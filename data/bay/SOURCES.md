# Bay Area data pack: sources and processing

Built 2026-12-30. All downloads used User-Agent `flood-map/1.0`; raw files were kept outside the repo and parsed as data only. Rebuild steps are at the bottom (`scripts/bay/`, reuses `scripts/la/geo-utils.ts`).

Regions (exact ids): `sf` = San Francisco; `peninsula` = San Mateo; `south-bay` = Santa Clara; `east-bay` = Alameda + Contra Costa; `north-bay` = Marin + Sonoma + Napa + Solano.

## Counties: `data/bay/counties.geojson` (9 features, 50 KB)
- Source: Census TIGERweb `tigerWMS_Current/MapServer/82` (Counties), `maxAllowableOffset=0.0002`: https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer/82
- These are the legal boundaries, so they include bay water to the county line and ocean out to the 3 nm limit. This was chosen over the land-only cartographic boundary file because the 1:500k land file sits tighter than the road network at the shore, so bridges, piers and shoreline highway points could fall outside. NOT "land only".
- Douglas-Peucker 0.0008 deg (~80 m), 5 decimals. Properties `{county, region}`.

## San Francisco files: `public/data/*.geojson`
- `sfpuc-100yr.geojson`: SFPUC 100-Year Storm Flood Risk Zone, July 2022, DataSF `jzu3-4yxp` (PDDL).
- `neighborhoods.geojson`: Analysis Neighborhoods, DataSF (PDDL).
- `storm-drains.geojson`: Stormwater inlets, drains and catch basins, DataSF `jtgq-b7c5` (PDDL).
- `fema-flood.geojson`: FEMA flood hazards, from DataSF.
- The dataset ids were matched by title on 2026-12-30, after the files were built.

## Neighborhoods: `public/data/bay/neighborhoods.geojson` (284 features, 698 KB)
- 41 SF features from `public/data/neighborhoods.geojson`, geometry and names unchanged, plus `region:"sf"`.
- 243 others: Census 2023 cartographic boundary (1:500k, shoreline-clipped) places, CA: https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_06_place_500k.zip . Incorporated places and CDPs whose representative point lies in one of the 8 non-SF counties. `nhood` = Census `NAME` (no city/CDP suffix). Duplicates get the county appended: `Mountain View (Santa Clara)` / `Mountain View (Contra Costa)`.
- San Jose replaced by the City's 15 Planning Areas, named `<Area> (San Jose)`: https://geo.sanjoseca.gov/server/rest/services/OPN/OPN_OpenDataService/MapServer/544 (field PLANNINGAREA; Almaden, Alum Rock, Alviso, Berryessa, Calero, Cambrian/Pioneer, Central, Coyote, Edenvale, Evergreen, North, San Felipe, South, West Valley, Willow Glen).
- Oakland replaced by the City's 9 Plan Areas, named `<Area> (Oakland)`: https://services.arcgis.com/9tC74aDHuml0x5Yz/arcgis/rest/services/Plan_Areas/FeatureServer/0 (field OAKLAND_PE; owner account on ArcGIS Online "davidlok", hosted in the City of Oakland org; item not verified as the official publication). Areas: Central East Oakland, Coliseum/Airport, Downtown, East Oakland Hills, Eastlake/Fruitvale, Glenview/Redwood Heights, North Oakland Hills, North Oakland/Adams Point, West Oakland.
- Simplified ~12 m (0.00011 deg), slivers < ~2,000 m2 dropped. Features are ordered SF first, then by ascending area, so a first-match point lookup prefers small enclaves.
- Caveats: San Jose and Oakland sub-areas are NOT water-clipped (Alviso, West Oakland and Coliseum/Airport include bay shallows/marsh/port). San Jose planning areas overlap the CDP enclaves inside the city (Alum Rock, Cambrian Park, Fruitdale, Burbank, etc.), and are not clipped; the ascending-area order makes the enclave win. Neighbouring polygons were simplified ring by ring, so shared edges can gap/overlap by a few metres. Unincorporated land that is not a CDP (rural Sonoma, Napa, Solano, the hills) has no neighborhood polygon. Santa Clara places also include any place whose point falls in the county only, so border places are assigned by one interior point.

## FEMA flood zones: `public/data/bay/fema-<region>.geojson`
- `fema-sf.geojson` = exact copy of `public/data/fema-flood.geojson`.
- Source: FEMA's own National Flood Hazard Layer service, layer 28: https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28 . US government data. It answers GET requests but not POST.
- Query: `FLD_ZONE IN ('A','AE','AO','AH','V','VE')`, region envelope, `outSR=4326`, `maxAllowableOffset=0.0001` (~10 m), 100 ids per request, one request at a time. Source features: peninsula 1,105, south-bay 1,874, east-bay 3,163, north-bay 5,609 (deduplicated by FLD_AR_ID).
- Check (2026-12-30): 24 random points per place, compared with FEMA's answer for the same point. Matches: East Palo Alto 22, Alameda 24, Pittsburg 23, Benicia 23, San Mateo 24. An earlier build from a third-party copy missed real zones (East Palo Alto 15 of 24).
- Region filter: a polygon piece is kept only if a vertex (or its bbox centre) lies inside the Census land polygon (cb 2023 500k counties) of that region's counties. This drops neighbouring regions' pieces and open-water-only pieces; coarse at the shore, so a few bay-edge slivers may remain or be lost.
- Output properties `{fld_zone, risk:"high", static_bfe}` (string, -9999.0 = none, datums not normalised). Simplified 10 m / min 2e-8 deg2 for peninsula, south-bay, east-bay; north-bay needed 30 m and dropping pieces < ~1,500 m2 to stay under 1.5 MB. Counts: peninsula 563 (362 KB), south-bay 1,236 (785 KB), east-bay 1,892 (1,165 KB), north-bay 1,952 (1,217 KB). No 0.2% zone-X shapes, so femaModPct is 0.

## Stats and centroids: `public/data/bay/neighborhood-stats.json`, `data/bay/centroids.json`
- Same schema as the SF stats plus `region`. SF rows copied unchanged; SF centroids copied unchanged from `src/lib/reports/centroids.json`.
- Others: grid sampling, 40 m spacing, coarser for large places (max ~40,000 samples). `sfpucPct` 0, `femaModPct` 0, `femaHighPct` = share inside any SFHA polygon. Centroid = area-weighted centroid of the largest polygon, or the nearest interior grid point when that falls outside (always inside the polygon; verified).
- `coastal` rule: the place touches open Bay/ocean water (a boundary vertex has points 400 m and 1,200 m outward that are both not Census land; rivers and creeks do not count) AND (V/VE covers > 0.3% of samples OR tidal AE covers > 0.3%). Tidal AE = zone AE with static_bfe 8.5-15 ft. 59 non-SF places are coastal. Heuristic: delta/Suisun shores and places with only a thin V strip may be misjudged; Sea Ranch, Daly City and Pacifica are coastal on V/VE alone.

## Not verified
- Whether the Oakland Plan_Areas item is the City's current official layer, Census cb boundaries vs. current city limits (2023 vintage).

## Rebuild
```
R=<rawDir>  # needs cb/county, cb/place (unzipped Census shapefiles), tw-county.geojson, sj-planning.geojson, oak-plan.geojson
node --experimental-strip-types --no-warnings scripts/bay/fetch-fema.ts $R <peninsula|south-bay|east-bay|north-bay>
node --experimental-strip-types --no-warnings scripts/bay/build-geo.ts $R
node --experimental-strip-types --no-warnings scripts/bay/build-fema.ts $R
node --experimental-strip-types --no-warnings scripts/bay/stats.ts $R   # ~2 min
node --experimental-strip-types --no-warnings scripts/bay/verify.ts
```

## Edits after the build
- Renamed by hand: "Mountain View (Santa Clara)" -> "Mountain View"; the small Contra Costa CDP of the same name -> "Mountain View CDP (Martinez)" (2026-12-30).

## crossings.json

Where numbered highways meet other roads, computed from OpenStreetMap (© OpenStreetMap contributors, ODbL), downloaded 2026-12-30 through Overpass: `highway` = motorway to tertiary with a `ref` or `name`, in the nine-county box. Rebuild with `scripts/bay/crossings.ts`.
