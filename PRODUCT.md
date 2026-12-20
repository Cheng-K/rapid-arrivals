# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Mobile-first PWA. Mobile web remains `web`; there is no native wrapper and no
native design language.

## Stack

Delegated. The user stated no preference on 2026-12-07 and asked for a
recommendation. Chosen, with reasoning in `docs/ARCHITECTURE.md`:

TypeScript; React 19 + Vite + TanStack Query + Tailwind CSS on the front;
Node 24 + Hono + gtfs-realtime-bindings for a thin backend; vite-plugin-pwa for
the service worker; Vitest for tests.

Arrival prediction is **not** written in-house. It is delegated to a self-hosted
**TheTransitClock** (`OneBusAway/trip-updates`, GPL-3.0, Java 21 + PostgreSQL 17 +
Tomcat), chosen on 2026-12-08 after the alternatives were evaluated. Both services
run as one `docker compose` stack on a Docker-capable VPS in or near Singapore,
with only the Node app publicly reachable. Fly.io was dropped as the host because
it has no native compose support.

Current deployment (2026-12-20): only the Node app is deployed, to Azure App
Service, with `LIVE_ENABLED=0` so it serves scheduled/headway rows only. The
TransitClock stack is still to be deployed for live predictions.

The user chose to self-host the engine rather than consume a third-party hosted
API or build their own. The trade accepted: **we own and maintain that service** —
four processes, our own image build from a pinned commit SHA (the project publishes
no tags or releases), and any bug fix written by us in Java. In exchange we own the
predictions and depend on no external service's continued existence.

Known cost, accepted with eyes open: the project has been **dormant since
2026-05-01** (0 commits in the trailing 12 weeks as of 2026-12-08), so there is no
upstream to escalate a bug to. It is not archived and runs in production at
transit agencies, so dormant is not the same as broken — but Phase 0 of the plan is
a gate that measures real accuracy before any further work is committed, and Plan B
(an in-house engine) stays documented in case it fails.

## Users

The primary user is the developer, a daily public-transport rider in the Klang
Valley, Malaysia. Secondary users are a handful of people they share the URL
with — friends and family on the same bus and rail network.

Situation: standing at a roadside bus stop or on a station platform, phone in
hand, often in weak signal, deciding whether to wait or walk. State of mind is
impatient and glance-driven. The job is "when is the next one, and should I
still be standing here?"

There are no accounts. Favourites live on each device. Nobody pays for this.

## Product Purpose

Answer "when does my bus or train arrive" faster and more honestly than opening
Google Maps or the operator's own app.

Success is a single glance: the user opens the app, sees their pinned stops with
a countdown, and closes it. Anything that adds a step between opening the app
and that answer is a failure of the product.

A second, deliberate success criterion: **the app never presents a timetable as
a live prediction.** Malaysian open data does not currently support live rail
predictions at all, and bus coverage is thin outside peak hours. An app that
guesses confidently is worse than no app, because it gets the user stranded.
Every arrival row is labelled with where it came from and how old it is.

## Positioning

Built directly on data.gov.my's open GTFS feeds rather than on a third-party
aggregator, so it can show exactly what the open data does and does not support
— including naming the gaps. A commercial app cannot truthfully say "this is a
scheduled estimate because no vehicle is reporting"; this one can, and does.

## Operating Context

- Network: 4G/5G in Kuala Lumpur, but weak or absent at sheltered roadside
  stops. Offline must degrade gracefully rather than blank out.
- Timezone: `Asia/Kuala_Lumpur` (UTC+8, no DST). All "today" logic is in local
  time regardless of where the server runs.
- Data refresh: upstream vehicle positions update every 30 seconds; static
  timetables change daily (KTMB at 00:01) or "as required" (Prasarana). The app
  polls upstream every 60 seconds to stay inside the rate limit, so a displayed
  position can be up to ~90 seconds old. That staleness is why the age badge
  exists, and why the ETA is presented as an estimate rather than a certainty.
- Rate limit: a flat **4 requests/minute per IP**, with no token, API key or
  paid tier that raises it. This is the scarcest resource in the system, and the
  architecture is designed around it rather than tuned later.
- Licence: the GTFS data is CC BY 4.0, so data.gov.my attribution must be
  visible in the product, not only in the repository.

## Capabilities and Constraints

Confirmed for the MVP:

- Favourites-first home screen: pinned stops with live arrival countdowns.
- Stop search and a stop-detail screen listing upcoming arrivals.
- Live vehicle tracking for RapidKL bus and MRT feeder bus.
- Schedule-only arrivals for LRT/MRT/Monorail, permanently badged as scheduled.
- An honest answer when no live vehicle serves a stop, clearly labelled — a
  headway window for RapidKL bus, real scheduled times for MRT feeder.
- Offline: app shell, favourites, and last-known arrivals with an age badge.

Hard constraints discovered by probing the live API on 2026-12-07 and diffing both
static archives on 2026-12-08 (full evidence in `docs/ARCHITECTURE.md`):

- `rapid-rail-kl` returns **HTTP 404**. There is no realtime rail feed. This is
  an upstream limitation, not a build decision — and independently corroborated:
  a third-party API aggregating data.gov.my *plus* operator feeds also derives
  rail from timetables only. Nobody has live Rapid Rail positions.
