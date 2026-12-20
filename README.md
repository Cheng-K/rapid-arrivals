# Rapid Arrivals

A mobile-first PWA that tells you when your bus or train in the Klang Valley is
actually arriving, built directly on Malaysia's open transit data.

> **Status: backend, front-end MVP, PWA/offline, Phase 5 hardening and the Phase 6 application layer deployed; accuracy gates open.**
> Phases 0–5 are in place, and the Phase 6 application layer is deployed to
> Azure App Service — one Node process serving `dist/` and `/api/*` from one
> origin with `LIVE_ENABLED=0`, so only scheduled/headway rows are served and no
> TransitClock runs. Still open: the self-hosted TransitClock stack for live
> predictions, the scheduled daily re-import and its failure reporting, semantic
> health monitoring, a custom domain, Phase 4's deployed-install criterion and
> Lighthouse audit, and the Phase 0 and Phase 2 measured-accuracy gates. See
> [docs/PLAN.md](docs/PLAN.md) for the build order and current status,
> [DESIGN.md](DESIGN.md) for the visual system, and
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the verified API evidence
> behind it.

---

## The problem

Standing at a bus stop with no idea whether the next bus is 2 minutes or 25
minutes away. Google Maps covers some of this, but it does not tell you whether a
number is a live vehicle position or a timetable — and for Malaysian transit that
distinction matters a great deal, because the open data supports one and not the
other.

## What it does

Open the app, see your pinned stops, see the countdown. One glance, then close it.

- **Favourites-first home screen** — your stops, with live arrival countdowns.
- **Live vehicle tracking** for RapidKL bus and MRT feeder bus.
- **Scheduled arrivals** for LRT/MRT/Monorail, permanently badged as scheduled.
- **Headway windows** when nothing is reporting: "every 30 min, 06:00–19:30"
  rather than an invented minute.
- **Offline-resilient** — opens instantly, shows the last-known arrivals with an
  age badge when signal drops at the stop.

The design rule the whole product follows: **never present a timetable as a live
prediction.** Every arrival row carries its provenance and its age.

## What it cannot do, and why

These are upstream data limitations, verified against the live API on
2026-12-07 — not shortcuts taken in the build.

| Limitation | Cause |
| --- | --- |
| **No live LRT / MRT / Monorail** | `rapid-rail-kl` returns **HTTP 404**. There is no realtime rail feed at all. Rail is schedule-only until data.gov.my ships one. |
| **No official arrival predictions** | Only `VehiclePositions` is published. `TripUpdates` and `ServiceAlerts` are documented as planned. Every ETA in this app is derived from GPS positions and timetables, not received. |
| **No crowding / occupancy** | The field is absent from the vehicle payload. |
| **No service-disruption alerts** | No `ServiceAlerts` feed exists. |
| **Holiday handling differs per feed** | `rapid-bus-mrtfeeder` ships `calendar_dates.txt` (7 exception rows, including 2026-12-25 and 2027-01-01) so its holidays are honoured. `rapid-bus-kl` and `rapid-rail-kl` ship none, so they will show weekday service on a Malaysian public holiday. Unfixable upstream. |
| **Sparse coverage outside peak hours** | Only 22 RapidKL bus vehicles were broadcasting at 23:30 local. Quiet hours mean more scheduled rows than live ones. |
| **ETAs are estimates near terminals and flyovers** | The payload carries no `stop_id` and no `current_stop_sequence`, so "which stop is this bus approaching" must be inferred by matching a GPS point to a route shape. That inference degrades where a route doubles back or runs along both carriageways. An independent team building on this same feed (`weareblahs/bus`) abandoned ETAs entirely for this reason. |
| **A displayed position can be up to ~90 s old** | The 4 req/min ceiling forces 60 s polling while upstream refreshes every 30 s. Every row shows its age so this is visible rather than hidden. |
| **mrtfeeder's timetable expires mid-January 2027** | Its `calendar.txt` services are time-boxed to 2026-12-08 → 2027-01-15 and 2026-12-12 → 2027-01-10. Daily re-import is therefore a correctness requirement; the app reports "no scheduled service" rather than silently going empty when a window lapses. |
| **rapid-rail-kl's timetable expires 2026-12-31** | Its `calendar.txt` services end `20261231`; daily re-import refreshes the archive, otherwise rail rows go dark. Rail also expresses most timings as `frequencies.txt` headway windows (e.g. every 3 min, 06:00–23:25) rather than a minute countdown. |

