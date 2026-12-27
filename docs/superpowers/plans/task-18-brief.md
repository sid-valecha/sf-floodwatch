# Task 18: Multi-city app, with Los Angeles at `/la`
One codebase, one config per city. Heavy rain is forecast for LA from Wed Dec 30, worst Thu-Fri. You own all of `src/`, `next.config.ts` and new tests. SF must behave exactly as it does today.

## Routes
- `/` and `/sf`: the SF map (`/` stays SF; do not redirect or rename). `/la`: the LA map. Unknown city: 404.
- Titles: "SF Flood Watch", "LA Flood Watch", with matching metadata descriptions.
- Small SF / LA switcher in the header, usable at 390 px (tap targets at least 36 px). Do not crowd the header.
- `/api/{reports,conditions,tides,transit}` take `?city=`, default `sf`; unknown city: 400. All in-memory caches, in-flight promises and kick timers are keyed by city (today they are single module-level variables: this is the main bug risk).

## City config (`src/lib/cities/`)
- `CityConfig` type plus `sf.ts` and `la.ts`. SF values move out of `FloodMap`, `MapApp`, `ConditionsBanner`, `HelpSheet`, `resources.ts`, `hotspots.ts`, `conditions/{fetch,tides,chp}.ts`, `reports/{place,cities}.ts`. LA values come from `data/la/*.json`; do not retype or invent any.
- Keep server-only data (centroids, query) out of the client bundle where practical.
- Per-city localStorage only where the value is city-specific.

## LA specifics
- **NWS alerts:** LA is too large for one point. `nwsPoints`: downtown 34.0522,-118.2437; Santa Monica 34.0195,-118.4912; Long Beach 33.7701,-118.1937; Van Nuys 34.1866,-118.4487. Merge and de-duplicate by alert id; show the affected area for each alert. Storm level in `spend/refresh.ts` uses the same merged set. If any point fails and no active event was found, treat the level as watch. SF keeps its single point.
- **Risk score:** LA has no SFPUC layer. Hide that toggle, legend row and factor, and never present its absence as low modeled risk. Coastal flood alerts and tides count only for `coastal` neighborhoods in LA. SF scoring is unchanged (existing tests must pass untouched).
- **Tides:** station 9410660, minor level from NOAA with 7.00 ft fallback. The NWS number parser must look for the city's own gauge name; if LA's alert text has no parseable gauge numbers, use the existing "alert without numbers" path.
- **CHP:** dispatch code LACC, polygon-matched against LA neighborhoods. Add LA's file to `outputFileTracingIncludes`.
- **Transit:** no BART in LA. Hide the Transit row and chip. Do not promise a source.
- **Storm drains:** no LA file; hide the toggle.
- **Sandbags:** no LA pins. The Help sheet shows the official LAFD and County pages from `resources.json`.
- **Help sheet:** LA's 311, NotifyLA, County dispatch and burn-area links. No SF links, SF phone numbers or AlertSF anywhere on `/la`.
- **Hotspots:** the sheet/popup shows each one's source link. Label the group "Known flood spots", since one is inland.
- **Geocoding:** `Los Angeles, CA` and LA's viewbox; cache keys include the city. SF's existing cache keys keep working.
- **Reports:** add `la` to `src/lib/reports/cities.ts`. `PAID_CITIES` keeps its default of `sf`, so LA makes no paid calls. With no live data LA returns an empty list, `mode: "snapshot"`, and a note that X reports are not on for LA yet. Never serve SF's snapshot, news or curated pins on `/la`. The empty state must say that no reports does not mean no flooding.

## Tests and checks
- Per-city cache isolation (SF then LA then SF returns the right data), unknown city, LA geocode query, multi-point alert merge and partial failure, LA risk without SFPUC, coastal-only tide points, no SF strings in the LA config, LA not paid by default.
- Run production build locally WITHOUT `ENABLE_PAID_REPORTS`. Load `/`, `/sf`, `/la` at 390x844 and say what you saw: map framing, header, Layers, Help, Tide sheet, one risk card per city. Fix LA's center/zoom if the framing is off.
