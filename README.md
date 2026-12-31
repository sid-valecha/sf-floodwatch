# Bay Area Flood Watch

**Live map of where the Bay Area is flooding, or at risk, during the winter 2026 storms.** Built for phones.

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
| 🔴 Pink pins | **Observed** | Flood photos posted on X in the last ~6h. Grok reads each post *and its photo* (street signs, storefronts, landmarks) to place it. Tap a pin to see the photo, the summary, how it was located, the confidence, and a link to the post. |
| 🟣 Purple pins | **Observed (news)** | Incidents from news reports, with article links. |
| 🌸 Light pink pins | **Observed (311)** | Street flooding that residents reported to SF 311 and the city has not closed yet. Not verified. Shown by block or corner, from the city's public Open311 feed. San Francisco only for now. |
| 🟡 Amber | **Official** | NWS alerts (banner and dashed polygons), the hourly rain chance, the tide at the San Francisco gauge (NOAA 9414290), live rain radar, CHP roadway flooding (amber rings), and river gauges near or above flood stage (solid dots, NOAA National Water Prediction Service). |
| 🔵 Blue fills | **Modeled** | FEMA flood zones and known flood spots everywhere; in San Francisco also the SFPUC 100-year storm flood-risk zone and storm drains (zoom in). |

- **Pins fade with age:** full color under 2h old, faded at 2–6h, hidden after 12h (24h for news). Use **Last 30m · 1h · 3h · 6h · All** to show only fresh reports.
- **Tide outlook:** Layers → **Tide outlook** (or tap the high tide line in the banner) charts the next 10 days of NOAA high tides against the NWS minor coastal flood level. When NWS has a coastal flood alert out, its forecast **including storm surge** is shown as a separate mark.
- **Transit:** Layers → **Transit** (or the "BART: possible weather impact" chip in the banner) lists official BART service advisories and elevator status, weather-related ones first. Muni, Caltrain and ferry alerts are coming soon.
- **Sandbag sites, report-to-311 and alerts:** tap **?** for the Help sheet, or an amber sandbag pin for its hours.
- **Tap any city or neighborhood** (or 🔍 search) for a **Low / Moderate / High risk** card that shows every factor behind the score: flood-zone coverage, forecast rain, tide (coastal areas only), and recent reports.

> Informational, not an official safety tool. Follow NWS, county alerts and 511. No reports ≠ no flooding.

## How it works

- **Reports:** X API v2 recent search → **Grok vision** (xAI Responses API) extracts the neighborhood, cross street, severity and confidence from the text + photo → Nominatim geocodes the cross street, or the pin goes near the neighborhood center (marked approximate). Each post is analyzed once. Checks run every 10 min during flood warnings and advisories, every 30 min during watches or coastal flood advisories, and not at all otherwise, with daily caps per city and overall (`src/lib/spend/policy.ts`). Hand-checked news incidents are in `data/bay/incidents.json`. Without API keys the app still shows news, official and modeled data.
- **Conditions:** api.weather.gov alerts and hourly forecast, NOAA CO-OPS tides, RainViewer radar, CHP public incident feed (roadway flooding, matched to neighborhoods server-side).
- **Risk score:** simple and explainable, with points for SFPUC/FEMA zone coverage, forecast rain, the tide (coastal only), active NWS flood alerts, river gauges in or near the place, and recency-weighted reports. A fresh high-severity report, or a nearby river at flood stage, raises an area to at least Moderate.
- **Regions:** `src/lib/cities/regions.ts` lists the tabs; `src/lib/cities/bay.ts` holds each region's local help. Data sources are in `data/bay/SOURCES.md`. A Los Angeles version is built but switched off (`src/lib/cities/la.ts`).
- **Shared store:** in production, X reports and the daily X/Grok spending counts live in Upstash Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). Without it each server keeps its own, on a third of the limits.
- **Outages:** high tide predictions are stored in `data/bay/tide-highs.json` (through June 2027; rebuild with `scripts/bay/tide-table.sh`). Alerts and live data older than 15 minutes on the page count as unavailable.
- **Live city and road data:** `/api/live` serves CHP road flooding and river gauges for the nine counties, and SF 311 flooding calls. 311 uses the Open311 standard (`src/lib/conditions/open311.ts`), so another city with an Open311 feed needs only a config block in `src/lib/cities/server.ts`.
- **Stack:** Next.js (App Router) + TypeScript + Tailwind + MapLibre GL, deployed on Vercel. No database (yet).

Data: DataSF (SFPUC 100-yr storm flood risk zone, FEMA flood hazards, Analysis Neighborhoods, catch basins), NWS, NOAA, RainViewer, OpenStreetMap/CARTO.

## Changelog

See **[CHANGELOG.md](CHANGELOG.md)**. Every shipped improvement is logged there with a date and time.

## Contributing

Issues and pull requests are welcome: see **[CONTRIBUTING.md](CONTRIBUTING.md)**. You don't need any API keys to run it. Please report security problems [privately](SECURITY.md).

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: X_BEARER_TOKEN, XAI_API_KEY (without them, live X reports are off)
npm run dev
```
