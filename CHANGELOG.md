# Changelog

Newest first. Times are PT. Each entry is something that shipped to https://sf-floodwatch.vercel.app.
The **Tweet angle** line is a one-liner for posting about the update.

## 2026-12-30

### 3:59pm: San Francisco 311 flooding calls
- **Street flooding that people report to SF 311 is now on the map**, usually within minutes. The SF tab went from 1 update to 17.
- Each pin says "311 call, not verified" and links to the city's public record. It disappears when the city closes the case, or after 12 hours.
- Pins show the block or corner, never a house number. Calls about private property aren't shown, and neither are the caller's words or photo.
- 311 calls add at most 1 point to a neighborhood's risk score, however many there are.
- **Tweet angle:** "SF got 187 street and property flooding calls to 311 on Monday and Tuesday. Open street flooding calls now show up live on the map:"

### 3:40pm: Betty Ann Gardens order lifted, fewer wrong pins
- **San José says Betty Ann Gardens residents may return home.** The old evacuation pin is gone. The city says Upper Penitencia Creek still poses a flood risk, so be ready to leave again.
- A post that names only a freeway, with no crossing, now gets an approximate pin in that area instead of an exact-looking one.
- Statewide news stories are no longer pinned to the city behind the reporter, and posts about lifted evacuations no longer count as flooding.
- **Tweet angle:** "San José says Betty Ann Gardens residents may return home, but Upper Penitencia Creek still poses a flood risk. Live map:"

### 1:22pm: Missing flood zones near Gilroy and other edges
- **FEMA flood zones now draw around Morgan Hill and Gilroy when you search for them from the All Bay map.** Before, they loaded only if you had also opened the South tab. The ratings were already counting them; only the map was missing them.
- The same fix covers other places outside a tab's frame, such as the San Mateo coast, northern Sonoma County and eastern Solano County.
- **Tweet angle:** "Search Gilroy or Morgan Hill on Bay Area Flood Watch and the FEMA flood zones now show on the map."

### 12:43pm: Evacuation orders at the top
- **Confirmed evacuation orders now show as a red bar at the top of the map.** The first is for two campgrounds near Morgan Hill, issued at 11:48am. Each one is checked by hand against a source, and links to it. A bar disappears after 12 hours, and orders can be lifted sooner, so check your county's emergency page.
- **Tweet angle:** "Evacuation order issued at 11:48am for Thousand Trails RV Park and Uvas Pines campground near Morgan Hill. Check Santa Clara County for the latest status. Map:"

### 12:35pm: Far more live X reports
- **The map now reads local agencies on X**: 511 SF Bay, Caltrans, CHP offices, and city and fire accounts. They post flooded roads with the exact spot, often without a photo, so the old photo-only search missed them. X pins went from 4 to 15 right away.
- **Freeway closures land on the real crossing.** "SR-87 at US-101" is now pinned there, using a table of highway crossings from OpenStreetMap. If a post names a highway that doesn't run near the place, it isn't pinned.
- **Posts that look back at earlier flooding say so**, and count for less in the risk rating.
- After a quiet spell the map catches up on what it missed, instead of reading only the newest 25 posts. X posts stay on the map for 12 hours.
- Repeat posts about one closure become one pin. The updates list shows when X was last checked.
- The daily limits haven't changed.
- **Tweet angle:** "Bay Area Flood Watch now pulls flooded-road posts from CHP, Caltrans and 511 on X and pins them at the exact freeway crossing."

### 12:20pm: Ready for more traffic
- All servers now share one store (Upstash Redis, free plan). Everyone sees the same X reports, and pins survive a new release.
- The daily limits on X and Grok use are now one shared count. Before, each server kept its own.
- **Tweet angle:** "Bay Area Flood Watch is ready for more people. If your street is flooding, check the map and send it to your neighbors."

