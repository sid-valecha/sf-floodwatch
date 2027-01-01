# Changelog

Newest first. Times are PT. Each entry is something that shipped to https://sf-floodwatch.vercel.app.

## 2026-12-31

### 11:22pm: Live evacuation orders
- **Evacuation orders now come straight from the state's public evacuation map.** They show while a county keeps them in effect and leave when it lifts them.
- **Fixed: the order for Thousand Trails and Uvas Pines campgrounds near Morgan Hill dropped off the map after 12 hours** while it was still in effect.
- Removed seven X pins that were safety tips, an old anniversary, a duplicate or in the wrong place. Two posts about earlier flooding are marked as looking back.

## 2026-12-30

### 8:53pm: Is my area okay? One tap
- **"Near me" and search now open one card for your area**: risk level, closed or flooded roads within 5 miles, and reports within 3 miles. Your location is not saved or sent to us.
- **The map starts with the last 6 hours.** "Show older" brings back the rest. Evacuation orders and confirmed closed roads stay visible whatever the time filter says.
- The updates list starts with evacuations and closed roads, and the time filter is one small button.

### 8:19pm: Clearer pins
- **Every pin now shows what it is**: X post, news, 311 call, flooded road or river gauge. The key at the bottom, the updates list and the cards use the same symbols.
- **Tapping a crowded spot opens a list** of everything there, instead of numbered circles that only zoomed in.
- The location button now says "Near me".

### 7:39pm: Stricter checks on X posts
- Removed a "flood in San Francisco" video that looks fake and had no readable location, and two posts promoting an app.
- Grok is now told to reject product promotion, images that look AI-generated, and locations it can't read in the photo.

### 6:54pm: Live Caltrans flood closures
- **Highways closed by flooding now come straight from Caltrans**, and leave the map when Caltrans reopens them. No more waiting for someone to add or remove them.
- **US-101 in San José is closed both ways** between Story Road and Santa Clara Street / Alum Rock Avenue.
- CHP incidents marked "all lanes open" no longer show as flooded roads.

### 6:52pm: Highway 17 open again, reposted videos no longer look new
- **Caltrans lists no restrictions on Highway 17 as of 6:51pm**, so the closure pin is gone.
- When someone reposts a flood video, it now joins the first post and keeps that post's time.

### 6:29pm: Highway 17 closure and more flooded roads
- **Highway 17 is closed from Highway 9 to the Santa Cruz County line due to flooding**, Caltrans says as of 6:27pm. The map only said water had flowed over it.
- Added: westbound Highway 92 from US 101 to El Camino Real in San Mateo, and Pollard Road at York Avenue in Los Gatos. Highway 121 at Highway 12 is confirmed still closed.
- Removed a post about Highway 17 that was pinned in San Mateo. Two reposts of earlier flooding are marked as looking back.

### 5:22pm: More accurate X summaries
- Summaries and severity now describe the water only, not downed trees or power lines.
- Posts sharing footage recorded earlier are marked as looking back. Two pins, in Santa Rosa and San Anselmo, are corrected.

### 4:50pm: Missing flood zones added
- **Some real FEMA flood zones were missing from the map**, most of all in East Palo Alto, Alameda, downtown Oakland and Pittsburg. The files are rebuilt straight from FEMA. The share of East Palo Alto in a high-risk zone goes from 12% to 46%, and its risk rating now counts that.
- The new files were checked against FEMA at 120 random points in five places.
- The code is easier to contribute to: clearer docs and data licenses, stricter automatic checks, and unused files removed.

### 3:59pm: San Francisco 311 flooding calls
- **Street flooding that people report to SF 311 is now on the map**, usually within minutes. The SF tab went from 1 update to 17.
- Each pin says "311 call, not verified" and links to the city's public record. It disappears when the city closes the case, or after 12 hours.
- Pins show the block or corner, never a house number. Calls about private property aren't shown, and neither are the caller's words or photo.
- 311 calls add at most 1 point to a neighborhood's risk score, however many there are.

### 3:40pm: Betty Ann Gardens order lifted, fewer wrong pins
- **San José says Betty Ann Gardens residents may return home.** The old evacuation pin is gone. The city says Upper Penitencia Creek still poses a flood risk, so be ready to leave again.
- A post that names only a freeway, with no crossing, now gets an approximate pin in that area instead of an exact-looking one.
- Statewide news stories are no longer pinned to the city behind the reporter, and posts about lifted evacuations no longer count as flooding.

### 1:22pm: Missing flood zones near Gilroy and other edges
- **FEMA flood zones now draw around Morgan Hill and Gilroy when you search for them from the All Bay map.** Before, they loaded only if you had also opened the South tab. The ratings were already counting them; only the map was missing them.
- The same fix covers other places outside a tab's frame, such as the San Mateo coast, northern Sonoma County and eastern Solano County.

