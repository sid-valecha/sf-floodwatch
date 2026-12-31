# Bay Area Flood Watch

**Live map of where the Bay Area is flooding, or at risk, during the winter 2026 storms.** Built for phones.

**Open it: https://sf-floodwatch.vercel.app** (it began as a San Francisco map, hence the repo name)

<p>
  <img src="docs/screenshots/bay.png" width="300" alt="Phone screenshot: the Bay Area map with colored pins, an official flood alert bar and region tabs">
  <img src="docs/screenshots/sf.png" width="300" alt="Phone screenshot: San Francisco with flood zones and 311 flooding calls">
</p>

| | Link |
|---|---|
| All Bay | **https://sf-floodwatch.vercel.app** |
| San Francisco | https://sf-floodwatch.vercel.app/sf |
| Peninsula (San Mateo County) | https://sf-floodwatch.vercel.app/peninsula |
| South Bay (Santa Clara County) | https://sf-floodwatch.vercel.app/south-bay |
| East Bay (Alameda, Contra Costa) | https://sf-floodwatch.vercel.app/east-bay |
| North Bay (Marin, Sonoma, Napa, Solano) | https://sf-floodwatch.vercel.app/north-bay |

It is one map. The tabs at the bottom frame a region, list what is happening there, and show how many live updates each region has.

It combines what people are reporting on X, official NWS/NOAA data, and modeled flood-risk zones on one map, keeping the three visually separate.

## How to read the map

| Color | Kind | What it is |
|---|---|---|
| 🔴 Pink pins | **Observed** | Flood photos posted on X in the last 12 hours. Grok reads each post *and its photo* (street signs, storefronts, landmarks) to place it. Tap a pin to see the photo, the summary, how it was located, the confidence, and a link to the post. |
| 🟣 Purple pins | **Observed (news)** | Incidents from news reports, with article links. |
| 🌸 Light pink pins | **Observed (311)** | Street flooding that residents reported to SF 311 and the city has not closed yet. Not verified. Shown by block or corner, from the city's public Open311 feed. San Francisco only for now. |
| 🟡 Amber | **Official** | NWS alerts (banner and dashed polygons), the hourly rain chance, the tide at the San Francisco gauge (NOAA 9414290), live rain radar, road flooding from CHP and Caltrans (amber rings), and river gauges near or above flood stage (solid dots, NOAA National Water Prediction Service). |
| 🔵 Blue fills | **Modeled** | FEMA flood zones and known flood spots everywhere; in San Francisco also the SFPUC 100-year storm flood-risk zone and storm drains (zoom in). |

- **Pins fade with age:** full color under 2h old, faded at 2–6h, hidden after 12h (24h for news). The map starts with the last 6 hours; tap **Last 6 hours** to change it or **Show older** for the rest. Evacuation orders and confirmed closed roads always stay visible.
- **Near me:** tap it, or search a city, for one card with the area's risk, closed roads and nearby reports. Your location is not saved or sent to us.
- **Tide outlook:** Layers → **Tide outlook** (or tap the high tide line in the banner) charts the next 10 days of NOAA high tides against the NWS minor coastal flood level. When NWS has a coastal flood alert out, its forecast **including storm surge** is shown as a separate mark.
- **Transit:** Layers → **Transit** (or the "BART: possible weather impact" chip in the banner) lists official BART service advisories and elevator status, weather-related ones first. Muni, Caltrain and ferry alerts are coming soon.
- **Sandbag sites, report-to-311 and alerts:** tap **?** for the Help sheet, or an amber sandbag pin for its hours.
- **Tap any city or neighborhood** (or 🔍 search) for a **Low / Moderate / High risk** card that shows every factor behind the score: flood-zone coverage, forecast rain, tide (coastal areas only), and recent reports.

> Informational, not an official safety tool. Follow NWS, county alerts and 511. No reports ≠ no flooding.

## Run locally

Needs Node 24. **No API keys needed.**

```bash
npm install
npm run dev     # http://localhost:3000
```

Without keys, live X reports are off and everything else works. To turn them on, copy `.env.example` to `.env.local` and fill it in. X and Grok calls cost money, so they also need `ENABLE_PAID_REPORTS=true`.

## How it works

- **Reports:** X search finds posts, and Grok reads the text and photo for the place, severity and confidence. A cross street or highway crossing gets an exact pin; anything vaguer gets an approximate one. Each post is analyzed once.
- **Spending guard:** X is checked every 10 minutes during flood warnings and advisories, every 30 during watches, and otherwise not at all, with daily caps (`src/lib/spend/policy.ts`).
- **News and evacuation orders:** checked by hand and kept in `data/bay/incidents.json`.
- **Conditions:** api.weather.gov alerts and hourly forecast, NOAA CO-OPS tides, RainViewer radar, CHP public incident feed (roadway flooding, matched to neighborhoods server-side).
- **Risk score:** simple and explainable, with points for SFPUC/FEMA zone coverage, forecast rain, the tide (coastal only), active NWS flood alerts, river gauges in or near the place, and recency-weighted reports. A fresh high-severity report, or a nearby river at flood stage, raises an area to at least Moderate.
- **Regions:** `src/lib/cities/regions.ts` lists the tabs; `src/lib/cities/bay.ts` holds each region's local help. Data sources are in `data/bay/SOURCES.md`. A Los Angeles version is built but switched off (`src/lib/cities/la.ts`).
- **Shared store:** in production, X reports and the daily X/Grok spending counts live in Upstash Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). Without it each server keeps its own, on a third of the limits.
- **Outages:** high tide predictions are stored in `data/bay/tide-highs.json` (through June 2027; rebuild with `scripts/bay/tide-table.sh`). Alerts and live data older than 15 minutes on the page count as unavailable.
- **Live city and road data:** `/api/live` serves CHP road flooding, Caltrans flood closures and river gauges for the nine counties, and SF 311 flooding calls. The 311 reader (`src/lib/conditions/open311.ts`) uses the Open311 standard but has only been fitted to San Francisco's feed.
- **Stack:** Next.js (App Router) + TypeScript + Tailwind + MapLibre GL, deployed on Vercel.

## Data and licenses

The **code** is [MIT](LICENSE). The **data files are not covered by it** and keep their sources' terms:

| Data | Source | Terms |
|---|---|---|
| Flood zones | FEMA National Flood Hazard Layer | US government data |
| SF storm flood zone, neighborhoods, storm drains | [DataSF](https://data.sf.gov) | Public domain (PDDL) |
| Highway crossings (`data/bay/crossings.json`), geocoded places | © OpenStreetMap contributors | [ODbL](https://opendatacommons.org/licenses/odbl/) |
| City and county outlines | US Census; San José and Oakland open data | See the sources file |

Live data comes from NWS, NOAA, CHP, Caltrans, BART, SF 311 and RainViewer. The base map is by CARTO and OpenStreetMap. Details, processing steps and what we have not verified: [data/bay/SOURCES.md](data/bay/SOURCES.md) and [data/la/SOURCES.md](data/la/SOURCES.md).

## Changelog

See **[CHANGELOG.md](CHANGELOG.md)**. Every shipped improvement is logged there with a date and time.

## Contributing

Issues and pull requests are welcome: see **[CONTRIBUTING.md](CONTRIBUTING.md)**. Please report security problems [privately](SECURITY.md).