### 12:04pm: Easier to use from a shared link
- **Search tells you when there's no match**, instead of doing nothing. Searching for a place in another region now switches the tab, list and link too.
- **Older updates are marked.** In the updates list, anything over 6 hours old sits under "Earlier: over 6 hours ago, may have changed".
- The time filter resets on each visit. Before, picking 30m once made later visits look falsely quiet.
- If road or river data is missing, the updates button says "some missing". A place's card says when reports can't be loaded, instead of "No recent reports".
- Bigger map and time buttons, plainer names for missing sources, and labels showing which layers only cover San Francisco.
- **Tweet angle:** "Search your city on Bay Area Flood Watch to see its risk rating and why: rain, tides, creeks, flood zones and recent reports."

### 11:59am: Better ratings when official sources go down
- **Rivers and creeks now count in the risk rating.** A gauge at flood stage in or near a place raises it to at least Moderate. Gilroy now rates High, partly because Uvas Creek is at minor flood stage there.
- **San Francisco now checks alerts for the whole city**, not one point downtown, so a warning covering only part of SF isn't missed.
- NOAA's tide service went down today. High tide predictions are now stored in the app, so an outage can't lower a rating or hide a tide warning.
- If alerts can't be loaded, the map says so. Before, the open panel could say "No active NWS alerts".
- Alerts, river and road data that hasn't updated for 15 minutes is no longer shown as current. The page refreshes when you come back to it.
- Coastal alerts and high tides now count for Marin City, Mill Valley, Benicia, Suisun City, Petaluma, Union City, San Carlos and Belmont.
- X report pins no longer disappear when a new server starts up.
- Five more verified incidents: US 101 in South San Jose, Treasure Island, SFO, Moss Beach and I-880 in Hayward.
- **Tweet angle:** "Bay Area Flood Watch now uses live creek and river gauges in its risk ratings. If a creek near you is at flood stage, your neighborhood's card says so."

### 11:47am: The whole Bay Area
- SF Flood Watch is now **Bay Area Flood Watch**. One map, with tabs at the bottom for **All Bay, SF, Peninsula, South Bay, East Bay and North Bay**. Each tab shows how many live updates that region has.
- Every region has its own link to share: /sf, /peninsula, /south-bay, /east-bay, /north-bay. Links show a preview card on X.
- **New: rivers and creeks near or above flood stage**, from official NOAA gauges, with the NWS forecast where there is one.
- **CHP road flooding** now covers all nine counties, not just SF.
- One "updates" list per region puts X posts, news, road flooding and rivers together. Tap one to jump to it on the map.
- News incidents from the Dec 29-30 storm are pinned, each with a link to its article.
- Risk cards for 284 cities and neighborhoods. A card shows no rating while official alerts or the forecast are missing, instead of a misleading "Low".
- X reports now look for the whole Bay. Before, posts from San Jose or San Mateo were thrown away because they weren't in SF.
- Fixed: NWS changed how it words its tide forecast, so the storm surge number had gone missing.
- The Los Angeles map is switched off for now.
- **Tweet angle:** "The whole Bay is flooding, so SF Flood Watch now covers all of it. Pick SF, Peninsula, South, East or North Bay and see flood reports, flooded roads, creeks near flood stage and official alerts on one map."

## 2026-12-27

### 3:41pm: Los Angeles is live
- **LA Flood Watch** is at https://sf-floodwatch.vercel.app/la. Switch between SF and LA from the top of the map. The SF link hasn't changed.
- What LA has: NWS alerts, rain radar, tides for the Port of LA gauge, FEMA flood zones, 7 known flood spots with sources, CHP road flooding, a risk card for 162 neighborhoods, and LA's own help info (311, NotifyLA, LAFD sandbags, burn-area links).
- Flash flood warnings often cover just part of LA, so they only raise the risk score for the neighborhoods they touch.
- Not on for LA yet: flood photos from X. The map says so, because no reports doesn't mean no flooding.
- **Tweet angle:** "NWS expects heavy rain in LA Wednesday to Friday, with the biggest flood concern Thursday into Friday. So SF Flood Watch now covers LA too: official alerts, radar, tides, flood zones and a risk card for 162 neighborhoods."

