# Los Angeles data pack: sources and processing

All downloads were made on 2026-12-27 with User-Agent `flood-map/1.0`. Raw files were saved to a temporary directory outside the repo and only parsed as data. Rebuild with the scripts in `scripts/la/` (see "Rebuild").

## Neighborhoods: `public/data/la/neighborhoods.geojson`
- Source: LA County Enterprise GIS (eGIS), "Community Boundaries (CSA)" layer 23 of `LACounty_Dynamic/Political_Boundaries`. This is the Countywide Statistical Areas layer. It is NOT the LA Times Mapping L.A. file (no downloadable official copy of that was found); names for the City of LA come from the City's bureau-based communities, and Long Beach names from the City of Long Beach (layer `SOURCE` field).
- Download URL: `https://arcgis.gis.lacounty.gov/arcgis/rest/services/LACounty_Dynamic/Political_Boundaries/FeatureServer/23/query?where=1=1&outFields=*&outSR=4326&returnGeometry=true&geometryPrecision=5&resultRecordCount=500&f=geojson` (374 features).
- Item description (opened via the eGIS hub search API): names were set in 2014-2015 by the County GIO with Board field deputies; areas "are focused on broad statistics and reporting, not mapping of communities". Hub item modified 2026-10-22.
- Licence: the item text says all users of data from LA County REST URLs "agree to the Terms of Use" at https://egis-lacounty.hub.arcgis.com/pages/terms-of-use, and that the data is informational and not suitable for legal, engineering or surveying use. The terms page is script-rendered and I could not read its text, and the item `licenseInfo` field is blank. Treat licence as UNVERIFIED until someone reads that page. Attribution used: "Los Angeles County Enterprise GIS (eGIS)".
- Processing (`scripts/la/build-geo.ts`): keep `Feat_Type = Land`; keep `Los Angeles - *` (minus Angeles National Forest), `Long Beach - *`, and Santa Monica, Malibu, Pasadena, Altadena, Marina del Rey, Culver City, El Segundo, Manhattan Beach, Hermosa Beach, Redondo Beach, Beverly Hills, West Hollywood, Burbank, Glendale. Water, pier and breakwater parts are dropped. Property `nhood` = label with the `Los Angeles - ` prefix removed; Long Beach names become `<name> (Long Beach)`. Several features with one name are merged into one MultiPolygon. Rings are Douglas-Peucker simplified (about 9 m), rounded to 5 decimals, slivers under about 2,000 m2 dropped, and any simplification that made a ring cross itself was retried with a smaller tolerance. Result: 162 features, ~249 KB.
- Rings are simplified one at a time, so shared borders between neighbours can open small gaps or overlaps of a few metres.

## FEMA flood zones: `public/data/la/fema-flood.geojson`
- Source: FEMA National Flood Hazard Layer, ArcGIS MapServer layer 28 "Flood Hazard Zones": `https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28`.
- Query: `where=FLD_ZONE IN ('A','AE','AO','AH','V','VE')`, envelope -118.95,33.70,-118.05,34.35 (EPSG:4326), `outSR=4326`, `geometryPrecision=5`, `maxAllowableOffset=0.00005` (server-side generalisation, about 5 m), paged 100 at a time; 1,256 features returned.
- Licence: FEMA NFHL is a public federal dataset. I did not open FEMA's terms page, so the exact licence wording is UNVERIFIED. The NFHL effective date differs by county/panel (`DFIRM_ID`) and was not checked.
- Processing: keep features with any vertex inside a neighborhood polygon (or a bbox centre inside one); drop duplicate `FLD_AR_ID`; simplify (about 5 m), drop pieces under about 70 m2; properties set to the SF names `fld_zone`, `risk` (always `high`, since only special flood hazard areas are included) and `static_bfe` (string, `-9999.0` = none). `static_bfe` datums vary by study and are not normalised. One feature whose ring already crossed itself in the source could not be repaired and was dropped; unrepairable holes are dropped too. Result: 478 features (AE 192, A 121, VE 97, AO 40, AH 28), ~416 KB.
- Unlike SF's file, there are no zone X (0.2% annual chance) shapes, so `femaModPct` is always 0.