### 12:43pm: Evacuation orders at the top
- **Confirmed evacuation orders now show as a red bar at the top of the map.** The first is for two campgrounds near Morgan Hill, issued at 11:48am. Each one is checked by hand against a source, and links to it. A bar disappears after 12 hours, and orders can be lifted sooner, so check your county's emergency page.

### 12:35pm: Far more live X reports
- **The map now reads local agencies on X**: 511 SF Bay, Caltrans, CHP offices, and city and fire accounts. They post flooded roads with the exact spot, often without a photo, so the old photo-only search missed them. X pins went from 4 to 15 right away.
- **Freeway closures land on the real crossing.** "SR-87 at US-101" is now pinned there, using a table of highway crossings from OpenStreetMap. If a post names a highway that doesn't run near the place, it isn't pinned.
- **Posts that look back at earlier flooding say so**, and count for less in the risk rating.
- After a quiet spell the map catches up on what it missed, instead of reading only the newest 25 posts. X posts stay on the map for 12 hours.
- Repeat posts about one closure become one pin. The updates list shows when X was last checked.
- The daily limits haven't changed.

### 12:20pm: Ready for more traffic
- All servers now share one store (Upstash Redis, free plan). Everyone sees the same X reports, and pins survive a new release.
- The daily limits on X and Grok use are now one shared count. Before, each server kept its own.

### 12:04pm: Easier to use from a shared link
- **Search tells you when there's no match**, instead of doing nothing. Searching for a place in another region now switches the tab, list and link too.
- **Older updates are marked.** In the updates list, anything over 6 hours old sits under "Earlier: over 6 hours ago, may have changed".
- The time filter resets on each visit. Before, picking 30m once made later visits look falsely quiet.
- If road or river data is missing, the updates button says "some missing". A place's card says when reports can't be loaded, instead of "No recent reports".
- Bigger map and time buttons, plainer names for missing sources, and labels showing which layers only cover San Francisco.

### 11:59am: Better ratings when official sources go down
- **Rivers and creeks now count in the risk rating.** A gauge at flood stage in or near a place raises it to at least Moderate. Gilroy now rates High, partly because Uvas Creek is at minor flood stage there.
- **San Francisco now checks alerts for the whole city**, not one point downtown, so a warning covering only part of SF isn't missed.
- NOAA's tide service went down today. High tide predictions are now stored in the app, so an outage can't lower a rating or hide a tide warning.
- If alerts can't be loaded, the map says so. Before, the open panel could say "No active NWS alerts".
- Alerts, river and road data that hasn't updated for 15 minutes is no longer shown as current. The page refreshes when you come back to it.
- Coastal alerts and high tides now count for Marin City, Mill Valley, Benicia, Suisun City, Petaluma, Union City, San Carlos and Belmont.
- X report pins no longer disappear when a new server starts up.
- Five more verified incidents: US 101 in South San Jose, Treasure Island, SFO, Moss Beach and I-880 in Hayward.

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

## 2026-12-27

### 3:41pm: Los Angeles is live
- **LA Flood Watch** is at https://sf-floodwatch.vercel.app/la. Switch between SF and LA from the top of the map. The SF link hasn't changed.
- What LA has: NWS alerts, rain radar, tides for the Port of LA gauge, FEMA flood zones, 7 known flood spots with sources, CHP road flooding, a risk card for 162 neighborhoods, and LA's own help info (311, NotifyLA, LAFD sandbags, burn-area links).
- Flash flood warnings often cover just part of LA, so they only raise the risk score for the neighborhoods they touch.
- Not on for LA yet: flood photos from X. The map says so, because no reports doesn't mean no flooding.

### 3:18pm: Tides now include storm surge
- The **Tide outlook** used to show normal astronomical tides only. When NWS has a coastal flood alert out, the sheet now also shows the NWS forecast, which includes storm surge, as its own clearly labeled mark.
- Right now that matters a lot: the tide tables say 5.7 ft for **Wed Dec 30, 4:49am**, while NWS forecasts **8.0 ft**, about 1 ft above the 7.04 ft minor flood level.
- The banner leads with the highest tide forecast to reach the flood level, and the old Nov 23–27 king tide text is gone.
- Alerts are sorted by urgency, flood alerts first. Sandbag sites are updated from sf.gov: past pop-up events are removed.
- Live X reports now follow the weather. They are checked more often during flood warnings and less during watches, each post is analyzed only once, and there are firm daily limits.

## 2026-11-19

### 11:44am: Transit status, starting with BART
- New **Transit** sheet under Layers. It shows live BART service advisories and elevator outages from BART's official feed. Weather-related ones are listed first, and they add a "BART: possible weather impact" chip to the alerts banner.
- Muni, Caltrain and ferry alerts (via 511.org) are coming next.