### 3:18pm: Tides now include storm surge
- The **Tide outlook** used to show normal astronomical tides only. When NWS has a coastal flood alert out, the sheet now also shows the NWS forecast, which includes storm surge, as its own clearly labeled mark.
- Right now that matters a lot: the tide tables say 5.7 ft for **Wed Dec 30, 4:49am**, while NWS forecasts **8.0 ft**, about 1 ft above the 7.04 ft minor flood level.
- The banner leads with the highest tide forecast to reach the flood level, and the old Nov 23–27 king tide text is gone.
- Alerts are sorted by urgency, flood alerts first. Sandbag sites are updated from sf.gov: past pop-up events are removed.
- Live X reports now follow the weather. They are checked more often during flood warnings and less during watches, each post is analyzed only once, and there are firm daily limits.
- **Tweet angle:** "Tide tables say 5.7 ft in SF Wednesday morning. NWS says 8.0 ft once you add storm surge, about a foot over the minor flood level. SF Flood Watch now shows both."

## 2026-11-19

### 11:44am: Transit status, starting with BART
- New **Transit** sheet under Layers. It shows live BART service advisories and elevator outages from BART's official feed. Weather-related ones are listed first, and they add a "BART: possible weather impact" chip to the alerts banner.
- Muni, Caltrain and ferry alerts (via 511.org) are coming next.
- **Tweet angle:** "Flooding isn't just streets. SF Flood Watch now shows live BART advisories next to the flood map, and weather-related delays get flagged. Muni, Caltrain and ferries next."

### 11:38am: King tide outlook
- New **Tide outlook** sheet (Layers → Tide outlook, or tap the king-tide line in the banner). It shows the next 10 days of NOAA high-tide predictions for SF against the **NWS minor coastal flood level, 7.04 ft**.
- **Wed Nov 25, 10:49am is predicted at 7.03 ft**, 0.01 ft under the flood line, before any rain or storm surge. Nov 23–27 are all within half a foot of it.
- These are astronomical predictions only. Wind, rain and surge can push water higher. Embarcadero, Mission Creek, Islais Creek, the Marina and Ocean Beach parking face the most risk.
- **Tweet angle:** "NOAA predicts a 7.03 ft high tide in SF on Wed Nov 25 at 10:49am. The NWS minor flood level is 7.04 ft. That's a 0.01 ft margin before any storm surge. SF Flood Watch now charts the whole king tide week."

### 12:38am: CHP roadway flooding on the map
- New **official** layer: CHP "Roadway Flooding" incidents in SF, from the Highway Patrol's public incident feed. They refresh every 2 minutes. Tap one to see the location, its age, the latest dispatch note and a link to the source.
- A CHP flooding incident from the last 2 hours raises that neighborhood's risk score: +1 per incident, up to +2. It is matched to the neighborhood by its exact coordinates.
- Toggle it under Layers as "Road flooding (CHP)". There are none in SF right now. They'll show up as soon as CHP logs one.
- **Tweet angle:** "SF Flood Watch now pulls CHP roadway-flooding incidents live from the Highway Patrol's public dispatch feed. Official reports next to the photos people post on X."

### 12:31am: "Show me just the last hour"
- A new **Last 30m · 1h · 3h · 6h · All** filter under the alerts banner trims the map pins and the report feed to what's fresh. Your choice is remembered on your phone.
- The filter only changes what you see. Risk scores still count every recent report, so narrowing the view never makes a neighborhood look lower risk.
- When a window is empty, the map says "No reports in the last 1h. That doesn't mean no flooding."
- **Tweet angle:** "Storm's moving fast? SF Flood Watch now has a 'last 30 min' filter, so you see only fresh flood photos. Risk scores still count everything, because no recent posts ≠ no flooding."

### 12:28am: Official flood alerts now count toward risk
- An active **NWS flood alert** now adds to every neighborhood's risk score: +2 for a Warning, +1 for an Advisory or Watch. The risk card names the alert, for example "NWS Coastal Flood Advisory in effect". One is in effect right now.
- When several posts about one flood merge into a single pin, that pin now keeps a photo, even if the best-placed post had none.
- Pins now fade and disappear by age on a timer, instead of only when reports refresh.
- Sandbag sheets now show "Event ended" instead of going blank, and the Help sheet links to SF's sandbag page.
- **Tweet angle:** "NWS just issued a Coastal Flood Advisory for SF. SF Flood Watch now folds official alerts into each neighborhood's risk score and tells you which one, next to the flood photos people are posting."