Full evidence — response headers, payload field inventory, archive contents and
row counts — is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Data sources

- [GTFS Realtime API](https://developer.data.gov.my/realtime-api/gtfs-realtime) — vehicle positions, refreshed every 30 s
- [GTFS Static API](https://developer.data.gov.my/realtime-api/gtfs-static) — timetables, stops, routes, shapes, including Prasarana `rapid-rail-kl` for LRT/MRT/Monorail/BRT schedules

## Architecture

The target architecture is two cooperating services on one Docker host in or
near Singapore: our thin Node app, and a self-hosted
[TheTransitClock](https://github.com/OneBusAway/trip-updates) stack that does the
arrival prediction. Currently only the Node app is deployed (to Azure App
Service) with `LIVE_ENABLED=0`; the TransitClock stack is still to be deployed
for live predictions.

```
data.gov.my ──3 static zips──►  merge + normalise schema ──► one GTFS zip ──┐
            ──2 vehicle feeds─►  60 s poller ──► merge ──► /avl (one feed) ──┤
                                                                            ▼
                                             TheTransitClock (Postgres 17 + Core JVM + Tomcat)
                                             SpatialMatcher + TemporalMatcher + Kalman filter
                                                                            │
                                                                            ▼ /command/predictions
                          React PWA ◄── JSON, 30 s ── Node adapter (fallback + envelope) ──┘
```

**Why we do not write our own ETA engine.** Upstream publishes only
`VehiclePositions` — no `TripUpdates` — so arrival times must be derived from raw
GPS. OpenTripPlanner's maintainers were asked exactly this question in
[issue #3869](https://github.com/opentripplanner/OpenTripPlanner/issues/3869) and
answered that it "falls outside the use case of OTP", recommending TheTransitClock
as "developed exactly for this purpose". Its quickstart prerequisites state
verbatim: *"A GTFS-realtime **VehiclePositions** feed URL (not TripUpdates /
Alerts)"*. It is used by Metro Transit (Twin Cities) across ~1,400 buses.

**Why the thin Node backend remains.** TransitClock takes **one** GTFS zip and
**one** AVL URL, but we have three static feeds and two vehicle feeds with
*different schemas*. So the backend:

1. **Pools the rate limit.** Upstream allows a flat **4 req/min per IP**, with no
   token, key or paid tier that raises it — verified against the official
   rate-limit page and by an empirical burst test (`429` began at request 7 of 9).
   Two feeds at 30 s would consume all 4. Behind a proxy polling every 60 s,
   total upstream traffic is **2 req/min whether one person or fifty are using the
   app**. The client still refreshes every 30 s; that traffic stops at our server.
   See the [polling evaluation](docs/ARCHITECTURE.md#rate-limit-budget).
2. **Merges and normalises.** All three static archives into one GTFS zip, and
   both vehicle feeds into one GTFS-RT message at `/avl`. Verified safe:
   `route_id`, `stop_id`, `trip_id` and `shape_id` have **zero** overlap across
   the static feeds.
3. **Owns the honest fallback.** TransitClock predicts for vehicles it has
   matched. When nothing is live the adapter supplies a headway window for
   rapid-bus-kl, real scheduled times for mrtfeeder, and permanent schedule-only
   headway rows for rail.
4. **Hides secrets and serves the PWA** from one origin, so the service worker has
   a single scope and TransitClock's Tomcat is never publicly reachable.

Details, including the normalisation contract and the data-quality rules, are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech stack

npm versions verified 2026-12-07; TransitClock facts verified from its repository
2026-12-08.

**Our code:**

| Layer | Choice |
| --- | --- |
| Language | TypeScript |
| Runtime | Node 24 |
| Server | Hono |
| GTFS-RT codec | gtfs-realtime-bindings (decode upstream, re-encode the merged `/avl` feed) |
| Front end | React 19, Vite, TanStack Query, Tailwind CSS |
| PWA | vite-plugin-pwa (Workbox) |
| Tests | Vitest |

**Vendored service — run it, do not fork it:**

| Component | Role |
| --- | --- |
| TheTransitClock (GPL-3.0) | AVL → arrival prediction: spatial + temporal matching, Kalman filter, prediction generation |
| PostgreSQL 17 | Its per-agency database |
| JDK 21 + Tomcat | Its runtime, admin tools and REST API |
| Hosting | Azure App Service for the current application-layer deployment (`LIVE_ENABLED=0`); a compose-capable Docker VPS, Singapore region, for the TransitClock stack (Fly.io has no native compose support) |

No SQLite, no in-house ETA engine, no map library, no ORM, no auth, no push, no
Redis — each cut deliberately, with reasons recorded in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#4-tech-stack).

Self-hosting a GPL-3.0 service creates no obligation to publish our own code
(GPL-3.0 has no network clause, unlike AGPL-3.0), because our app is a separate
program talking to it over HTTP. Its source is not vendored into this repository.

## Development

Requires Node 24 and a merged GTFS archive at `.deploy/gtfs.zip` (produced by
`npm run merge`; the TransitClock stack is optional for the API — without it
arrivals fall back to schedules and headways). `npm run dev` loads a local
`.env` if present; copy `.env.example` and set `TRANSITCLOCK_URL` and
`TRANSITCLOCK_KEY` to enable live predictions. Set `LIVE_ENABLED=0` to disable
the 60 s realtime poller and all live predictions, serving scheduled/headway
rows only. Set `TRUST_PROXY=1` only behind a reverse proxy so per-IP throttling
reads `X-Forwarded-For`.

```
npm run dev          # API server on :3000
npm run dev:web      # Vite front end on :5173, proxying /api to :3000
npm run merge        # download all three GTFS archives, normalise, write one merged zip
npm run capture      # record real upstream responses into test/fixtures/
npm test             # Vitest (server, shared and web)
npm run typecheck
npm run lint
npm run build        # production front-end bundle in dist/
```

Production runs the same Node process serving `dist/` and the API on Azure App
Service. Pushing to `main` triggers `.github/workflows/main_rapid-arrivals.yml`,
which installs, builds, tests, runs `npm run merge -- --download` to produce
`.deploy/gtfs.zip`, and deploys the artifact.

Work is test-driven throughout: the failing test is written before the
implementation for every unit. Phases 0 and 2 are **gates**: TransitClock's
prediction accuracy must still be measured against real buses (see
`docs/SPIKE.md`).

## Project documents

| File | Purpose |
| --- | --- |
| [PRODUCT.md](PRODUCT.md) | Durable product truth: users, purpose, positioning, constraints, principles |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Verified API evidence, schema variance between feeds, chosen architecture and why, merge contract, TransitClock integration, data-quality rules, testing strategy, and the superseded in-house ETA engine as Plan B |
| [docs/PLAN.md](docs/PLAN.md) | Phased implementation plan with acceptance criteria, prerequisites, out-of-scope list, risks |
| [DESIGN.md](DESIGN.md) | Built visual system for the Stop Pole world: tokens, typography, layout, components, do's and don'ts |

## Attribution

Transit data by [data.gov.my](https://data.gov.my), licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Arrival prediction by [TheTransitClock](https://github.com/OneBusAway/trip-updates)
(formerly TheTransitClock / TransiTime), licensed GPL-3.0, self-hosted and
unmodified.

Attribution is a licence requirement, not a courtesy, so it appears in the
product UI as well as here.