## Stats and centroids
- `public/data/la/neighborhood-stats.json` (`scripts/la/neighborhood-stats.ts`): same schema as SF. 40 m grid sampling. `sfpucPct` is always 0 because LA has no SFPUC-style modeled layer, so do not read it as "no modeled risk". `coastal` = V/VE zone covers more than 0.5% of the neighborhood, or a hotspot flagged `coastal: true` lies in it (SF's rule used any high FEMA zone, which would flag most of inland LA because of the LA River and washes).
- `data/la/centroids.json` (`scripts/la/centroids.ts`): area-weighted centroid of the largest polygon, as SF.

## Hotspots: `data/la/hotspots.json`
Each entry carries the page it came from (opened on 2026-12-27), its date, and a `pinNote`. Pins are approximate: coordinates come from OpenStreetMap Nominatim (https://nominatim.openstreetmap.org, data (c) OpenStreetMap contributors, ODbL; I did not open the licence page), except Playa del Rey, placed at the centroid of this pack's polygon.
- Naples and Peninsula/Marine Stadium lot: https://laist.com/news/climate-environment/long-beachs-coastal-neighborhoods-christmas-tides (Dec 22, 2026).
- Mother's Beach: https://cso.lacounty.gov/high-tides-hit-home (Dec 2025).
- Playa del Rey: https://www.cbsnews.com/losangeles/news/blocked-storm-drain-flooding-playa-del-rey (Jan 8, 2018, so old).
- Venice Canals: https://yovenice.com/?p=34012 (Apr 16, 2018; local news citing a Coastal Commission study, which I did not open).
- Wilmington, Hollywood Way near Burbank Airport: https://www.nbcnews.com/weather/storms/live-blog/live-updates-los-angeles-storm-flooding-weather-california-rcna612109 (Dec 1-2, 2026).
- `coastal` is false only for the Burbank airport entry.

## Resources: `data/la/resources.json`
- City of LA Emergency Management "Rainstorm Readiness & Safety" https://emergency.lacity.gov/rain (page text dated Dec 26, 2026): 311 / 213-473-3231 / MyLA311, 911, flood zone viewer, NWS link, El Nino hotline. Opened with curl.
- NotifyLA https://emergency.lacity.gov/notifyla: opened; sign-up link taken from its "Sign Up Today" button.
- Sandbags https://lafd.org/news/lafd-provides-sandbags-homeowners (page dated Nov 29, 2026): opened; no stock or hours recorded. County page https://pw.lacounty.gov/dsg/sandbags/ loads, but only its title ("Fire Stations with Sandbags") was readable.
- LA County Public Works burn-area release (Mar 11, 2025): opened. https://ready.lacounty.gov and https://pw.lacounty.gov/roadclosures/ returned HTTP 200 but were not read in detail.

## Tide, weather, CHP: `data/la/city.json`
- NWS: `https://api.weather.gov/points/34.0522,-118.2437` returns office LOX, grid 155,45.
- NOAA CO-OPS station 9410660 (Los Angeles): `floodlevels.json` nws_minor 10.83 ft (station datum), `datums.json` MLLW 3.83 ft, so minor flood is 7.00 ft MLLW (same method as SF). Predictions request for 2026-12-28 to 12-29 returned highs and lows.
- CHP: https://media.chp.ca.gov/sa_xml/sa.xml lists dispatch `LACC` (Los Angeles), fetched 2026-12-27.
- Map bounds, zoom and geocoder viewbox are my own choices, not from a source.

## Not verified / left out
- Pacific Coast Highway in Malibu (closed "because of flooding" on Dec 1, 2026 per NBC): no street-level location, so no pin.
- Alamitos Bay Marina / Marina Drive (2019 city presentation, projection under 11 in. of sea-level rise per The Log): no reliable coordinates found.
- Burn-scar debris-flow hotspots (Pacific Palisades, Altadena): no source I opened named a specific street or neighborhood as at risk (CalMatters Nov 30, 2026 names only fire footprints).
- Landmarks used as test points in `scripts/la/verify.ts` are from my own knowledge, not a source.
- LA County CSA licence text, FEMA terms, OSM licence wording, X API query length limit.

## Rebuild
```
node --experimental-strip-types --no-warnings scripts/la/build-geo.ts <rawDir>   # needs csa.geojson and fema/p*.json downloaded as above
node --experimental-strip-types --no-warnings scripts/la/centroids.ts
node --experimental-strip-types --no-warnings scripts/la/neighborhood-stats.ts
node --experimental-strip-types --no-warnings scripts/la/verify.ts
```