- The only realtime feed type published is **VehiclePositions**. TripUpdates and
  ServiceAlerts are documented as planned. So no authority publishes arrival
  times; they must be derived from raw GPS.
- The vehicle payload carries `trip_id`, `start_time`, `start_date`, `route_id`,
  `lat`, `lon`, `bearing`, `speed`, `timestamp`, `vehicle_id` — but **no
  `stop_id`, no `current_stop_sequence`, no `current_status`, no occupancy**.
  Matching a vehicle to the stop it is approaching is the hardest part of this
  build, and is why it is delegated to TheTransitClock rather than written here.
- **Holiday handling differs per feed.** `rapid-bus-mrtfeeder` ships
  `calendar_dates.txt` with 7 exception rows (including 2026-12-25 and
  2027-01-01); `rapid-bus-kl` ships none, so it will show weekday service on a
  Malaysian public holiday. The product cannot claim uniform holiday correctness.
- **The two MVP feeds are on opposite sides of the schedule/frequency split.**
  `rapid-bus-kl` is headway-based (`frequencies.txt`, `exact_times = 0` on 2,116
  of 2,119 trips) so there is no exact scheduled minute to show.
  `rapid-bus-mrtfeeder` has no `frequencies.txt` and 175,812 `stop_times` rows,
  so it *is* genuinely schedule-based. The no-live-data answer must differ per
  feed.
- **The two archives do not share a schema.** Column sets and even column *order*
  differ (`stop_code` vs `stop_desc`, presence of `shape_dist_traveled` and
  `route_color`, reordered `trips.txt`). Any parser must be header-driven. This is
  what makes merging them into one TransitClock agency non-trivial — though the ID
  namespaces were verified to have zero overlap, which is what makes it safe.
- **`rapid-bus-mrtfeeder`'s calendar expires mid-January 2027** (services
  time-boxed to 2027-01-15 and 2027-01-10), so daily static re-import is a
  correctness requirement rather than housekeeping.

Explicitly undecided: none blocking. Open items are tracked in
`docs/ARCHITECTURE.md` §12 and `docs/PLAN.md`.

## Brand Commitments

Name: `Rapid Arrivals`. No logo, no colour commitment, no voice
guide, no purchased domain yet. Nothing here constrains the visual world, which
is still to be established.

## Evidence on Hand

Real data, verified against the live API on 2026-12-07 and both static archives
diffed on 2026-12-08 — not assumptions:

- Live feeds responding 200: `rapid-bus-kl` (22 vehicles at 23:30 local),
  `rapid-bus-mrtfeeder` (100), `rapid-bus-penang` (40), `ktmb` (1),
  `mybas-johor` (37), `mybas-kuala-terengganu` (1).
- `rapid-rail-kl`: HTTP 404.
- `rapid-bus-kl` static archive: 1.70 MB zipped — 4,109 stops, 139 routes, 2,119
  trips, 88,972 stop_times, 69,435 shape points, 2,116 frequency rows.
- `rapid-bus-mrtfeeder` static archive: 2.02 MB zipped — 2,119 stops, 91 routes,
  6,291 trips, 175,812 stop_times, 7 calendar-date exceptions, no frequencies.
- Zero ID overlap between the two archives on `route_id`, `stop_id`, `trip_id`
  and `shape_id` — the fact that makes merging them into one agency safe.
- Decoded protobuf structure and field inventory, recorded in
  `docs/ARCHITECTURE.md`.
- TheTransitClock verified by cloning the repository: `docker-compose.yml`,
  `quickstart.sh`, JDK 21 + Postgres 17 + Tomcat, GPL-3.0, and a REST API exposing
  `/command/predictions?s=<stopId>` and `/command/predictionsByLoc?lat=&lon=`.

Absences future work must not fabricate: no user research, no analytics, no
testimonials, and **no accuracy benchmark yet** — neither for our fallback
schedules nor, critically, for TransitClock's predictions on this dataset. That
benchmark is the Phase 0 gate and must be measured against real buses.

Two external signals that must not be over-read. The 100-vehicle mrtfeeder count
at 23:30 is implausible and is treated as evidence that some reported positions
are stale, not as evidence of good coverage. And `weareblahs/bus` — an
independent open-source tracker on this same feed — abandoned ETAs entirely,
warning that its data "is not completely accurate"; it used naive
nearest-coordinate matching rather than proper spatial and temporal matching, so
this is a caution about the dataset, not proof that prediction is impossible.

## Product Principles

1. **One glance, then close.** The home screen answers the question without a
   tap. Depth lives behind the tap, never in front of it.
2. **Label the source of every number.** Live, scheduled, or headway window —
   always visible, with data age. Never let a timetable masquerade as a
   prediction.
3. **Show the gap honestly.** When nothing is reporting, say so and still give
   the best available answer. Empty is more trustworthy than invented.
4. **Design to the rate-limit budget.** 4 requests per minute, with no way to
   buy more, is the scarcest resource in the system; every feature must state its
   cost against it.
5. **Weak signal is the normal case, not the edge case.** The app must open
   instantly and show something useful with no network at all.

## Accessibility & Inclusion

No user-specific requirement was established beyond the platform defaults that
matter here: readable in direct tropical sunlight (contrast, not pale grey on
white), usable one-handed at arm's length while standing, and correct semantics
for screen readers on the countdown values, where a naive live region would
announce a change every second.
