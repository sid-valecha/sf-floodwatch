# Task 16: SF storm readiness (storm forecast Tue Dec 29 to Fri Jan 1)
Owns: `src/lib/conditions/{fetch,tides,types}.ts` and their tests, `src/app/api/tides/route.ts`, `src/lib/resources.ts`, `src/components/{HelpSheet,ConditionsBanner}.tsx`.

1. **Tide outlook is misleading.** `/api/tides` shows Wed Dec 30 as 5.71 ft "normal" because NOAA predictions are astronomical only. The active NWS Coastal Flood Watch forecasts 8.0 ft MLLW (threshold 7.04). NWS alert descriptions contain, e.g.:
   `At the San Francisco tidal gauge, high tide is expected to be 1.2 ft above normal (7.0 ft MLLW) at 1:20 PM Sunday, ... 2.2 ft above normal (8.0 ft MLLW) at 4:49 AM Wednesday, 2.2 ft above normal (8.0 ft MLLW) at 5:35 AM Thursday`
   Text wraps across lines. Add a pure, tested parser `parseNwsTideForecast(description, sentIso)` returning `{ date, time, ft }[]`, resolving weekday names to dates on/after the alert's `sent` date in Pacific time. Drop anything unparseable; never guess.
   - Fetch active alerts for the city point in the tides route; use Coastal Flood Warning/Watch/Advisory/Statement. If alerts disagree on a value, the newest `sent` wins.
   - Add an optional `nwsFt` to `TideHigh`/`TideDay`; `level` uses the higher of prediction and NWS forecast. Shorten the cache to 30 min.
   - UI: show the NWS forecast as its own mark, labelled "NWS forecast incl. surge", next to "Tide prediction only". The headline states the highest upcoming one with its source.
   - A Coastal Flood alert is active but no numbers parse: the sheet says NWS has a coastal flood alert and that the bars exclude surge. No day the alert covers may read as plain "normal".
   - Alerts lookup fails: say surge information is unavailable.
2. **Stale king tide banner.** `KING_TIDES_NOTE` hard-codes Nov 23-27. Remove the hard-coded window; the banner line comes from the tide outlook (next day near/above the threshold, with date and height) and is hidden if there is none. Tide outlook stays reachable from Layers.
3. **Sandbags.** All one-day events are past. Check https://www.sf.gov/urban-flooding for current sites and dates and update `SANDBAG_SITES`; hide ended events. If the page can't be read, change no dates and report it. Never invent a site.
4. **Alerts banner order:** Warning > Watch > Advisory > Statement, flood events before wind/surf within a tier.

Tests: parser (wrapped text, weekday crossing into the new year, same weekday as sent, junk), level with surge, alert without numbers, alert ordering.
