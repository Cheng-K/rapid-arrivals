# Implementation Plan

Planning document — **no code has been written**. Read `PRODUCT.md` for product
truth and `docs/ARCHITECTURE.md` for the verified API evidence and design
reasoning this plan depends on.

MVP definition: the user opens the app on a phone at a Klang Valley bus stop,
sees their pinned stops with live countdowns for RapidKL and MRT-feeder buses,
sees clearly-labelled scheduled times for LRT/MRT/Monorail, and it still works
when signal drops.

---

## Prerequisites the user must do

These block or gate later phases and cannot be done from inside the repository.

| # | Task | Blocks | Notes |
| --- | --- | --- | --- |
| P1 | Confirm TransitClock after the Phase 0 spike | Phase 1 | **Changed twice.** Originally "register for a data.gov.my API token" — no such token exists (flat 4 req/min, verified 2026-12-07). Then "re-confirm hosting". Now: the project is **dormant since 2026-05-01, with zero tags and zero releases**, so we would pin a commit SHA and own all bug fixes ourselves in Java. Proceed if the spike shows good accuracy; fall back to Plan B (`docs/ARCHITECTURE.md` §6) if it does not. |
| P2 | Pick a compose-capable host in or near Singapore | Phase 6 | **Changed twice.** TransitClock ships `docker-compose.yml` + `quickstart.sh`, and Fly.io has no native compose support — so a plain Docker VPS (Hetzner/DO/Vultr, SG region) is now recommended over Fly.io. See `docs/ARCHITECTURE.md` §3 "Deployment strategy". Singapore-adjacent still matters: upstream is served from a Cloudflare SIN PoP. Size the box from the Phase 0 measurement, not a guess. **Status 2026-12-20:** the Node app alone is deployed on Azure App Service (`LIVE_ENABLED=0`, no TransitClock); this prerequisite remains open for the TransitClock stack. |
| P3 | Supply app icons, including maskable variants | Phase 5 | The only asset the build cannot generate. Needed for the PWA manifest and Android adaptive launchers. |
| P4 | Buy a domain (now effectively required) | Phase 6 | **Changed.** A PWA needs HTTPS. Fly.io handed out a `*.fly.dev` hostname with TLS for free; a plain VPS does not. So a domain plus a TLS cert (Let's Encrypt via Caddy, Traefik or nginx) becomes a real task, not a cosmetic one. Cheap, but it must be decided before Phase 6. **Status 2026-12-20:** Azure App Service provides an HTTPS hostname for the current application-layer deployment; a custom domain is still open. |

**No API key, token or registration of any kind is required to use data.gov.my.**
The endpoints are open and CORS-enabled. What *is* required is an admin secret of
our own to guard `/api/admin/reimport`.

---

## Phase 0 — TransitClock spike and fixture capture

The point of this phase is to de-risk before building anything. Two things must be
proven first: that TheTransitClock actually produces sensible predictions from
this dataset, and that we have real recorded data to test against. **If the spike
fails, the plan falls back to Plan B in `docs/ARCHITECTURE.md` §6 — do not
continue to Phase 1 on hope.**

**Tasks — the spike, first**

- Clone `github.com/OneBusAway/trip-updates`. Run `./quickstart.sh` with
  `--gtfs-zip` pointing at a downloaded `rapid-bus-kl` archive and `--avl-url`
  pointing at that feed's live vehicle-position URL (trailing slash required).
  One feed only — the merge comes later.
- Confirm the stack comes up: Postgres 17, Core, Tomcat, and a minted API key.
- Call `GET /command/predictions?s=<a real stop id>&numPreds=6` during a busy
  hour and inspect what comes back.
- Answer open items 9, 10, 11 and 12 from `docs/ARCHITECTURE.md` by observation:
  does it return anything for a stop with no matched vehicle, how much RAM does
  the stack actually use, does it cope with rapid-bus-kl's headway-based trips,
  and does it accept a merged two-feed archive.
- **Measure accuracy.** Pick a stop, note the predictions, and compare against
  the bus that actually arrives. Repeat at a peak hour and a quiet hour. Record
  the error distribution — this number decides whether the whole approach ships.

**Tasks — repository and fixtures**

- Initialise the repository: `git init`, npm workspaces or a single package with
  `src/server`, `src/web`, `src/shared`, `scripts/`.
- TypeScript config, ESLint/Prettier, Vitest wired and running one trivial test.
- Write `scripts/capture-fixtures.ts`: download real vehicle-position protobuf
  responses and both real static zips into `test/fixtures/`, and commit them.
- Capture fixtures for `rapid-bus-kl` and `rapid-bus-mrtfeeder`, **once at peak
  hour and once late at night** — vehicle counts differ by an order of magnitude
  (22 vs 100 observed at 23:30), and both extremes must be handled.
- Record the exact HTTP evidence: headers, status codes, the 301-without-trailing-
  slash behaviour, and the S3 redirect for static archives.
- Record the rate-limit evidence: the burst point where `429` begins (observed at
  request 7 of 9 on 2026-12-07, i.e. ~6 burst capacity against a 4 req/min
  sustained limit), and confirmation that an `Authorization` header is ignored
  rather than validated. Re-run this in Phase 2, since the limit is undocumented
  and could change without notice.

**Acceptance criteria**

- TransitClock is running locally against one real feed and `/command/predictions`
  returns plausible arrivals for a real stop.
- A measured accuracy figure exists in writing, from real buses, not from theory.
- `npm test` runs green with at least one test.
- `test/fixtures/` contains committed real protobuf and both real static archives.
- A test asserts the trailing-slash requirement, so a future refactor cannot
  silently reintroduce the 301.

**Exit:** the riskiest assumption in the project is settled with evidence, and
the raw material for TDD exists and is checked in.

---

## Phase 1 — GTFS merge and normalise

**Status 2026-12-12: complete except the import step inside the merge script.**
Implemented and tested against the real fixtures: header-driven parsing, every §5
normalisation row (including the kl `stop_times.shape_dist_traveled` projection),
the zero-overlap assertion, staged write plus atomic rename (`npm run merge`;
`--download` fetches both archives from upstream), GTFS times, MYT service-day
resolution with an explicit `no-service` state, and the read-only API
(`/api/health`, `/api/meta`, `/api/stops`, `/api/stops/:id`).

Verified by observation: the merged archive imports as TransitClock revision 1
(6,230 stops, 230 routes, 8,407 trips — three `rapid-bus-kl` trips have no
`stop_times` upstream and are dropped by the importer), and both feeds resolve
under the one agency (`T117` by short name, `T801`/`T805` by location at an
mrtfeeder stop). A stop with no current prediction returns an empty result
rather than an error, after the local patch
`.deploy/patches/0001-empty-stop-predictions.patch`.

Remaining: `scripts/merge-static.ts` does not invoke `GtfsFileProcessor`, so
promotion is still manual; and the API's in-memory index is built at boot, so a
re-import needs a restart. Row counts in this section are a 2026-12-12 capture;
upstream drifts.

**Tasks**

- `scripts/merge-static.ts`: download both zips → verify → unzip in memory →
  parse CSV **header-driven** → normalise to one canonical schema → merge →
  write a staging zip → validate → hand to TransitClock's GTFS import → promote
  on success, keep the previous import live on failure.
- Implement every row of the normalisation table in `docs/ARCHITECTURE.md` §5:
  synthesise mrtfeeder's missing `agency_id`; emit `stop_code` and `stop_desc`
  for both feeds though each only has one; resolve a usable route display name
  from `route_short_name` falling back to `route_long_name`; emit empty
  `route_color` for mrtfeeder; compute `shape_dist_traveled` for rapid-bus-kl
  while preserving mrtfeeder's upstream values; keep upstream `trip_headsign`
  and derive only for the 48% of rapid-bus-kl trips missing it.
- GTFS times parsed as seconds-since-midnight, tolerating values past `24:00:00`.
- Resolve "today" in
  `Asia/Kuala_Lumpur` explicitly.
- Hono server exposing `/api/health`, `/api/meta`, `/api/stops` (search + nearest),
  `/api/stops/:id`.

**Tests (written first)**

- Header-driven parsing: the reordered `trips.txt` columns in each feed map to the
  same canonical fields. A positional parser must fail this test.
- Quoted-comma CSV rows parse correctly.
- `25:30:00` parses to 91800 seconds, not to an error and not to 01:30.
- One test per row of the §5 normalisation table, including: mrtfeeder gets a
  synthesised `agency_id`; `stop_code` is emitted empty for rapid-bus-kl;
  `route_color` is emitted empty for mrtfeeder; mrtfeeder's display name comes
  from `route_long_name`; `shape_dist_traveled` is computed for rapid-bus-kl and
  preserved verbatim for mrtfeeder.
- **Zero-overlap assertion** on `route_id`, `stop_id`, `trip_id`, `shape_id`
  between the two archives — fails loudly if upstream ever introduces a
  collision, rather than silently overwriting rows.
- A truncated or corrupt archive leaves the previous TransitClock import live and
  reports failure — the staging-then-promote guarantee.
- MYT service-day resolution returns `weekend` for a Saturday and `weekday` for a
  Wednesday when the container clock is UTC, including just before and just after
  MYT midnight.
- **Calendar expiry:** when no service day matches today (mrtfeeder's windows end
  2027-01-15), the result is an explicit "no scheduled service" state, not an
  empty list indistinguishable from quiet hours.

**Acceptance criteria**

- The merged archive imports into TransitClock without warnings, and both feeds'
  routes and stops are queryable under the single merged agency.
- Merged row counts equal the sum of the inputs (2026-12-12 capture: 6,230 stops,
  230 routes, 8,410 trips, 264,832 stop_times). `docs/ARCHITECTURE.md` §1 holds a
  2026-12-08 snapshot that has since drifted, so assert the sum, not these
  literals.
- `/api/stops?q=setia jaya` returns the BRT Setia Jaya stop; `?q=PJ785` returns
  the mrtfeeder stop by its `stop_code`.
- Merging both archives completes well inside the 4 req/min static budget.

**Known limitation to encode, not fix:** holiday handling is **per-feed**, not
uniform. mrtfeeder ships `calendar_dates.txt` with `exception_type = 2` rows for
2026-12-25 and 2027-01-01; rapid-bus-kl ships none, so it will show weekday
service on a public holiday. This is upstream and unfixable; documented in the UI
later (Phase 4) and in the README.

---

## Phase 2 — Realtime ingestion, AVL merge and the prediction adapter

**Tasks**

- Poller: one **60 s** loop over configured feeds, decode with
  `gtfs-realtime-bindings`, cache in memory per feed with `{ decodedAt,
  headerTimestamp, vehicles[] }`.
- **AVL merge:** re-encode all successfully fetched feeds into a single GTFS-RT
  VehiclePositions message served at `GET /avl`, with entity ids prefixed by feed
  name so they stay unique across feeds (both upstream feeds number from `0`), and
  the header timestamp set to the newest of the inputs. This is what lets one
  TransitClock agency consume two upstream feeds, since
  `transitclock.avl.feedUrl` is singular.
- Activity gate: skip the tick when no **`/api/*`** client request has arrived in
  the last 5 minutes. It must not key on `/avl` traffic — TransitClock polls that
  continuously and would otherwise defeat the gate.
- Rate-limit governor: a process-wide token bucket at 3.5 req/min in front of
  every upstream call. When no token is available, skip the feed and serve the
  existing cache marked `stale: true` rather than issuing a request that will
  `429`. Also pause the poller while the static merge runs.
- Feed list as configuration, not code — `rapid-rail-kl` may begin returning 200
  at any time, and myBAS feeds may be added.
- Sanitisation, one function per rule: staleness (>5 min), future timestamps
  (>2 min), `0,0` and out-of-bounds coordinates, bearing-unknown-at-rest,
  duplicate `trip_id` resolution.
- Counters for every drop reason, plus governor skips and `429` counts, exposed at
  `/api/feeds`.
- **Prediction adapter:** call TransitClock's `GET /command/predictions?s=<stopId>&numPreds=6`
  (and `predictionsByLoc` for nearest stops), holding its minted API key
  server-side only.
- **Scheduled / headway fallback** from the in-memory maps built in Phase 1:
  headway windows for rapid-bus-kl, real scheduled departures for mrtfeeder,
  permanent `scheduled` rows for rail. Merged output sorts live rows first.
- `/api/stops/:id/arrivals` with provenance and age on every row.
- `429` handling with exponential backoff, serving stale cache rather than
  failing.

**Tests (written first, against Phase 0 fixtures with a frozen clock)**

- **AVL merge:** two fixture feeds merge into one `FeedMessage` whose entity ids
  are unique across both inputs; the header timestamp is the newest of the two;
  one feed failing yields the other's vehicles rather than an empty feed.
- **Adapter:** a stubbed TransitClock returning predictions yields `live` rows
  with correct provenance and `ageSec`; a stub returning nothing yields the
  fallback rows.
- Headway-based rapid-bus-kl stop with no live vehicle returns `provenance:
  "scheduled_headway"`, `etaSec: null`, and the window — **never a fabricated
  minute**.
- Schedule-based mrtfeeder stop with no live vehicle returns real scheduled
  departure times, not a headway window.
- Rail stop always returns `provenance: "scheduled"`, whatever else is live.
- Trip outside its frequency window is omitted entirely.
- Live rows sort above scheduled rows; dedupe by route + direction keeps the
  soonest.
- Every sanitisation rule has a failing-then-passing test, including Null Island.
- Every returned row carries a non-null `provenance`.
- Governor: with a fake clock, more than 3.5 upstream calls in a minute results in
  skipped ticks and `stale: true` on served payloads, never a request that would
  `429`.
- Activity gate: with no `/api/*` requests for 5 minutes, zero upstream calls are
  made **even while `/avl` is being polled continuously**; one `/api/*` request
  resumes polling on the next tick.
- A `429` from a stubbed upstream triggers per-feed backoff while the other feed
  keeps polling normally.
- TransitClock unreachable → `/api/stops/:id/arrivals` degrades to fallback rows
  and reports the outage at `/api/feeds`, rather than erroring.

**Acceptance criteria**

- The full TransitClock stack runs against the **merged** two-feed archive, and
  predictions from both `rapid-bus-kl` and `rapid-bus-mrtfeeder` routes appear
  under the single agency.
- Against a peak-hour fixture, `/api/stops/:id/arrivals` for a stop on a served
  route returns at least one `live` row with a plausible ETA.
- Against a late-night fixture, the same stop returns fallback rows
  (`scheduled_headway` for rapid-bus-kl, `scheduled` for mrtfeeder) and no
  fabricated ETAs.
- Upstream traffic measured over 10 minutes with one active client is
  **≤ 2 req/min** for two feeds at the 60 s interval, and **zero `429`
  responses** are recorded at `/api/feeds`. Against a flat 4 req/min ceiling
  this is a 2× margin, not a budget that exactly fits.
- With no `/api/*` traffic for 5+ minutes, upstream requests drop to zero and
  resume within one tick of the next client request — while TransitClock's `/avl`
  polling continues unaffected.
- Killing the network mid-run leaves the API serving the last good cache with a
  visible age, not an error.
- Stopping the TransitClock container leaves the API serving scheduled/headway
  fallback rows and reporting the outage, not returning 500s.

**Verification this phase needs that tests cannot provide:** re-run the Phase 0
accuracy check, now against the *merged* agency and through our adapter rather
than against TransitClock directly. Stand at a stop, compare predicted against
actual arrival, at a peak hour and a quiet hour. Record the error distribution in
the README so the accuracy claim stays evidence-based. If accuracy is materially
worse than the single-feed spike, that is the signal to fall back to Plan B.

---

## Phase 3 — Front-end MVP

**Tasks**

- Vite + React + TypeScript + Tailwind scaffold, mobile-first, three screens:
  favourites home, search, stop detail.
- TanStack Query for `/api/stops/:id/arrivals` with `refetchInterval: 30_000` and
  `refetchIntervalInBackground: false`.
- Favourites as a `stop_id` array in `localStorage` behind a React context.
- Search with debounced input, plus optional "near me" via Geolocation.
- Countdown that ticks the *display* locally each second from the fetched
  `etaSec` snapshot — never refetching per second.
- Provenance badges: visually distinct treatments for `live`, `scheduled`,
  `scheduled_headway`, plus a data-age indicator.
- Route badges using upstream `route_color` / `route_text_color`, with a
  contrast-checked fallback when the upstream pair is illegible.
- Headway rows render "every 30 min, 06:00–19:30" — no countdown.
- `aria-live` discipline on countdowns: no per-second announcements.
- CC BY 4.0 attribution to data.gov.my visible in the UI, not just the repo.

**Design gate.** Before writing UI code, establish the visual world via the
impeccable `new-work` flow and record it in `DESIGN.md`. `PRODUCT.md` holds
product truth only; the binding constraints for that flow are Operate mode,
sunlight legibility, one-handed use, and provenance badges distinguishable at a
glance. This is a deliberate step, not a formality — the whole product promise is
"honest at a glance", which is a visual-design problem as much as a data one.

**Tests (written first)**

- Countdown derives from `etaSec` without issuing a network request per tick.
- A `scheduled_headway` row renders a window and never a minute value.
- Every arrival row renders a provenance badge.
- Removing a favourite updates `localStorage` and the home screen together.
- Polling pauses when the document is hidden.

**Acceptance criteria**

- On a 360×640 viewport the home screen shows pinned stops and countdowns without
  horizontal scrolling, and the primary answer is readable without a tap.
- Add and remove favourites works and survives a reload.
- Attribution is visible.

**Status 2026-12-18: front-end MVP built; Phase 2 accuracy gate still open.**

Landed in `src/web`: Vite + React 19 + TypeScript + Tailwind 4 scaffold, Overpass
self-hosted, hash routing across favourites home (stop cards with inline
arrivals), search and stop detail; TanStack Query arrivals with 30 s polling
paused while hidden; `localStorage` favourites behind a React context; countdown
that ticks locally from the fetched `etaSec` snapshot; provenance plates and
route-colour contrast fallback; attribution footer. Design gate satisfied via
the impeccable flow: the Stop Pole brief is committed at
`.impeccable/surfaces/src-web.md`, the finish review returned `ship` on its fix
round, and `DESIGN.md` plus `.impeccable/design.json` record the built system.
"Near me" was dropped by the locked v1 search-only decision. The Hono server
does not serve `dist/` yet — dev runs two processes (`npm run dev` and
`npm run dev:web`); production serving stays in Phase 6. Verified 2026-12-18:
107 tests passing (25 new web tests covering every listed Phase 3 test),
`tsc --noEmit`, ESLint, `vite build`, and 360×640 / 390×844 / 1280×900 captures
with zero horizontal overflow.

---

## Phase 4 — PWA and offline

**Tasks**

- `vite-plugin-pwa`: manifest, Workbox service worker, precached app shell.
- Runtime stale-while-revalidate cache for `/api/stops/:id/arrivals` and
  `/api/stops?q=`.
- Offline rendering: cached arrivals with age computed from cached `serverTime`.
- Demote rows older than ~10 minutes to a distinct "last known" treatment, so a
  countdown never ticks confidently against stale data.
- Honest offline state, not a blank screen and not a spinner.
- Surface the holiday limitation somewhere unobtrusive (about/settings), and
  state it per-feed: mrtfeeder honours `calendar_dates.txt` exceptions,
  rapid-bus-kl does not and will show weekday service on a Malaysian public
  holiday.
- Install prompt guidance for iOS (Share → Add to Home Screen) and Android.

**Tests**

- With the network disabled, the app renders the shell and cached arrivals with
  an age badge.
- Rows past the staleness threshold switch to the "last known" treatment.

**Acceptance criteria**

- Installable on Android and iOS from the deployed URL.
- Aeroplane mode: the app opens instantly and shows pinned stops with aged data.
- Lighthouse PWA and accessibility audits pass.

**Status 2026-12-18: PWA and offline implemented; deployed install and Lighthouse acceptance still open.**

Landed: `vite-plugin-pwa` manifest and Workbox service worker with a precached
app shell and stale-while-revalidate caches for `/api/stops/:id/arrivals` and
`/api/stops?q=`; PWA icons under `public/icons/` (paper ground, ink metro
roundel with bus cab and two-sleeper track bar, maskable safe-zone checked); an
offline notice strip below the header on
the arrivals screens (`OFFLINE` plate + "Showing last known arrivals."), driven
by browser offline state plus a no-store `/api/health` reachability probe so a
connected device on a dead link is covered; arrival age derived from the cached
`serverTime` rather than fetch time; rows at ≥10 minutes demoted to a `LAST
KNOWN` plate with "Last known N min ago" replacing countdowns/windows (no timer
role, no duplicated row age); `#/about` with the per-feed holiday limitation,
iOS/Android install steps, offline/data explanation and attribution, linked from
the footer with a 40px tap target. Verified 2026-12-18: 119 tests passing (12 new
web tests), `tsc --noEmit`, ESLint, `vite build` generating
`dist/manifest.webmanifest` and `dist/sw.js`, and a local production build served
offline against a stubbed API showing the cached shell, cached arrivals, offline
strip and last-known rows with zero extra API hits; impeccable finish review
fixes applied (unreachable probe, scoped strip, footer tap target, design-system
record). Open: install from the deployed URL (needs Phase 6 HTTPS / domain and
same-origin serving of `dist/`) and Lighthouse PWA/accessibility audits.

---

## Phase 5 — Error handling, resilience and hardening

**Tasks**

- Upstream failure modes: 404 on a configured feed, 500, timeout, malformed
  protobuf, truncated zip. Each isolated per feed, each logged, none fatal.
- **TransitClock failure modes:** Core down, Tomcat down, Postgres down, API key
  invalid, predictions endpoint returning 500. Each must degrade to the
  scheduled/headway fallback and be reported at `/api/feeds`.
- **Container supervision:** restart policy and healthchecks for `db`, `core` and
  `tomcat`, plus startup ordering — Core must not start before Postgres is
  healthy, and our adapter must tolerate TransitClock being briefly unavailable
  during a restart.
- `429` backoff verified against the real API.
- Host health checks and graceful shutdown that stops the poll loop cleanly.
- Structured logging with feed name and drop-reason counters.
- Decide TransitClock state persistence (attached volume vs boot-time re-import) —
  open question 6 in `docs/ARCHITECTURE.md`.
- Basic abuse protection on the public API, since the URL will be shared:
  per-IP request throttling so one curious visitor cannot exhaust the shared
  upstream budget for everyone else. TransitClock's Tomcat must **not** be
  publicly reachable — only our Node service exposes a port.

**Acceptance criteria**

- Blocking one feed's domain leaves the other feed serving normally.
- The service restarts and reaches healthy without manual intervention.
- A failed daily import keeps serving the previous day's data and reports the
  failure at `/api/feeds` and `/api/meta`.

**Status 2026-12-19: resilience and hardening implemented; daily-import failure reporting deferred to Phase 6.**

Landed: JSON-lines stdout logging (`src/server/log.ts`) with feed names and
per-rule drop counters on every poll, warning on failures/governor skips and no
idle-gate noise; `fetchUpstreamBytes` with a 10s timeout and `UpstreamHttpError`,
per-feed 429 exponential backoff (Retry-After when present, else 60→120→240s
capped at 300s) with per-feed `rateLimited`/`backoffUntil` exposed at `/api/feeds`;
404/500/timeout/malformed-protobuf/truncated-protobuf failures isolated per feed
and none fatal; static merge download timeout (30s), per-feed error naming with
preserved causes, and staged publish leaving the previous archive byte-identical
on any feed failure; TransitClock client 2s timeout, 3-failure → 30s circuit
breaker and a `transitclock` status block in `/api/feeds` (`configured`,
`lastSuccessAt`, `lastFailureAt`, `lastError`, `consecutiveFailures`,
`circuitOpenUntil`); per-IP API token bucket on `/api/*` at 60 req/min with burst
15, `/avl` exempt, 429 JSON + `Retry-After`, opt-in `TRUST_PROXY=1` for
`X-Forwarded-For`; a tested non-overlapping poll loop with stop-awaiting-in-flight
and SIGTERM/SIGINT graceful shutdown (30s hard-exit fallback); Tomcat HTTP
healthcheck added in the sibling `transitclock-spike` compose (db/core already had
restart policies, healthchecks, `service_healthy` ordering and localhost-only
ports). Open question 6 decided: keep the attached Postgres volume, with daily
re-import refreshing data and total volume loss recoverable by re-import.

Verified 2026-12-19: 192 tests passing, `tsc --noEmit`, ESLint and Prettier clean;
live against the local stack: JSON poll/startup/shutdown logs and `/api/feeds`
fields; stopping Tomcat gave scheduled/headway fallback, opened the circuit after
three failures (fourth call skipped), then recovered to a `live` row after restart
and cooldown; restarting Core produced an HTTP 400 failure reported at
`/api/feeds` with fallback rows, then recovered; throttling allowed 15 requests
from one IP then returned 429 + `Retry-After`, left another IP untouched and
`/avl` unthrottled after 20 calls; SIGTERM logged shutdown and exited 0; a real
upstream burst returned 200×6 then 429×3 with `Retry-After: 60`/`54` (matching the
header parser; poller backoff proven by stubbed-429 tests). Open: the daily-import
failure report at `/api/feeds` and `/api/meta` is deferred to Phase 6 with the
import wiring (no scheduler exists yet); live domain-blocking of one upstream feed
was not performed (isolation covered by stubbed failure tests); the first
TransitClock call after a Tomcat/Core restart can exceed the 2s timeout and falls
back until the next call.

---

## Phase 6 — Deploy

**Status 2026-12-20: application layer deployed to Azure App Service with `LIVE_ENABLED=0` (scheduled/headway only, no TransitClock); the TransitClock stack, daily re-import, semantic health monitoring and remaining acceptance criteria are still open.**

Landed: the Node app serves both `dist/` and `/api/*` from one origin; pushing
to `main` triggers `.github/workflows/main_rapid-arrivals.yml`, which installs,
builds, tests, runs `npm run merge -- --download` to create `.deploy/gtfs.zip`
and deploys the artifact to Azure App Service. `LIVE_ENABLED=0` disables the
60 s poller and all live predictions, so `/avl` returns 503 and arrivals are
scheduled/headway rows only. Open: the compose-capable host with Postgres 17,
Core JVM and Tomcat (prerequisite P2, still unselected); building the pinned
TransitClock image; committing `.deploy/conf/*.xml`; the scheduled daily
merge-and-reimport at 04:00 MYT and its failure report at `/api/feeds` and
`/api/meta`; semantic health monitoring; the custom domain (prerequisite P4);
the full-stack reboot, Postgres-recovery and Core-kill checks; and the
deployed install over mobile data.

**Tasks**

- Provision a compose-capable Docker host in or near Singapore (prerequisite P2)
  running the full stack: `db` (Postgres 17), `core` (TransitClock JVM), `tomcat`
  (TransitClock API), and our Node app. Only the Node app is publicly reachable;
  it serves both `/api/*` and the built front end from one origin. Postgres stays
  bound to `127.0.0.1` as the shipped compose already does.
- **Build the TransitClock image in CI, not on the host.** Maven multi-stage build
  from a **pinned commit SHA** (the repo has zero tags and zero releases), pushed
  to our own registry. Record the SHA and build inputs in the repo so the image is
  reproducible. Do **not** pull the third-party fork images on Docker Hub
  (`otrro/*`, `wkulesza/*`) — unvetted network services are a supply-chain risk
  for no saving.
- **Commit `.deploy/conf/transitclockConfig.xml` and `postgres_hibernate.cfg.xml`
  to our repo.** Upstream gitignores them, so we own them outright and they are
  the easiest thing in the project to lose.
- **Host sizing from the Phase 0 measurement, not a guess.** Four processes
  including a JVM and Postgres; assume ≥2 GB RAM as a planning figure and confirm
  it. Attach a volume for Postgres, or accept boot-time re-import (open question 6).
- Edit the shipped compose defaults for our deployment: `agencyId` (pinned to `1`)
  and the per-agency DB name (pinned to `wmata`) must both change.
- **TLS and domain** (prerequisite P4): a reverse proxy terminating HTTPS with a
  Let's Encrypt cert, since a PWA will not install over plain HTTP and a VPS has no
  free managed hostname.
- Two secrets in the environment, never committed, never sent to the browser: our
  own admin secret for `/api/admin/reimport`, and the TransitClock API key minted
  by its `CreateAPIKey` tool. There is no data.gov.my key to configure — that API
  has no token system.
- Scheduled daily static merge-and-reimport at 04:00 MYT (upstream's
  recommendation), plus the guarded manual re-import route. This is a correctness
  requirement: mrtfeeder's calendar windows expire mid-January 2027.
- **Semantic health monitoring, not liveness.** Alert when predictions or accepted
  AVL reports fall to zero while vehicles are known to be running — TransitClock
  can be fully "up" and silently predicting nothing. Add log rotation and disk
  alerts; the JVM, Tomcat and Core are chatty.
- **Backup what is irreplaceable, skip what is regenerable.** Back up
  `.deploy/conf/`, `.env` and the pinned SHA. Do *not* build a Postgres backup
  regime: the database is entirely derived from public feeds, so total-loss
  recovery is re-run quickstart → re-import GTFS → re-mint key. The only real loss
  is TransitClock's accumulated historical averages, which rebuild themselves.
- CI: lint, typecheck, test, build; deploy on push to the default branch. Keep the
  previous TransitClock image tag so rollback is a redeploy. **Do not vendor its
  source** (GPL-3.0 hygiene, open question 13).

**Acceptance criteria**

- Installed on a phone over mobile data, at an actual bus stop, the app answers
  the question. That is the whole test.
- Rebooting the host brings the whole stack back to healthy without manual
  intervention, including the TransitClock import.
- Destroying the Postgres volume and running the documented recovery path
  restores service — proving the "database is regenerable" claim rather than
  assuming it.
- Killing the `core` container causes the Node API to fall back to scheduled rows
  and report the outage, while the alert on zero predictions fires.

---

## Explicitly out of scope for the MVP

Named so they are not accidentally built:

- Live maps of any kind (Leaflet/MapLibre cut by decision; the API already
  returns `lat`/`lon`, so this is additive later).
- Push notifications, VAPID, notification permissions.
- Accounts, sign-in, user database, cross-device favourites sync.
- Live rail — impossible upstream, not a choice.
- Service-disruption alerts — no ServiceAlerts feed exists.
- Crowding/occupancy — the field does not exist in the payload.
- Public-holiday-aware service for `rapid-bus-kl` — it ships no
  `calendar_dates.txt`, so this is unfixable upstream. mrtfeeder's exceptions
  *are* honoured, since it does ship that file.
- myBAS cities outside Klang Valley, and Penang Rapid bus. The feed config should
  nonetheless model "multiple feeds per city" from day one, because Seremban needs
  two feeds (`mybas-seremban-a` and `-b`) and that must not become a refactor.
- Trip planning / routing between stops. This app answers "when", not "how do I
  get there".
- i18n. Stop names arrive as uppercase Malay; UI copy is English.

---

## Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| **TransitClock's predictions are poor on this dataset** — 48% missing headsigns on one feed, two differently-shaped feeds merged into one agency, mostly headway-based trips, sparse late-night coverage | **High** | This is now the top risk, and it is why the Phase 0 spike is a gate rather than a task: measure predicted-versus-actual against real buses before writing any front end. If accuracy is unacceptable, fall back to Plan B in `docs/ARCHITECTURE.md` §6. Provenance and age stay visible either way, so a wrong number is at least labelled an estimate. |
| **TransitClock does not handle frequency-based trips** (`exact_times = 0` on 2,116 of 2,119 rapid-bus-kl trips) | **High** | It has frequency-aware code paths, but this is untested here — open item 11. The spike must specifically check a rapid-bus-kl stop. Our own headway-window fallback covers the no-live-vehicle case regardless, so the exposure is limited to live-vehicle prediction quality on those trips. |
| **TransitClock is dormant — last commit 2026-05-01, zero tags, zero releases** | **High** | Verified via the GitHub API: 206 commits in the trailing 52 weeks but **0 in the last 12**, across only 3 nonzero weeks; 11 open issues; not archived. Consequences we accept: pin a commit SHA (there is no version to pin to), build our own image (no official one is published), and **fix any bug ourselves in Java** — there is no upstream to escalate to. Dormant is not broken: it runs in production at agencies and its stack (Java 21, Postgres 17) is current. If the Phase 0 spike shows poor accuracy, the combination of dormant-upstream plus hard-problem is the trigger to switch to Plan B rather than persevere. |
| **No official container image; Docker Hub has only unvetted third-party forks** | Medium | Build from source in CI at a pinned SHA and push to our own registry. Never pull `otrro/*` or `wkulesza/*` — running an unaudited image as a network service is a supply-chain risk for no saving. Cache the built image, because a from-source Maven rebuild may stop working years later as dependencies drift. |
| **Operating cost: four processes** (Postgres 17, Core JVM, Tomcat, Node) plus a Java build pipeline, for a personal app | **Medium-High** | Real and accepted. Mitigations: compose-native VPS instead of fighting Fly.io's one-container model; the database is regenerable so no backup regime is needed; measure RAM in the spike and size from data. If it proves too heavy, the fallback order is: drop Tomcat's webapp WAR (we only need the API), then reconsider Plan B. |
| **TransitClock reports healthy while predicting nothing** | **Medium-High** | Its failure mode is silent: AVL matching can fail with every container up and every process check green. Monitoring must be semantic — alert on predictions-per-window and accepted-AVL-per-window falling to zero while vehicles are known to be running, not on container liveness. |
| **Upstream gitignores the config we depend on** (`.deploy/conf/*.xml`) | Medium | Commit those files to our repo and treat them as the only irreplaceable state in the system, alongside `.env` and the pinned SHA. |
| Buses are sparse outside peak hours (22 vehicles at 23:30), so the app looks empty exactly when it is used | **High** | The headway-window and scheduled fallbacks — a decision already made — so there is always an honest answer. Late-night fixtures captured in Phase 0 and tested in Phase 2. |
| Rate limit is hit and the app silently degrades | **Medium-High** | There is **no token that raises the 4 req/min ceiling**, so there is no escape hatch if traffic grows. Mitigations: 60 s polling costs 2.0 of 4 req/min (a 2× margin, not an exact fit); an idle gate takes that to 0 when nobody is using the app; a 3.5 req/min governor refuses to issue a request that would `429` and serves stale cache marked `stale: true` instead; per-feed `429` backoff; counters at `/api/feeds` make degradation observable rather than silent. Adding a 4th realtime feed is not possible at 60 s without lengthening the interval. |
| **mrtfeeder's calendar expires mid-January 2027** and its arrivals silently go dark | Medium | Daily re-import is a correctness requirement, not housekeeping. Phase 1 tests assert an explicit "no scheduled service" state when no service day matches today, so expiry is loud rather than silent. |
| **The merge breaks if upstream ever introduces an ID collision** between the two feeds | Medium | Zero overlap verified 2026-12-08 and asserted as a test on every import, so a future collision fails the build instead of silently overwriting rows. Fallback is two TransitClock agencies — roughly double the ops. |
| `rapid-rail-kl` stays 404 indefinitely and rail never becomes live | Medium | Accepted, and independently corroborated: the third-party Malaysia Transit API, which also aggregates operator feeds, derives rail from timetables too. Nobody has live Rapid Rail positions. Rail is schedule-only by design with a permanent badge. Feed list is config, so switching it on later is a config edit. |
| Some reported positions are stale last-known fixes (the implausible 100 mrtfeeder vehicles at 23:30) | Medium | 5-minute staleness filter, per-rule drop counters at `/api/feeds`, observable rather than silent. |
| Shared URL leads to enough visitors that the single in-memory cache and one process struggle | Low | At "me plus a few people" this is not a real load. If it ever becomes one, the poller must become a singleton and the cache move to Redis — noted in `docs/ARCHITECTURE.md`, not built now. |
| Upstream changes shape without notice | Low-Medium | Raised from Low: the two archives *already* differ from each other, so schema drift is demonstrably normal here. Fixtures are committed and every normalisation rule has a test, so a change breaks tests rather than production. `/api/feeds` surfaces per-feed health. |
| GPL-3.0 obligations on TransitClock | Low | Self-hosting triggers no source-distribution duty (GPL-3.0 has no network clause). Keep it as a separate program reached over HTTP, do not vendor its source, preserve its notices. Only modifying *and distributing* it would create an obligation. |
| Holiday behaviour differs per feed and confuses users | Low | Documented per-feed in the UI (Phase 4) and README. Unfixable upstream for rapid-bus-kl. |

---

## Suggested build order and why

Phase 0 → 1 → 2 is deliberately backend-first, and Phase 0 is deliberately a
**gate**. Arrival prediction is where this project either works or does not, and
it is testable without any UI at all — a curl against `/api/stops/:id/arrivals`
shows the truth. Building screens first would produce something that looks
finished while resting on unverified predictions, which is the worst possible
state for an app whose entire promise is honesty about data quality.

Choosing TheTransitClock moved the risk rather than removing it. The hard logic
is now someone else's well-tested code, which is a genuine win — but "does it
work on *this* dataset" is unanswerable from documentation, and an independent
team building on the same feed gave up on ETAs entirely. So the spike measures
accuracy against real buses before anything else is built. If it passes, the
remaining work is mostly plumbing. If it fails, Plan B is already written down.

Phase 3 → 4 → 5 → 6 then turns a proven engine into a product. Each phase ends in
something checkable, and none of them requires rework of the phase before.