## 2026-11-18

### 6:04pm: From "where's the risk" to "what do I do"
- **Sandbag pickup sites** on the map (amber, official, from sf.gov/urban-flooding), with live status such as "Open now · until 2pm" or "Opens Mon 8am".
  - The Public Works yard (Kansas & Marin) is open Mon–Sat 8am–2pm.
  - Marina Green and Ocean Beach pop-up sites run Sat Nov 21.
- **"Report flooding here" button** on every risk card and report: one tap to call 311, plus the sf.gov form link. Emergency? Call 911.
- **"?" Help sheet:**
  - what the colors mean
  - how to get alerts (text your ZIP to 888-777 / AlertSF)
  - how to report flooding and clogged drains
  - sandbags
  - Adopt a Drain
  - SF's official flood maps
- **King tide notice:** NOAA expects king tides Nov 23–27, the next coastal flood window.
- **Tweet angle:** "SF Flood Watch now tells you what to *do*: the nearest open sandbag site, one-tap report to 311, and AlertSF signup. King tides are coming Nov 23–27."

### 5:54pm: One incident = one pin; Waymo + Moscone pins
- Grok now gives each post an incident key, so reposts and commentary about the same event collapse into one pin with "+N similar posts" links.
- New pins:
  - the Waymo stalled in flooded lanes on Oak St (Panhandle), from @julia_n_daniel's video
  - Supervisor Bilal Mahmood's statement that Waymo service was paused after cars stalled in flood zones
  - water pouring into Moscone Center during Microsoft Ignite, from @socialchanger's video
- **Tweet angle:** "Same flood, 3 reposts → 1 pin. Grok tags each post with the incident it's about, so the map shows events, not noise."

### 5:52pm: Honest under bad wifi, smarter risk
- If reports or risk data fail to load, the app now says "unavailable · retrying" and keeps retrying, instead of showing an empty map that reads as "no flooding".
- A fresh (<2h) high-severity flood photo now raises a neighborhood to at least **Moderate** risk, with the reason shown on the card.
- News pins say "Open article" and show the outlet. Broken images hide cleanly. The I-280/Geneva pin now uses the CHP report time (10:35am).
- **Tweet angle:** "If there's a fresh photo of a flooded street in your area, the map won't call it Low risk, whatever the models say."

### 5:20pm: Map renders on every phone (Safari included)
- Fixed a blank map on production. MapLibre's background worker wasn't being served, and its CSS collapsed the map container.
- **Tweet angle:** (internal fix; not tweet-worthy on its own)

### 5:15pm: Reports load instantly
- On a cold start, the last snapshot now shows immediately (0.1s instead of 8s), and live reports swap in about 20s later. The header badge shows how old the snapshot is.
- **Tweet angle:** "Opens instantly now, even on bad wifi."

### 5:05pm: Live X flood reports, located by Grok vision
- Searches X for flood posts with photos from the last 6h. Grok reads the post and the photo (street signs, storefronts, landmarks) to place each one. Every pin shows the photo, the summary, how it was located, the confidence, its age, and a link to the post.
- 5 news-reported incidents with article links: I-280 SB at Geneva, Embarcadero waves over the barriers, the Outer Sunset sewage geyser, Folsom St in the Mission, and the 101/Alemany off-ramp.
- **Tweet angle:** "Grok reads street signs in flood photos to figure out where they were taken."

### 5:00pm: Risk card, report feed, search, storm drains
- Tap any neighborhood for an explained Low / Moderate / High risk score.
- A feed of the latest reports, newest first.
- Neighborhood search.
- 23k storm drains and catch basins, shown when you zoom in.
- **Tweet angle:** "Tap your neighborhood and it tells you *why* it's at risk."

### 4:53pm: Official conditions
- NWS alerts banner and polygons, rain chance for the next 6h, current tide and next high tide (NOAA), and live rain radar.

### 4:48pm: First deploy
- Dark map with the SFPUC 100-year storm flood-risk zone, FEMA coastal flood zones, and coastal hotspots (Embarcadero, Fisherman's Wharf, Marina Green, Crissy Field, Islais Creek).
