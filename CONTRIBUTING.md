# Contributing

Pull requests are welcome, from typo fixes to new cities. People use this map during real floods, so accuracy matters more than features.

## Start here

```bash
npm install        # needs Node 24
npm run dev        # http://localhost:3000
npm run lint && npm run typecheck && npm test
```

**You don't need any API keys.** Without them, live X reports are off and everything else works: weather alerts, tides, river gauges, road flooding, 311 calls and flood zones.

For anything bigger than a small fix, open an issue first so we can agree on the approach.

## Good places to help

- **Wrong or missing data:** known flood spots (`data/bay/hotspots.json`) and local emergency links (`data/bay/resources.json`). Every entry needs a public source.
- **Another city's 311 feed:** `src/lib/conditions/open311.ts` reads San Francisco's Open311 feed. A new city needs a config block in `src/lib/cities/server.ts`, a call in `src/app/api/live/route.ts`, and a check of how that city writes addresses, so a house number never shows.
- **Accessibility and small phones:** contrast, screen readers, 320px screens.
- **New cities:** see how `src/lib/cities/la.ts` and `data/la/` are set up.

## Where things live

| Path | What is there |
|---|---|
| `src/components/` | The screen: `MapApp` holds the state, `FloodMap` draws the map, the rest are cards and sheets |
| `src/app/api/` | Server routes. Browsers never call paid services directly |
| `src/lib/conditions/` | Official sources and 311: alerts, tides, CHP, Caltrans, river gauges |
| `src/lib/reports/` | Finding, reading and placing X posts |
| `src/lib/spend/` | Spending limits for paid calls |
| `src/lib/cities/` | One config per region or city |
| `src/lib/risk.ts` | The risk score |
| `data/`, `public/data/` | Data files. See `data/bay/SOURCES.md` |
| `scripts/` | Rebuild the data files |

Tests sit next to the code as `*.test.ts`.

## Rules for the map

1. **Say "risk". Never say an area is "safe" or "will flood".** No reports does not mean no flooding.
2. **Keep the three kinds apart:** observed (people), official (agencies) and modeled (flood zones).
3. **Every report needs a source link and an age.** If a source fails, say it is unavailable. Never show an empty result as good news.
4. **Protect people.** No exact home addresses, no names, and no posts about deaths.
5. **Evacuation orders** go in `data/bay/incidents.json`. They need a link to an agency or news outlet, and the maintainer checks each one before it is merged.
6. **Paid calls** (X and Grok) go through `src/lib/spend/` only. PRs that raise limits or go around the guard won't be merged.

## Pull requests

- Keep each PR to one topic. Add a test when you change logic, and a phone-size screenshot when you change the screen.
- CI must pass, and the maintainer reviews every PR. First-time checks may wait for approval.
- Merging does not deploy. The maintainer releases by hand.
- AI-assisted code is fine if you have read it, run it and can explain it.
- New dependencies need a good reason.

By contributing you agree that your work is released under the [MIT License](LICENSE).