### 11:38am: King tide outlook
- New **Tide outlook** sheet (Layers → Tide outlook, or tap the king-tide line in the banner). It shows the next 10 days of NOAA high-tide predictions for SF against the **NWS minor coastal flood level, 7.04 ft**.
- **Wed Nov 25, 10:49am is predicted at 7.03 ft**, 0.01 ft under the flood line, before any rain or storm surge. Nov 23–27 are all within half a foot of it.
- These are astronomical predictions only. Wind, rain and surge can push water higher. Embarcadero, Mission Creek, Islais Creek, the Marina and Ocean Beach parking face the most risk.

### 12:38am: CHP roadway flooding on the map
- New **official** layer: CHP "Roadway Flooding" incidents in SF, from the Highway Patrol's public incident feed. They refresh every 2 minutes. Tap one to see the location, its age, the latest dispatch note and a link to the source.
- A CHP flooding incident from the last 2 hours raises that neighborhood's risk score: +1 per incident, up to +2. It is matched to the neighborhood by its exact coordinates.
- Toggle it under Layers as "Road flooding (CHP)". There are none in SF right now. They'll show up as soon as CHP logs one.

### 12:31am: "Show me just the last hour"
- A new **Last 30m · 1h · 3h · 6h · All** filter under the alerts banner trims the map pins and the report feed to what's fresh. Your choice is remembered on your phone.
- The filter only changes what you see. Risk scores still count every recent report, so narrowing the view never makes a neighborhood look lower risk.
- When a window is empty, the map says "No reports in the last 1h. That doesn't mean no flooding."

### 12:28am: Official flood alerts now count toward risk
- An active **NWS flood alert** now adds to every neighborhood's risk score: +2 for a Warning, +1 for an Advisory or Watch. The risk card names the alert, for example "NWS Coastal Flood Advisory in effect". One is in effect right now.
- When several posts about one flood merge into a single pin, that pin now keeps a photo, even if the best-placed post had none.
- Pins now fade and disappear by age on a timer, instead of only when reports refresh.
- Sandbag sheets now show "Event ended" instead of going blank, and the Help sheet links to SF's sandbag page.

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

### 5:54pm: One incident = one pin; Waymo + Moscone pins
- Grok now gives each post an incident key, so reposts and commentary about the same event collapse into one pin with "+N similar posts" links.
- New pins:
  - the Waymo stalled in flooded lanes on Oak St (Panhandle), from @julia_n_daniel's video
  - Supervisor Bilal Mahmood's statement that Waymo service was paused after cars stalled in flood zones
  - water pouring into Moscone Center during Microsoft Ignite, from @socialchanger's video

### 5:52pm: Honest under bad wifi, smarter risk
- If reports or risk data fail to load, the app now says "unavailable · retrying" and keeps retrying, instead of showing an empty map that reads as "no flooding".
- A fresh (<2h) high-severity flood photo now raises a neighborhood to at least **Moderate** risk, with the reason shown on the card.
- News pins say "Open article" and show the outlet. Broken images hide cleanly. The I-280/Geneva pin now uses the CHP report time (10:35am).

### 5:20pm: Map renders on every phone (Safari included)
- Fixed a blank map on production. MapLibre's background worker wasn't being served, and its CSS collapsed the map container.

### 5:15pm: Reports load instantly
- On a cold start, the last snapshot now shows immediately (0.1s instead of 8s), and live reports swap in about 20s later. The header badge shows how old the snapshot is.

### 5:05pm: Live X flood reports, located by Grok vision
- Searches X for flood posts with photos from the last 6h. Grok reads the post and the photo (street signs, storefronts, landmarks) to place each one. Every pin shows the photo, the summary, how it was located, the confidence, its age, and a link to the post.
- 5 news-reported incidents with article links: I-280 SB at Geneva, Embarcadero waves over the barriers, the Outer Sunset sewage geyser, Folsom St in the Mission, and the 101/Alemany off-ramp.

### 5:00pm: Risk card, report feed, search, storm drains
- Tap any neighborhood for an explained Low / Moderate / High risk score.
- A feed of the latest reports, newest first.
- Neighborhood search.
- 23k storm drains and catch basins, shown when you zoom in.

### 4:53pm: Official conditions
- NWS alerts banner and polygons, rain chance for the next 6h, current tide and next high tide (NOAA), and live rain radar.

### 4:48pm: First deploy
- Dark map with the SFPUC 100-year storm flood-risk zone, FEMA coastal flood zones, and coastal hotspots (Embarcadero, Fisherman's Wharf, Marina Green, Crissy Field, Islais Creek).
