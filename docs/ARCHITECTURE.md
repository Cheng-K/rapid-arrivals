# Architecture

Planning document. Nothing here is implemented yet. All API facts below were
verified by probing `api.data.gov.my` directly on **2026-12-07** (Sunday, ~23:30
Malaysia time). They are observations, not documentation quotes, and should be
re-verified before implementation because the upstream feed list is expected to
change.

---

## 1. Verified API ground truth

### Endpoints

```
GET https://api.data.gov.my/gtfs-realtime/vehicle-position/<agency>/
GET https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana/?category=<category>
GET https://api.data.gov.my/gtfs-static/<agency>/
GET https://api.data.gov.my/gtfs-static/prasarana/?category=<category>
```

**The trailing slash is mandatory.** Without it the API returns `301` to the
slashed path. `curl` without `-L`, or a `fetch` that does not follow redirects
into an opaque response, silently yields a zero-byte body. Always send the
slashed form.

`<category>` values: `rapid-bus-kl`, `rapid-bus-mrtfeeder`, `rapid-bus-penang`,
`rapid-rail-kl` (static only — see below).

### Feed status measured live

| Feed | HTTP | Live vehicles at 23:30 MYT |
| --- | --- | --- |
| `prasarana?category=rapid-bus-kl` | 200 | 22 |
| `prasarana?category=rapid-bus-mrtfeeder` | 200 | 100 |
| `prasarana?category=rapid-bus-penang` | 200 | 40 |
| `prasarana?category=rapid-rail-kl` | **404** | — |
| `ktmb` | 200 | 1 |
| `mybas-johor` | 200 | 37 |
| `mybas-kuala-terengganu` | 200 | 1 |

The 404 on `rapid-rail-kl` is the single most consequential fact in this
project: **LRT, MRT and Monorail have no realtime feed.** The official docs say
`rapid-rail-kl` has no stable realtime feed; the endpoint does not merely
degrade, it is absent.

**Rail static re-verified 2026-12-20.** `gtfs-static/prasarana/?category=rapid-rail-kl`
returns `302` → S3 `prasarana/gtfs_rapid_rail_kl.zip` (80,964 B, Last-Modified
2026-12-19). It carries 8 routes (AGL/KJL/SPL/SAL LRT, KGL/PYL MRT, MRL Monorail,
BRT Sunway), 48 trips, 187 stops, 1,122 `stop_times` rows and 106 `frequencies`
rows, with no `calendar_dates.txt` and `calendar.txt` ending `20261231`. Rail
times use single-digit hours (`6:00:00`). The realtime endpoint still returns
**404**.

The 100 vehicles reported for `mrtfeeder` at 23:30 local is implausible for that
hour. Treat it as evidence that the feed includes last-known positions for
vehicles that are no longer moving, and filter on `timestamp` age (see §7).

### Response characteristics

| Property | Value |
| --- | --- |
| Realtime `content-type` | `application/octet-stream` (protobuf, not JSON) |
| Realtime `content-disposition` | `attachment; filename=vehicle-position-prasarana.proto` |
| `access-control-allow-origin` | `*` — browsers can call it directly |
| Realtime body size | 2.4 KB (rapid-bus-kl), 8 KB (mrtfeeder) |
| Static response | `302` → public S3 bucket, then the zip |
| Static redirect target | `https://openapi-malaysia-transport.s3.ap-southeast-1.amazonaws.com/prasarana/gtfs_rapid_bus_kl.zip` |
| CDN | Cloudflare, served from a Singapore PoP (`cf-ray: ...-SIN`) |
| Realtime refresh | every 30 seconds |

CORS being open means a backend is *optional*. It was chosen anyway — see §3.

### Rate limit

**4 requests per minute. There is no token and no way to raise it.**

| API family | Limit |
| --- | --- |
| Data Catalogue | 4 req/min |
| OpenDOSM | 4 req/min |
| Weather | 4 req/min |
| GTFS Static | 4 req/min |
| GTFS Realtime | 4 req/min |

Source: `https://developer.data.gov.my/rate-limit`, fetched directly on
2026-12-07. The page states flat limits with **no mention of tokens, API keys,
an `Authorization` header, registration, or any authenticated tier**. Exceeding
the limit returns `429 Too Many Requests`.

> **Correction of an earlier draft.** A previous revision of this document
> claimed 10 req/min was available with a free token. That was wrong. It came
> from a search-engine summary of the rate-limit page that invented an
> authenticated column; the page itself has no such column. Verified two ways:
> the page text, and sending `Authorization: BEARER <dummy>` to the realtime
> endpoint, which returns `200` — the header is ignored, not validated. There is
> no signup to do.

**Empirical burst test** (9 back-to-back requests to `rapid-bus-kl`, 2026-12-07):

```
req 1-6   http=200   (all within ~3 s)
req 7-9   http=429
```

So the limiter behaves like a token bucket: a short burst of roughly 6 succeeds,
then `429`. Sustained throughput is still 4 req/min. The burst is useful for
absorbing an occasional retry but must not be budgeted against — a design that
relies on bursting will `429` within a minute.

Whether the 4 req/min is per-family or per-IP across all families is **not
stated**. The page's per-family table suggests separate budgets, but that is an
inference. §3 therefore keeps total traffic low enough that the distinction does
not matter, and pauses the realtime poller during the daily static import so the
two can never compete.

### Static archive contents — both MVP feeds

> **Correction of an earlier draft.** This section originally documented only
> `rapid-bus-kl` and generalised from it — claiming "no `calendar_dates.txt` in
> any archive", "no `shape_dist_traveled` column", and "no `stop_code`". Those
> claims are **false**. They hold for `rapid-bus-kl` but not for
> `rapid-bus-mrtfeeder`. Both archives were downloaded and diffed on
> 2026-12-08; the differences are not cosmetic and are tabulated below.

| File | `rapid-bus-kl` | `rapid-bus-mrtfeeder` |
| --- | --- | --- |
| Zipped size | 1,702,723 B | 2,024,357 B |
| `agency.txt` | 1 row | 1 row |
| `calendar.txt` | 2 rows | 2 rows |
| `calendar_dates.txt` | **absent** | **present, 7 rows** |
| `routes.txt` | 139 rows | 91 rows |
| `stops.txt` | 4,109 rows | 2,119 rows |
| `trips.txt` | 2,119 rows | 6,291 rows |
| `stop_times.txt` | 88,972 rows | **175,812 rows** |
| `frequencies.txt` | **present, 2,116 rows** | **absent** |
| `shapes.txt` | 69,435 rows | present |

Sample rows (`rapid-bus-kl`):

```
agency.txt     rapidkl,Rapid KL,http://www.myrapid.com.my,Asia/Kuala_Lumpur,60378852585,en
calendar.txt   weekday,1,1,1,1,1,0,0,20200401,20270331
               weekend,0,0,0,0,0,1,1,20200401,20270331
routes.txt     B1000,rapidkl,SUNWAY LINE,BRT USJ 7 - BRT Setia Jaya,3,21618C,FFFFFF
stops.txt      1005840,STESEN BRT SETIA JAYA,BRT LALUAN SUNWAY,3.082856,101.612238
trips.txt      S1040,weekday,weekday_S1040_S104002_0,S104002,,0
stop_times.txt weekday_B1000_B100001_0,06:15:00,06:15:00,1005840,1,
frequencies.txt weekday_S1040_S104002_0,06:00:00,19:30:00,1800,0
shapes.txt     U222002,3.228029547,101.745625356,1
```

### Schema variance between the static feeds

**The static archives do not share a schema.** Every parser must be header-driven,
never positional — note that `trips.txt` even reorders its columns.

| File | `rapid-bus-kl` header | `rapid-bus-mrtfeeder` header |
| --- | --- | --- |
| `agency.txt` | `agency_id,agency_name,agency_url,agency_timezone,agency_phone,agency_lang` | `agency_name,agency_url,agency_timezone,agency_phone,agency_lang` — **no `agency_id`** |
| `routes.txt` | `route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color` | `route_id,agency_id,route_short_name,route_long_name,route_type` — **no colour columns** |
| `stops.txt` | `stop_id,stop_name,stop_desc,stop_lat,stop_lon` | `stop_id,stop_code,stop_name,stop_lat,stop_lon` — **`stop_code` not `stop_desc`** |
| `trips.txt` | `route_id,service_id,trip_id,shape_id,trip_headsign,direction_id` | `route_id,service_id,trip_id,trip_headsign,direction_id,shape_id` — **reordered** |
| `shapes.txt` | `shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence` | adds **`shape_dist_traveled`** |
| `stop_times.txt` | `trip_id,arrival_time,departure_time,stop_id,stop_sequence,stop_headsign` | adds **`shape_dist_traveled`** |

`rapid-rail-kl` keeps the canonical columns but adds extra ones that are dropped
(`route_desc`, `category`, `status`; `category`, `geometry`, `isOKU`, `search` in
stops; `route_id`, `direction_id` in `stop_times`). It has `agency_id=rapidrail`,
real route colours and short names, no `stop_code`/`stop_desc`, no
`shape_dist_traveled` in shapes or `stop_times`, no `calendar_dates.txt`, and 106
`frequencies.txt` rows without an `exact_times` column. Its `calendar.txt` ends
`20261231`, and its times use single-digit hours (`6:00:00`). The zip also
carries `__MACOSX/._*` AppleDouble entries that must be skipped before CSV
parsing.

Consequences, each of which changes the design:

- **`shape_dist_traveled` is present for mrtfeeder and absent for rapid-bus-kl.**
  So along-shape distance must be *computed* for one feed and *read* for the
  other. Any importer that assumes one or the other is wrong half the time.
- **`route_color` / `route_text_color` exist only for rapid-bus-kl.** mrtfeeder
  has no upstream colours, so route badges need a fallback palette. The earlier
  plan's "use upstream `route_color` rather than inventing a palette" is only
  half-true.
- **mrtfeeder puts the route name in `route_long_name`, not `route_short_name`**
  (`route_short_name` is empty; `route_long_name` holds `T117`). Display logic
  cannot assume one column.
- **`stops.txt` has `stop_desc` for one feed and `stop_code` for the other.**
  Search cannot rely on a single "secondary text" column. mrtfeeder's
  `stop_code` is a real, human-meaningful identifier (`PJ785`, `PJ786` — Petaling
  Jaya codes) and is worth surfacing in search results and stop detail. Neither
  feed has `parent_station` or `location_type`, so there is still no station
  grouping or platform modelling — a stop remains a single point.
- **`trip_headsign` is populated for mrtfeeder (0% empty) but only 52% populated
  for rapid-bus-kl** (1,019 of 2,119 trips empty). So headsign derivation from
  first/last stop names is needed for roughly half of rapid-bus-kl trips and for
  none of mrtfeeder's. Prefer the upstream value when present and derive only as
  a fallback — deriving unconditionally would discard good data.
- **mrtfeeder has `calendar_dates.txt`; rapid-bus-kl and rail do not.** The 7
  rows are `exception_type = 2` (service *removed*) for dates including
  2026-12-25 and 2027-01-01. So holiday exceptions are modelled for mrtfeeder and
  not for the other feeds. The honest statement is *per-feed*, not global:
  rapid-bus-kl and rail will show weekday service on a public holiday; mrtfeeder
  will correctly show none where an exception exists.
- **The bus feeds are on opposite sides of the schedule/frequency split.**
  rapid-bus-kl is headway-based (`frequencies.txt` with `exact_times = 0` on
  2,116 of 2,119 trips), so its `stop_times` are a travel-time *template* whose
  absolute offset is not authoritative. mrtfeeder has **no `frequencies.txt`**
  and 175,812 `stop_times` rows across 6,291 trips — it is genuinely
  schedule-based. All 48 rail trips also use `frequencies.txt` headway windows,
  so rail joins rapid-bus-kl on the headway side. **So the no-live-data fallback
  must differ per feed:** a headway window ("every 30 min, 06:00–19:30") for
  rapid-bus-kl and rail, and real scheduled departure times for mrtfeeder.
- **mrtfeeder's `calendar.txt` is narrowly time-boxed** — services
  `26103001` (2026-12-08 → 2027-01-15) and `26103003` (2026-12-12 →
  2027-01-10) — versus rapid-bus-kl's 2020-04-01 → 2027-03-31. **mrtfeeder data
  expires in mid-January 2027.** If the static import is not refreshed, mrtfeeder
  arrivals silently go dark while rapid-bus-kl keeps working. This makes the
  daily re-import a correctness requirement, not housekeeping, and makes
  "no service days match today" a state the app must detect and report.
- **ID namespaces do not collide.** Verified by set intersection across the two
  bus archives (2026-12-08): `route_id` 139 vs 91, overlap **0**; `stop_id` 4,109
  vs 2,119, overlap **0**; `trip_id` 2,119 vs 6,291, overlap **0**; `shape_id` 173
  vs 92, overlap **0**. Rail was checked against both fixtures on 2026-12-20:
  `route_id` 8, `stop_id` 187, `trip_id` 48, `shape_id` 16, overlap **0** each.
  This is what makes merging all three static feeds into a single TransitClock
  agency safe (§3).
- Docs note ~2% of `rapid-bus-kl` trips are removed from `stop_times.txt` for
  operational reasons (list published as `problematic_trips.csv` on the same S3
  bucket). The realtime feed can therefore report a `trip_id` with no static
  timetable. That path must not crash.
- mrtfeeder's `agency.txt` has no `agency_id`, so a merge must synthesise one.

### Decoded realtime payload

Parsed from a real 2,428-byte `rapid-bus-kl` response (field numbers are
GTFS-Realtime 2.0 wire tags):

```
FeedMessage
  f1 header { gtfs_realtime_version: "2.0", incrementality: 0, timestamp: 1796657281 }
  f2 entity (× 22)
     f1 id: "0"
     f4 vehicle (VehiclePosition)
        f1 trip (TripDescriptor) {
             f1 trip_id:   "weekday_T6010_T601002_4"
             f2 start_time:"23:22:25"
             f3 start_date:"20261207"
             f5 route_id:  "T6010"
        }
        f2 position { f1 latitude: 2.994750, f2 longitude: 101.613007,
                      f3 bearing: 0.0,      f5 speed: 12.96 }
        f5 timestamp: 1796657275
        f8 vehicle (VehicleDescriptor) { f1 id: "W3525T", f3 label: "W3525T" }
```

**Present:** `trip_id`, `start_time`, `start_date`, `route_id`, `latitude`,
`longitude`, `bearing`, `speed`, `timestamp`, `vehicle.id`, `vehicle.label`.

**Absent:** `current_stop_sequence`, `current_status`, `stop_id`,
`occupancy_status`, `congestion_level`, `trip.schedule_relationship`,
`vehicle.wheelchair_accessible`.

Consequences:

1. `trip_id` matches `trips.txt` exactly (`weekday_T6010_T601002_4`), so the
   live feed joins cleanly to the static timetable. This is the load-bearing
   join in the whole system.
2. `route_id` is present on the feed, so route badges work without a join.
3. Because `stop_id` and `current_stop_sequence` are absent, **"which stop is
   this vehicle approaching" must be computed**, not read. This is the core
   technical risk of the project, and the reason prediction is delegated to
   TheTransitClock's `SpatialMatcher` + `TemporalMatcher` rather than written
   in-house (§3, §6).
4. `speed` is present but sometimes `0.0` and `bearing` is sometimes `0.0`
   (indistinguishable from "due north"). Neither may be treated as reliable on
   its own; `bearing == 0` must be read as "unknown" when `speed == 0`.
5. `start_time` is the vehicle's *actual* trip start. Comparing it to the
   template start in `stop_times.txt` yields the schedule offset, which is how a
   headway-based trip is anchored to real time.
6. `timestamp` (vehicle) is 6 s behind the header `timestamp` in this sample —
   per-vehicle staleness varies and must be surfaced, not hidden.

---

## 2. What this rules out

Before choosing anything, these are foreclosed by the data:

- **No arrival predictions published upstream.** With no TripUpdates feed, no
  authority publishes an ETA for these buses. Every number the app shows is
  derived — by TheTransitClock (§3), not by upstream. It is still an estimate,
  and must still be labelled with its age and confidence.
- **No live rail.** LRT/MRT/Monorail can only ever be schedule-based until
  upstream ships the feed. Rail rows must carry a permanent schedule-only badge.
  Independently confirmed: the third-party Malaysia Transit API, which aggregates
  data.gov.my *and* operator feeds, also derives rail from timetables only —
  nobody has live Rapid Rail positions.
- **No crowding / occupancy display.** The field does not exist.
- **No service-disruption banners.** No ServiceAlerts feed.
- **Holiday handling is per-feed, not global.** mrtfeeder ships
  `calendar_dates.txt` with `exception_type = 2` rows for 2026-12-25 and
  2027-01-01; rapid-bus-kl ships none. So holidays are honoured for mrtfeeder
  and silently ignored for rapid-bus-kl, which will show weekday service on a
  public holiday. The UI cannot claim uniform holiday correctness.
- **No "bus boarded the platform" precision.** No `current_status`, so arrival
  is an estimate of approaching, not of docking.

The MVP is scoped so that none of these are needed.

---

## 3. Chosen architecture

> **Revised 2026-12-08.** The ETA engine is no longer built in-house. Arrival
> prediction is delegated to **TheTransitClock** (`github.com/OneBusAway/trip-updates`,
> formerly TheTransitClock/TransiTime), self-hosted. A thin Node service remains
> in front of it and in front of the PWA. The previous in-house design (§6's
> shape-projection engine, the SQLite store) is retained below as **Plan B** —
> it is the documented fallback if TransitClock proves unworkable on this data.

Two cooperating services: a Node app (our code) and a TransitClock stack
(Postgres 17 + Core JVM + Tomcat). Both on one Docker host in or near Singapore —
see "Deployment strategy" below for why that is not Fly.io.

```
                    ┌──────────────────────────── Node 24 (our code) ─────────────────────────┐
 api.data.gov.my    │                                                                        │
 ── 3 static zips ─►│  merge + normalise schema ──► one combined GTFS zip ──┐                │
    (daily)         │  (agency_id synthesised, columns aligned)             │                │
                    │                                                       │                │
 ── 2 VP feeds ────►│  poller (60 s, client-activity gated, 3.5/min gov)    │                │
    (protobuf)      │        │                                              │                │
                    │        ▼                                              │                │
                    │  merge entity lists ──► GET /avl  (one combined GTFS-RT VehiclePositions)│
                    └────────────────────────────────────┬──────────────────┼────────────────┘
                                                         │                  │
                    ┌──────────────── TransitClock (GPL-3.0, Java 21) ─────▼────────────────┐
                    │                                     │           GTFS import (tools)   │
                    │                                     ▼                  │              │
                    │   Core JVM: AvlProcessor ─► SpatialMatcher + TemporalMatcher          │
                    │        │                 ─► Kalman filter ─► PredictionGenerator      │
                    │        ▼                                                              │
                    │   Postgres 17 (per-agency DB)  ◄──────────────────────────────────────┘
                    │        │
                    │        ▼ RMI
                    │   Tomcat: transitclockApi  ──► /command/predictions?s=<stopId>
                    │                              ──► /command/predictionsByLoc?lat&lon
                    │                              ──► /command/gtfs-rt/tripUpdates
                    └────────────────────────────────┬──────────────────────────────────────┘
                                                     │ JSON
                    ┌────────────────────────────────▼──────────────────────────────────────┐
                    │ Node adapter: reshape to our envelope + scheduled/headway fallback     │
                    │ Hono  /api/*  and  /  (built PWA, same origin)                        │
                    └────────────────────────────────┬──────────────────────────────────────┘
                                                     │ JSON, polled every 30 s while visible
                                    ┌────────────────▼────────────────┐
                                    │  Browser: React PWA             │
                                    │  Service worker: shell + cache  │
                                    │  Favourites: localStorage       │
                                    └─────────────────────────────────┘
```

### Why this shape

**Why TheTransitClock rather than our own engine.** Three pieces of evidence,
not preference:

1. **OpenTripPlanner's maintainers say so.** OTP issue #3869 asked exactly our
   question — an agency publishes only vehicle positions plus route/direction and
   wants synthesised stop-time updates. A maintainer answered that this "falls
   outside the use case of OTP", recommended TheTransitClock as "developed exactly
   for this purpose", and closed the issue. OTP's own `vehicle-positions` updater
   is map-display only; its predictions come exclusively from TripUpdates.
2. **It is purpose-built for our exact input.** Its quickstart prerequisites
   state verbatim: "A GTFS-realtime **VehiclePositions** feed URL (not
   TripUpdates / Alerts)". The pipeline is `AvlProcessor` → `SpatialMatcher` +
   `TemporalMatcher` → `MatchProcessor` → `PredictionGenerator`, with an adaptive
   Kalman filter to detect unusual operating conditions.
3. **It is proven at scale.** Metro Transit (Twin Cities) selected it in 2020
   after a month-long competition over ~1,400 buses. The repo has 3,327 commits,
   `docker-compose.yml`, and a `quickstart.sh` that automates the whole setup.

> **Correction — "actively maintained" was wrong.** An earlier revision of this
> document repeated a search summary calling the project actively maintained,
> citing CI on every PR. Verified against the GitHub API on 2026-12-08, the
> reality is:
>
> | Fact | Value |
> | --- | --- |
> | Last commit on `develop` | **2026-05-01** (`5ac88a44f`) — 221 days before this check |
> | Commits in trailing 52 weeks | 206, but **0 in the last 12 weeks**, across only 3 nonzero weeks |
> | Tags | **0** |
> | Releases | **0** |
> | Archived | No |
> | Open issues | 11 |
> | Repo size | ~155 MB |
>
> So the project is **dormant, not active** — a burst of work that stopped seven
> months ago. Dormant is not the same as broken: the code runs in production at
> agencies, GPL-3.0 is stable, and Java 21 / Postgres 17 are both current. But
> there is no upstream to file a bug against and expect a fix, and **no version
> to pin** — we must pin a commit SHA ourselves. See the deployment consequences
> in §3a.

The counterweight, stated plainly: an independent team building on this same
data.gov.my feed (`weareblahs/bus`, React, v1→v2→v3 rewrite) **gave up on ETAs
entirely** and ships only previous/current/next stop estimation, warning in its
README that "the data here is not completely accurate". They used naive
nearest-coordinate matching rather than proper spatial+temporal matching, so this
is not proof TransitClock will fail — but it is evidence that arrival prediction
on this dataset is genuinely hard, and that any accuracy claim must be measured
against real buses before being trusted.

**Why still keep a thin Node service.** TransitClock does not remove the
backend; it changes what the backend does. Four jobs remain ours:

1. **AVL merge.** TransitClock's quickstart takes **one** `--gtfs-zip` and **one**
   `--avl-url`, and the config key is singular (`transitclock.avl.feedUrl`). We
   need two upstream feeds. So our poller fetches both vehicle-position feeds and
   re-serialises them into a single combined GTFS-RT VehiclePositions message
   served at `/avl`, which TransitClock consumes as its one AVL source. Merging
   two `FeedMessage`s is concatenating their entity lists and taking the newest
   header timestamp.
2. **Static merge and schema normalisation.** TransitClock also wants one GTFS
   zip, but our three static archives have *different schemas* (§1). Our importer
   merges them, synthesises the missing `agency_id` for mrtfeeder, and aligns
   columns. Verified safe: `route_id`, `stop_id`, `trip_id` and `shape_id` have
   **zero** overlap across the static feeds.
3. **The scheduled / headway fallback.** TransitClock generates predictions for
   trips it has matched to a live vehicle. Our product requires an honest answer
   when nothing is live — a headway window for rapid-bus-kl and rail, real
   scheduled times for mrtfeeder, and schedule-only rows for rail. **Whether TransitClock
   covers this is unverified** (open item 9); assume it does not, and keep a
   small schedule reader in our adapter for it.
4. **Same-origin PWA serving, caching, and secret-keeping.** TransitClock's API
   takes its own minted API key (`CreateAPIKey`), which must not reach the
   browser. Our adapter holds it, caches arrivals 15–30 s, and serves the built
   React app so the service worker has one origin.

**Why SQLite and `better-sqlite3` are gone.** TransitClock owns the static data
in Postgres 17 and computes everything derived. Our adapter only needs the merged
zip's `frequencies.txt` / `stop_times.txt` / `calendar_dates.txt` for the
fallback in job 3 — a handful of in-memory maps, not a database. This deletes the
schema, the indexes, the `trip_stop_progress` precomputation and the shape
distance calculation from our codebase. That is the entire point of the change.

**Why merge into one agency instead of running two stacks.** TransitClock is
architected as one Core JVM and one Postgres database per agency (the shipped
compose pins `agencyId = 1`, DB `wmata`). Two feeds as two agencies would mean
two Cores, two databases and two Tomcats — roughly double the ops for a personal
app. Since the ID namespaces provably do not collide, one merged agency is both
cheaper and correct.

**Licence: GPL v3.** Verified from the repo's `LICENSE`. Self-hosting a GPL-3.0
service does not oblige us to publish our own code, because GPL-3.0 has no
network-use clause (unlike AGPL-3.0). Our Node app talks to TransitClock over
HTTP and is a separate program, not a derivative work. The obligations that *do*
apply: preserve TransitClock's copyright and licence notices, and share source if
we ever modify and *distribute* TransitClock itself. Do not vendor its source
into our repo.

**Host sizing is a real constraint.** The stack is Postgres 17 + a long-running
JVM Core + Tomcat + our Node app on one host, with a one-off Maven/JDK 21 `tools`
image for admin commands. A 256 MB shared instance will not run this. Plan for at
least 2 GB RAM and verify during the spike. This is the main practical cost of the
decision and should be measured, not assumed.

**Why the Singapore region still matters.** Upstream is served from a Cloudflare
SIN PoP; polling from a US region would add a transpacific hop to every tick.

> **Hosting is now constrained, and not to Fly.io.** The 60 s poll interval had
> briefly made serverless viable; a Core JVM plus Postgres 17 plus Tomcat puts a
> long-running Docker host back as a requirement. Fly.io was the original
> recommendation but has no native `docker compose` support, and TransitClock ships
> compose plus `quickstart.sh` — so a plain Docker VPS is the lower-impedance
> answer. Full comparison in "Deployment strategy" below. See prerequisite P2.

**Why a backend at all, given CORS is open.** The reason that survives the
TransitClock change is rate-limit pooling — and it got *stronger* once the real
limit was measured. Upstream allows **4 req/min per IP, with no token available
to raise it**. If the browser called upstream directly, each visitor would spend
their own IP's 4 req/min. Two feeds at 30 s already consumes all 4, so a single
user would sit exactly on the ceiling — and two users behind one household NAT,
or one mobile carrier CGNAT shared with other customers, would exceed it and
start collecting `429`s. Behind a proxy the *total* upstream traffic is fixed at
2 req/min no matter whether 1 person or 50 are using the app.

The two original supporting reasons — that the ETA engine needs the whole static
dataset, and that someone must unzip and index 8.9 MB of CSV — are now
TransitClock's job rather than ours, but they still argue for a server rather
than a browser.

**Why one origin for the PWA.** No CORS configuration, no second deployment, one
service worker scope covering the API responses it caches. TransitClock's Tomcat
stays internal to the Fly machine and is never exposed publicly; only our Node
service has a public port.

### Rate-limit budget

**Decision: poll each realtime feed every 60 s, not 30 s, and only while someone
is actually using the app.**

The arithmetic that forces this. The MVP has 2 realtime feeds
(`rapid-bus-kl`, `rapid-bus-mrtfeeder`). At the original 30 s interval:

```
2 feeds × 2 polls/min = 4 req/min  ==  the entire ceiling
```

Zero headroom. One retry, one tick that lands early because of event-loop drift,
one added feed, and the poller starts collecting `429`s. That is not a design
with margin; it is a design that fails on the first bad day.

Options evaluated:

| Option | Upstream cost | Worst-case staleness | Verdict |
| --- | --- | --- | --- |
| A. 30 s poll, 2 feeds | 4.0/min | ~60 s | **Rejected** — sits exactly on the ceiling |
| B. **60 s poll, 2 feeds** | **2.0/min** | **~90 s** | **Chosen** — half the budget, room for a 3rd feed |
| C. 45 s poll, 2 feeds | 2.7/min | ~75 s | Only 1.3/min headroom; awkward interval, no real gain over B |
| D. On-demand only, 30 s floor per feed | 0 idle, ≤4 active | ~60 s | Best freshness-per-request, but needs single-flight coalescing and a per-feed floor; more code for a gain that §6 argues is inside the noise |
| E. Drop `mrtfeeder`, 30 s poll, 1 feed | 2.0/min | ~60 s | Meets budget by losing coverage the user asked for |

**Why 60 s staleness is an acceptable trade.** Polling at 60 s when upstream
refreshes at 30 s means we systematically skip every other upstream update, so
worst-case end-to-end staleness is 60 s (our interval) + 30 s (upstream refresh)
= **90 s**. That sounds bad until it is compared against the error already
present. Shape points are ~5–20 m apart and urban GPS noise is typically 5–15 m,
worse near flyovers; §6 projects a noisy point onto a polyline, so the ETA
carries roughly ±1–2 minutes of positional uncertainty before staleness enters.
At 30 km/h a bus travels ~250 m in 30 s, so the extra 30 s of staleness adds
perhaps 20–40 s of ETA error. **It is not the dominant error term.** Trading a
non-dominant error term for a 2× safety margin on the scarcest resource in the
system is clearly worth it — and the age badge makes the staleness visible
rather than hidden.

**Why gate polling on activity.** An unconditional 60 s loop burns 2 req/min
around the clock, i.e. ~2,880 requests per feed per day, almost all of them for
nobody. Gating costs one `if`: skip the tick when no client has requested
anything in the last 5 minutes. Idle becomes 0 req/min; one active user becomes
2 req/min. This is what leaves genuine room for a third feed later
(3 feeds × 1/min = 3.0, still under 4).

**The gate must key on PWA client requests, not on `/avl` requests.** Once
TransitClock is in the loop it polls our `/avl` endpoint continuously at its own
`transitclock.avl.feedPollingRateSecs`, so gating on *any* inbound request would
never let the poller idle. Gate specifically on hits to the public `/api/*`
routes. When idle, `/avl` keeps serving the last merged feed with its real
`timestamp` intact — TransitClock's own staleness handling then degrades
predictions correctly rather than being fed data that looks fresh.

Resulting budget:

| Consumer | Requests | Per minute |
| --- | --- | --- |
| Realtime poller: `rapid-bus-kl`, 60 s, active only | 1 | 1.0 |
| Realtime poller: `rapid-bus-mrtfeeder`, 60 s, active only | 1 | 1.0 |
| **Realtime total, one active user** | | **2.0 of 4** |
| **Realtime total, idle** | | **0** |
| Static importer, daily, 3 archives | 3 | ~0 (poller paused during import) |
| Client polling `/api/stops/:id/arrivals`, 30 s | n/a | **0 upstream** — served from our cache |

Headroom: **2 req/min**, enough for retries, `429` backoff, and a third realtime
feed. Note the deliberate asymmetry: the *client* still refetches every 30 s so
the UI feels responsive, but that traffic terminates at our own server and costs
nothing upstream. Client responsiveness and upstream budget are decoupled, which
is the main thing the backend buys.

**Governor, not hope.** A process-wide token bucket capped at 3.5 req/min sits in
front of every upstream call. If a token is unavailable, the poller skips that
tick and serves the existing cache with `stale: true` rather than issuing a
request that will `429`. The bucket is set to 3.5 rather than 4 so the measured
burst capacity (~6) is never needed. This converts "hits the ceiling and breaks"
into "visibly stale but still working" — the failure mode this product must
prefer, per principle 3 in `PRODUCT.md`.

### Deployment strategy and what we now own

**Current deployment (2026-12-20):** the Node app alone is deployed to Azure App
Service, built and shipped from the GitHub `main` branch by
`.github/workflows/main_rapid-arrivals.yml` (which runs `npm run merge --
--download` to produce `.deploy/gtfs.zip`). It serves `dist/` and `/api/*` from
one origin with `LIVE_ENABLED=0`: no poller, no TransitClock client and no live
predictions, so arrivals are scheduled/headway rows only. The four-process plan
below is still the target for live predictions.

Adopting TransitClock changes deployment more than it changes code. We go from
one stateless Node container to **four cooperating processes plus a build
pipeline for a 155 MB Java repository that publishes no releases**.

**1. Fly.io's model does not fit docker-compose.** Fly runs one container per
app/machine; it has no native compose support. Three ways out:

| Option | Shape | Assessment |
| --- | --- | --- |
| **Single VPS + `docker compose`** | One host, upstream's compose file essentially unmodified | **Recommended.** This is how the project is designed to run — `quickstart.sh` and `docker-compose.yml` assume it. Least impedance, one bill, one SSH session. Hetzner/DO/Vultr SG-region box. |
| Fly.io, three apps + private network | `db`, `transitclock`, `web` as separate Fly apps on `*.internal` | Workable but fights the platform: Postgres needs a volume app or Fly's managed Postgres, and compose's service names must become app hostnames. |
| Fly.io, one machine + process supervisor | s6-overlay/supervisord running all four in one container | Most fragile. One OOM-killed JVM can take down the API and the PWA with it. Avoid. |

The earlier "Fly.io, Singapore" recommendation is therefore **provisional**. A
compose-native host is a better fit; Singapore/Singapore-adjacent region still
matters because upstream is served from a Cloudflare SIN PoP. See prerequisite P2.

**2. There is no official image, so we own the build.** Verified 2026-12-08: zero
tags, zero releases, and no published image under the project's own namespaces.
Docker Hub carries only third-party fork images of unknown provenance
(`otrro/transitclock-server`, `wkulesza/transitclock-server`, ~1–5k pulls each).
**Do not pull those** — an unvetted image running a network service is a supply-chain
risk for no saving. Consequences:

- Build from source in CI (Maven multi-stage, JDK 21), push the image to our own
  registry, deploy the artifact. Never build Java on the production host.
- **Pin a commit SHA**, not a tag or a branch. `develop` has no releases, so
  "latest" is meaningless and would silently change under us.
- Record the pinned SHA and the build inputs in the repo, so a rebuild years from
  now reproduces the same image. Expect Maven dependency drift to be the thing
  that eventually breaks a rebuild — mitigate by caching the built image, not just
  the source.

**3. Upstream gitignores the config we depend on.** `.deploy/conf/transitclockConfig.xml`
and `postgres_hibernate.cfg.xml` are mounted into the containers but are in
upstream's `.gitignore`. **We own those files outright** and must commit them to
our repo. They are small, irreplaceable, and the single easiest thing to lose.

**4. Backups: config yes, database no.** A genuinely good property of this
architecture — everything in TransitClock's Postgres is *derived* from public
feeds. Total loss recovery is: re-run the quickstart, re-import the merged GTFS,
re-mint the API key. What we lose is TransitClock's accumulated historical
averages (which feed its Kalman/historical-average paths), so accuracy degrades
for a while and then rebuilds itself. So: back up `.deploy/conf/`, `.env` and our
pinned SHA; treat the database volume as regenerable. This is much cheaper than
the Postgres backup regime a naive reading would suggest.

**5. Health checks must be semantic, not liveness.** TransitClock can be fully
"running" — Postgres healthy, Core up, Tomcat serving — and produce **zero
predictions**, because AVL matching silently failed. A process check would report
green. So `/api/feeds` must report *predictions returned in the last N minutes*
and *AVL reports accepted in the last N minutes*, and alert on those going to zero
while vehicles are known to be running. This is the most important monitoring
rule in the system and it is easy to forget.

**6. The ongoing maintenance list.** This is what "we own it" concretely means:

| Task | Cadence | Notes |
| --- | --- | --- |
| Merge + re-import GTFS | **Daily, automated** | Correctness requirement, not housekeeping: mrtfeeder's calendar windows expire mid-January 2027 (§1). |
| Watch for silent prediction failure | Continuous, automated | See rule 5. |
| Patch the base images (JDK, Postgres 17, Tomcat) | Monthly-ish | Our responsibility; upstream will not do it. |
| Log rotation and disk growth | Continuous | JVM + Tomcat + Core + Postgres are chatty. |
| JVM heap sizing / OOM investigation | As needed | Unmeasured; establish the floor in the Phase 0 spike. |
| Fix TransitClock bugs ourselves, in Java | Unknown | **The real cost of the dormancy.** No upstream to escalate to. |
| Dependency-drift rebuilds | Rare, painful | Maven deps age; a from-source rebuild may stop working years out. Mitigated by keeping the built image. |

**7. Rollback** is straightforward once CI builds images: keep the previous image
tag, redeploy it. The pinned SHA makes this deterministic.

**8. Resource floor is unmeasured.** Four processes including a JVM and Postgres.
Assume ≥2 GB RAM as a planning figure and *measure* it in the Phase 0 spike before
committing to a host size. Do not size the box from this document.

---

## 4. Tech stack

npm versions verified present on 2026-12-07; TransitClock facts verified from the
repository on 2026-12-08. Pin exact versions at implementation time.

**Our code (the thin Node service + PWA):**

| Layer | Choice | Version | Why |
| --- | --- | --- | --- |
| Language | TypeScript | 7.0.2 | One language for our service and front end. The GTFS merge logic is field-name-heavy and the static archives have *different* schemas (§1), so types catch mix-ups that would otherwise be silent. |
| Runtime | Node | 24 | Already installed locally; supported by every candidate host. |
| HTTP server | Hono | 4.13.23 | Small, fast, first-class TypeScript. Express carries more than this needs. |
| GTFS-RT codec | gtfs-realtime-bindings | 3.0.0 | The official bindings. Needed for both directions: decode the two upstream feeds and **re-encode** them into the single merged VehiclePositions message served at `/avl`. |
| Front end | React | 19.3.1 | The user is actively learning React; a stack they are already studying beats a marginally lighter one they are not. |
| Build | Vite | 8.4.1 | Fast, first-class PWA plugin, no config archaeology. |
| Server state | TanStack Query | 5.108.6 | Provides the 30 s refetch interval, visibility-paused polling, retry/backoff and stale-while-revalidate semantics that this app is entirely made of. |
| Styling | Tailwind CSS | 4.3.5 | Fast to a consistent mobile-first layout; no CSS architecture to invent. |
| PWA | vite-plugin-pwa | 2.0.0 | Generates the manifest and Workbox service worker from Vite config. |
| Tests | Vitest | 5.1.2 | Shares Vite's transform pipeline, so tests and app cannot drift. |
| Dev runner | tsx | 4.23.15 | Run TypeScript directly during development. |

**Vendored service (not our code — run it, do not fork it):**

| Component | Version | Role |
| --- | --- | --- |
| TheTransitClock (`OneBusAway/trip-updates`) | `develop`, GPL-3.0 | AVL → prediction engine. `SpatialMatcher` + `TemporalMatcher` + Kalman filter → `PredictionGenerator`. |
| JDK | 21 | Its `tools` image (Maven + JDK 21 + psql) runs the admin one-shots: DDL generation, GTFS import, `CreateWebAgency`, `CreateAPIKey`. |
| PostgreSQL | `postgres:17-alpine` | One database per agency; the shipped compose pins `agencyId = 1`, DB name `wmata` — both must be edited for our merged agency. |
| Tomcat | per its image | Hosts `transitclockApi` (JAX-RS REST) and `transitclockWebapp`. Talks to Core over RMI. |

Consumed endpoints: `GET /command/predictions?s=<stopId>&numPreds=N` (and
`rs=<route>|<stop>` for route-scoped), `GET /command/predictionsByLoc?lat=&lon=&maxDistance=&numPreds=`,
`GET /command/gtfs-rt/tripUpdates`, `GET /command/currentServerTime`,
`GET /command/agencies`. Note `predictions` accepts **either a stop ID or a stop
code**, which matters because mrtfeeder ships `stop_code` and rapid-bus-kl does
not (§1).

Deliberately **not** in the stack, with reasons:

- **No in-house ETA engine.** This was the plan until 2026-12-08. Deleted in
  favour of TransitClock (§3). The shape-projection design survives only as
  documented Plan B in §6.
- **No SQLite / `better-sqlite3`.** TransitClock owns the static data in
  Postgres. Our adapter needs only a few in-memory maps from the merged zip for
  the scheduled/headway fallback. This removes the schema, the indexes, the
  `trip_stop_progress` precomputation and the shape-distance calculation.
- **No map library** (Leaflet, MapLibre). Cut by decision — list-only MVP. The
  API already returns `lat`/`lon` per vehicle, so a map is additive later.
- **No ORM** (Prisma, Drizzle). We no longer own a relational schema at all.
- **No auth, no user database, no session store.** Favourites are per-device in
  `localStorage`. Confirmed scope: the user plus a few people they share the URL
  with. TransitClock's own API key is a server-side secret, not user auth.
- **No Web Push / VAPID.** Notifications are out of the MVP by decision.
- **No Redis.** One process, one in-memory cache. Reconsider only if the service
  scales beyond one instance, at which point the cache becomes the coordination
  problem and the poller must become a singleton.
- **No state management library** (Redux, Zustand). Server state is TanStack
  Query; the only client state is a favourites array, which fits in a context
  and `localStorage`.

---

## 5. Data pipeline: merge and normalise

> **Revised 2026-12-08.** This used to be a full static importer that built a
> SQLite database with derived `trip_stop_progress` tables and computed
> along-shape distances. TransitClock now owns all of that. What remains is a
> much smaller job: turn two differently-shaped GTFS archives into the one
> normalised archive TransitClock will import.

Runs on a schedule (daily at 04:00 MYT, per the upstream recommendation) and on
demand via an admin route guarded by our own secret — a secret of ours, unrelated
to data.gov.my, which has no token system at all. The importer pauses the
realtime poller while it runs so the two never compete for the 4 req/min budget.

**Daily re-import is a correctness requirement, not housekeeping.** mrtfeeder's
`calendar.txt` services are time-boxed to 2026-12-08 → 2027-01-15 and
2026-12-12 → 2027-01-10 (§1). When those windows lapse, mrtfeeder arrivals go
silently dark while rapid-bus-kl keeps working. The pipeline must therefore
detect "no service day matches today" per feed and surface it, rather than
returning an empty arrival list that looks like normal quiet hours.

```
download 3 zips ──► verify each ──► unzip in memory ──► parse CSV header-driven
      ──► normalise to one canonical schema ──► merge rows
      ──► write merged GTFS zip to a temp path
      ──► validate merged zip ──► hand to TransitClock GTFS import
      ──► on success, promote; on failure, keep the previous import live
```

Import to a staging artifact and promote on success. A truncated download, a
malformed CSV, or a rejected TransitClock import must never leave the system with
no data; a failed run keeps yesterday's agency live and logs the failure.

### Parsing rules

- **Header-driven, never positional.** The static archives reorder columns
  between them — `trips.txt` is `...,shape_id,trip_headsign,direction_id` in one
  and `...,trip_headsign,direction_id,shape_id` in the other. Positional parsing
  silently corrupts data here.
- Read CSV with a real parser, not `split(',')`. Quoted fields containing commas
  occur in `stop_desc` and `route_long_name`.
- Skip zip metadata entries (`__MACOSX/`, `._*`) before CSV parsing; the rail
  archive includes AppleDouble junk that is not valid CSV.
- Parse GTFS times as **seconds since midnight**, not as a time-of-day. Values
  legitimately exceed `24:00:00` for post-midnight service, and `23:22:25`
  start times were observed in live data. Rail emits single-digit hours
  (`6:00:00`), so accept one- or two-digit hours.
- All date arithmetic in `Asia/Kuala_Lumpur`. Never let the container's timezone
  (UTC in most containers) decide what "today" means.
- Trim whitespace and normalise case on `stop_name` for search, while preserving
  the original casing for display.

### Normalisation rules (the merge contract)

Each of these exists because the static archives disagree (§1). The canonical
schema is the GTFS reference schema, and each feed is mapped into it:

| Field | Rule |
| --- | --- |
| `agency.agency_id` | mrtfeeder has no `agency_id` column at all — synthesise a stable one (e.g. `rapidkl-mrtfeeder`) and keep rapid-bus-kl's `rapidkl` and rail's `rapidrail`. Three agency rows survive the merge. |
| `stops.stop_code` | Present for mrtfeeder (`PJ785`), absent for rapid-bus-kl and rail. Emit the column for all feeds; leave it empty where upstream has none. TransitClock's `/command/predictions` accepts either stop ID or stop code, so keeping it is useful, not cosmetic. |
| `stops.stop_desc` | Present for rapid-bus-kl, absent for mrtfeeder and rail. Same treatment — emit for all feeds. Search must not assume either column is populated. |
| `routes.route_color` / `route_text_color` | rapid-bus-kl and rail have real values; mrtfeeder has no colour columns. Emit empty for mrtfeeder and require the UI to have a fallback palette. |
| `routes.route_short_name` | Empty for mrtfeeder, whose route name lives in `route_long_name` (`T117`). Resolve to a single display name at merge time: prefer `route_short_name`, fall back to `route_long_name`. |
| `shapes.shape_dist_traveled` | Present for mrtfeeder, absent for rapid-bus-kl and rail. Compute the cumulative haversine distance where absent and emit the column for all feeds. Preserve mrtfeeder's upstream values rather than recomputing them. |
| `stop_times.shape_dist_traveled` | Same treatment. |
| `trips.trip_headsign` | 48% empty for rapid-bus-kl, 0% empty for mrtfeeder. Keep upstream values where present; derive from first/last stop names only as a fallback. |
| `calendar_dates.txt` | Absent for rapid-bus-kl and rail, 7 rows for mrtfeeder. Emit the file with mrtfeeder's rows and none for the others, and record per-feed that holiday exceptions exist for one and not the others. |
| `frequencies.txt` | Present for rapid-bus-kl (2,116 rows, all `exact_times = 0`) and rail (106 rows, no `exact_times` column), absent for mrtfeeder. Emit rapid-bus-kl's and rail's rows; mrtfeeder contributes none, which is what makes it schedule-based. |
| GTFS time format | Accept one- or two-digit hours (`6:00:00` in rail, `24:00:00` for post-midnight). |
| Zip entries | Skip `__MACOSX/` and `._*` metadata files before parsing. |
| Column order | Emit in GTFS reference order regardless of input order. |

**Merge safety is verified, not assumed.** Set intersection across the two bus
archives on 2026-12-08: `route_id` 0 overlap, `stop_id` 0 overlap, `trip_id` 0
overlap, `shape_id` 0 overlap. Rail was checked against both on 2026-12-20: 0
overlap on all four keys. Re-assert this in CI on every import — if upstream ever
introduces a collision, the merge must fail loudly rather than silently overwrite
one feed's rows with another's.

### Fallback data our adapter still keeps in memory

TransitClock answers "when is the next live vehicle". Our product also needs an
honest answer when nothing is live, which is the common case at quiet hours. From
the merged zip the adapter loads only:

- `frequencies.txt` → headway windows per trip, for rapid-bus-kl and rail
- `stop_times.txt` + `calendar.txt` + `calendar_dates.txt` → next scheduled
  departure per stop, for mrtfeeder (and the rail template trips behind its
  headway windows)
- `stops.txt` / `routes.txt` → display names, codes and colours for search

These are small in-memory maps keyed by `stop_id`, not a database. Everything
derived — shape distances, stop-to-shape matching, trip matching, prediction
generation — belongs to TransitClock.

### What was deleted from this section

The previous revision specified a SQLite schema (`stops`, `routes`, `trips`,
`stop_times`, `frequencies`, `calendar`, `shapes`), six indexes, and a derived
`trip_stop_progress` table built by computing cumulative haversine distance along
every shape and matching each stop to it with a monotonic forward-only window.

All of it is gone. TransitClock imports the merged GTFS zip into Postgres and
builds its own stop paths and derived structures; its `SpatialMatcher` and
`TemporalMatcher` do the vehicle-to-trip matching that `trip_stop_progress`
existed to accelerate. Keeping our own copy would mean two sources of truth for
the same data and double the import work.

The design is preserved as **Plan B** in §6, because if TransitClock proves
unworkable on this dataset it is the fallback, and re-deriving it from scratch
would waste the analysis already done.

<!-- Plan-B-schema (superseded 2026-12-08, retained for reference)
```sql
-- verbatim from the archives
stops(stop_id TEXT PK, stop_name TEXT, stop_desc TEXT,
      stop_lat REAL, stop_lon TEXT, agency TEXT)
routes(route_id TEXT PK, agency_id TEXT, route_short_name TEXT,
       route_long_name TEXT, route_type INT, route_color TEXT,
       route_text_color TEXT)
trips(route_id TEXT, service_id TEXT, trip_id TEXT PK, shape_id TEXT,
      trip_headsign TEXT, direction_id INT)
stop_times(trip_id TEXT, arrival_sec INT, departure_sec INT, stop_id TEXT,
           stop_sequence INT)
frequencies(trip_id TEXT, start_sec INT, end_sec INT, headway_secs INT,
            exact_times INT)
calendar(service_id TEXT PK, monday INT, tuesday INT, wednesday INT,
         thursday INT, friday INT, saturday INT, sunday INT,
         start_date TEXT, end_date TEXT)
shapes(shape_id TEXT, seq INT, lat REAL, lon REAL, cum_dist_m REAL)

-- derived at import; these are what make request time cheap
trip_stop_progress(trip_id TEXT, stop_sequence INT, stop_id TEXT,
                   d_stop_m REAL, arrival_sec INT, departure_sec INT,
                   shape_match_idx INT)
service_days(service_id TEXT, day_of_week INT)   -- expanded from calendar
feed_meta(feed TEXT PK, imported_at TEXT, row_counts TEXT)
```
-->

---

## 6. Realtime ingestion and prediction

### Poller

A single `setInterval`-driven loop inside the Node process, **one tick per
60 s**, gated and governed as described in the §3 budget:

1. **Skip the tick if no client has requested anything in the last 5 minutes.**
   One `if` against a `lastClientActivity` timestamp updated by the HTTP layer.
   Idle costs 0 req/min instead of ~2,880 requests per feed per day for nobody.
2. **Skip the tick if the static importer is running.** The 4 req/min budget may
   be per-family or per-IP-global (§1, unconfirmed); pausing the poller during a
   daily import makes the answer irrelevant.
3. **Ask the governor for a token** (process-wide bucket, 3.5 req/min). If none
   is available, skip the feed this tick and serve the existing cache marked
   `stale: true`. Never issue a request expected to `429`.
4. Fetch the feed (trailing slash, `Accept: */*`).
5. Decode with `gtfs-realtime-bindings`.
6. Sanitise (§7).
7. Replace that feed's entry in the in-memory cache; store
   `{ decodedAt, headerTimestamp, vehicles[] }`.
8. **Re-serialise the merged feed.** Concatenate the entity lists of all
   successfully fetched feeds into one `FeedMessage`, set the header timestamp to
   the newest of the constituent headers, and encode it as the response body of
   `GET /avl`. TransitClock polls `/avl` at its own
   `transitclock.avl.feedPollingRateSecs` — that polling is local and free, which
   is why the upstream budget is unaffected by how often TransitClock asks.
9. On `429` despite the governor — meaning the measured limit moved, or another
   process shares the IP — back off that feed (120 s → 240 s → 480 s, capped),
   keep serving the last good cache, and increment a counter at `/api/feeds`. A
   `429` should be rare enough to be worth alerting on, not routine.
10. On network error, keep the last good cache and increment an error counter.

A single upstream feed failing must not remove its vehicles from `/avl` — the
merge includes whatever succeeded, so one 404 degrades coverage rather than
blanking the map. Entity `id` values must be made unique across feeds during the
merge (prefix with the feed name), since both upstream feeds number their entities
from `0`.

The cache is never allowed to go empty because of an upstream failure. Stale
data with a visible age badge beats a spinner at a bus stop.

**Client refetch stays at 30 s even though upstream is polled at 60 s.** The two
intervals are deliberately decoupled: client polling terminates at our own server
and costs nothing upstream, so it can be responsive; upstream polling is the
scarce resource, so it is slow. A client refetch that lands between upstream
ticks simply gets the same cached payload, and the age badge tells the truth
about it.

The feed list is **configuration, not code**, because `rapid-rail-kl` may start
returning 200 at any time and myBAS feeds may be added. A 404 on a configured
feed is a warning in `/api/feeds`, never a crash. Note that adding feeds costs
1 req/min each at the 60 s interval, so the budget allows a third feed
(3.0 of 4) and effectively forbids a fourth without lengthening the interval.

### Predictions — TransitClock (primary path)

Our adapter calls TransitClock's REST API and reshapes the result. It does not
compute ETAs.

| Our need | TransitClock call |
| --- | --- |
| Arrivals for a pinned stop | `GET /command/predictions?s=<stopId>&numPreds=6` |
| Arrivals scoped to one route at a stop | `GET /command/predictions?rs=<routeShortName>\|<stopId>` |
| Nearest stops with arrivals | `GET /command/predictionsByLoc?lat=&lon=&maxDistance=1500&numPreds=3` |
| Diagnostics / cross-check | `GET /command/gtfs-rt/tripUpdates`, `/command/currentServerTime`, `/command/agencies` |

Notes from reading the API source:

- `predictions` accepts **either a stop ID or a stop code** for `s`, and either a
  route ID or a route **short name** for `rs`. Its own docs recommend the short
  name "for consistency across configuration changes (route ID is not consistent
  for many agencies)". Given mrtfeeder puts the route name in `route_long_name`
  and leaves `route_short_name` empty (§1), our merge must resolve a usable short
  name or this parameter will not work for mrtfeeder routes.
- `numPreds` defaults to 3; we ask for 6.
- TransitClock's Tomcat is authenticated with a key minted by its own
  `CreateAPIKey` tool. That key is a server-side secret held by our adapter and
  never sent to the browser.

**The scheduled / headway fallback stays ours.** TransitClock generates
predictions for trips it has matched to a live vehicle. Our product requires an
honest answer when nothing is live — a headway window for rapid-bus-kl, real
scheduled departures for mrtfeeder, and permanent schedule-only headway rows for
rail. Whether TransitClock's `/command/predictions` returns anything at all for an
unmatched stop is **unverified** (open item 9); assume it returns nothing, and
have the adapter fall back to the in-memory schedule maps from §5. The merged
output is then sorted with live rows first, exactly as the original design
specified, and every row still carries `provenance` and `ageSec`.

**Accuracy must be measured, not assumed.** TransitClock is proven on agency AVL
feeds in the US and Europe. Whether its `SpatialMatcher` copes with this dataset
— 48% missing headsigns on one feed, static feeds with different shape conventions
merged into one agency, sparse late-night coverage — is unknown. The Phase 2
real-world verification step is therefore a gate, not a formality: compare
predicted against actual arrival for a sample of buses at different hours, and
record the error distribution before the front end is built.

### ETA engine — arrivals for stop S (PLAN B, superseded)

> Retained as the documented fallback if TransitClock proves unworkable. Do not
> implement this alongside TransitClock — pick one. The reasoning below is still
> the best available analysis of what deriving ETAs from this dataset requires.

This is the core of the product and the part most likely to be wrong. Written
out fully because the plan must be reviewable before code exists.

**Step 1 — candidate trips.** Query trips serving S whose `service_id` is active
on today's resolved service day (from `service_days`, in MYT).

**Step 2 — per candidate trip, branch on live coverage.**

*Branch A: a live vehicle reports this `trip_id`, and it passes sanitisation.*

1. **Project** the vehicle's `lat`/`lon` onto the trip's shape → `d_veh`
   (metres along shape). Start from the bracketing segment recorded in
   `trip_stop_progress.shape_match_idx`, then refine with a perpendicular
   projection onto that segment for sub-point accuracy — shape points are
   roughly 5–20 m apart, so point-snapping alone gives ±10 m of error, which is
   a whole stop in dense KL.
2. **Direction check.** If `d_veh >= d_stop[S]`, the vehicle has already passed
   S. Report it as departed or drop it. Do not show a negative countdown.
3. **Remaining distance** `Δd = d_stop[S] − d_veh`.
4. **Primary estimator — schedule delta.** Interpolate the vehicle's fractional
   position in the trip's stop sequence from `d_veh`, then
   `eta_sec = arrival_sec[S] − arrival_sec[fractional]`. This inherits the
   timetable's per-segment travel times, so known slow segments stay slow. It
   works even for headway-based trips because their `stop_times` template still
   encodes correct *relative* travel times.
5. **Anchor to real time.** The feed's `start_time` is the vehicle's actual trip
   start; the timetable is a template. Compute
   `offset = actual_start_sec − template_first_departure_sec`, then
   `predicted_arrival = now + eta_sec`, cross-checked against
   `template_arrival_sec[S] + offset`. When the two disagree by more than a
   threshold (say 5 min), trust the shape-based `eta_sec` and log the
   discrepancy — the offset check is a sanity signal, not a second prediction.
6. **Fallback estimator — distance over speed.** When the trip has no
   `stop_times` rows (the documented ~2% of removed `rapid-bus-kl` trips) or the
   schedule delta is degenerate, use `Δd / speed` where `speed` is an EMA of the
   vehicle's recent reported speeds with a floor (~8 km/h) and a cap. Never
   divide by a raw `speed` of `0.0` — that was observed in live data and means
   "stopped or unknown", not "parked forever".
7. **Provenance** `live`, carrying `age_sec = now − vehicle.timestamp`.

*Branch B: no live vehicle for this trip.*

- If the trip has a `frequencies.txt` row with `exact_times = 0` and now is
  inside `[start_sec, end_sec]`: report the headway window —
  "every {headway_secs/60} min, {start}–{end}" — as provenance
  `scheduled_headway`. **Do not synthesise a specific minute.** With 2,116 of
  2,119 trips headway-based this is the common case for buses at quiet hours,
  and inventing "14 min" from a 30-minute headway is exactly the fabrication the
  product principles forbid. All 48 rail trips are frequency-based too and take
  this branch.
- Otherwise (fixed-schedule trip, e.g. KTMB): report the next `arrival_sec` after
  now as provenance `scheduled`.
- Outside the frequency window: the route is not running. Say so; do not list it.

**Step 3 — merge and present.** Sort by predicted arrival time with
`scheduled_headway` rows ordered by window start and ranked below live rows.
Dedupe by `route_id + direction_id` keeping the soonest. Cap at 6.

**Step 4 — provenance is not optional.** Every row returns
`{ provenance: 'live' | 'scheduled' | 'scheduled_headway', age_sec, ... }`. The
front end is required to render the badge. A row without provenance is a bug.

**Rail:** `rapid-rail-kl` is static-only, so every rail row takes Branch B. Its
timings are `frequencies.txt` headway windows, so rail rows render as
`scheduled_headway` with permanent provenance by construction, not by convention.

### Why this is risky, stated plainly

The feed gives a GPS point and a `trip_id` and nothing else. Everything a
rider actually wants — "is it before or after my stop", "how many minutes" — is
inferred by projecting a noisy point onto a polyline we built ourselves from a
shapes file that lacks distance annotations, on streets where both directions of
a route run along the same road. Expect the first version to be wrong near
terminals, on flyovers, and wherever a route reverses. The mitigation is not
cleverness; it is honest labelling, a visible data-age badge, and recorded real
fixtures in tests so regressions are detectable.

---

## 7. Data-quality rules

Non-negotiable sanitisation, applied before caching:

1. **Staleness.** Drop any vehicle whose `timestamp` is more than 5 minutes old.
   The implausible 100-vehicle mrtfeeder count at 23:30 local strongly suggests
   last-known positions are retained. Without this filter the app shows buses
   that finished service hours ago.
2. **Clock skew.** Drop vehicles whose `timestamp` is more than ~2 minutes in the
   future relative to the server clock.
3. **Coordinate sanity.** Drop `lat`/`lon` of exactly `0,0`, and anything outside
   the feed's configured bounding box. A GPS dropout lands at Null Island, which
   is in the Gulf of Guinea, not Klang Valley.
4. **Bearing is untrustworthy at rest.** `bearing == 0.0` co-occurs with
   `speed == 0.0` in real data. Treat bearing as unknown, not as "due north",
   whenever speed is zero.
5. **Duplicate `trip_id`.** Two vehicles can report the same trip. Keep the one
   with the newest `timestamp`; increment a counter and expose it at
   `/api/feeds` so this is observable rather than silent.
6. **Orphan trips.** A reported `trip_id` with no static `stop_times` rows is
   expected (~2% of `rapid-bus-kl`). Fall back to the distance/speed estimator;
   never throw.
7. **Feed-level failure isolation.** One feed returning 404 or 500 must not
   affect the others. Each feed has its own cache entry, error counter and last-
   success timestamp.

---

## 8. Backend API surface

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness for the host/orchestrator health check. |
| `GET` | `/api/feeds` | Per-feed status: HTTP code, vehicles raw/accepted/dropped-by-rule, last success, error count, `429` count, governor-skipped tick count, cache age, and whether the poller is currently idle-gated off. The diagnostics window into §3 and §7 — build it first, not last, since it is how you discover the rate-limit behaviour in production. |
| `GET` | `/api/stops?q=&limit=` | Search stops by name/description/id. |
| `GET` | `/api/stops?lat=&lon=&limit=` | Nearest stops. |
| `GET` | `/api/stops/:id` | Stop detail: name, description, routes serving it. |
| `GET` | `/api/stops/:id/arrivals` | **The core endpoint.** Merged live + scheduled rows with provenance and age. |
| `POST` | `/api/admin/reimport` | Manual static re-import, guarded by our own admin secret. |
| `GET` | `/api/meta` | Import timestamp, row counts, upstream data attribution text for the UI. |
| `GET` | `/*` | The built front end, served same-origin. |

Response envelope for arrivals — deliberately flat and self-describing:

```jsonc
{
  "stop": { "id": "1005840", "name": "STESEN BRT SETIA JAYA" },
  "serverTime": "2026-12-07T23:30:00+08:00",
  "arrivals": [
    {
      "routeId": "T6010",
      "routeShortName": "T601",
      "routeColor": "006CFF",
      "routeTextColor": "FFFFFF",
      "directionId": 0,
      "headsign": "Derived from first/last stop names",
      "provenance": "live",
      "ageSec": 6,
      "etaSec": 340,
      "stopsAway": 3,
      "vehicleId": "W3525T"
    },
    {
      "routeId": "S1040",
      "routeShortName": "S104",
      "provenance": "scheduled_headway",
      "ageSec": null,
      "etaSec": null,
      "headwaySec": 1800,
      "windowStart": "06:00",
      "windowEnd": "19:30"
    }
  ],
  "attribution": "Data by data.gov.my, CC BY 4.0"
}
```

Note `etaSec` is `null` for headway rows by design: there is no honest number to
put there. The front end renders the window instead of a countdown. This asymmetry
is the API enforcing the product principle, rather than trusting the UI to.

`stopsAway` is derived from the fractional shape position and is an estimate;
label it as approximate in the UI.

---

## 9. Front end

Three screens, no router beyond that.

**Home — favourites.** Each pinned stop as a card: stop name, then its next
arrivals as route badge + countdown + provenance badge + age. Empty state guides
to search. Pull-to-refresh plus automatic 30 s refetch while the tab is visible.

**Search.** Query as you type against `/api/stops`, with an optional
"near me" using the Geolocation API. Selecting a stop navigates to detail.

**Stop detail.** Full arrival list for that stop, a star toggle to pin/unpin,
and the routes that serve it.

State:

- **Server state** — TanStack Query. `refetchInterval: 30_000`,
  `refetchIntervalInBackground: false`, so polling stops when the phone is
  locked and does not waste the user's battery or our cache freshness.
- **Favourites** — an array of `stop_id` in `localStorage`, in a React context.
  Per-device by decision; no accounts, no sync.
- **Countdown rendering** — compute `etaSec` once per fetch and tick the
  *display* locally each second from that snapshot. Do not refetch per second.
  For screen readers, mark the countdown `aria-live="off"` and expose the
  underlying value through a polite region updated at most once a minute, or a
  one-second ticker will make the app unusable with VoiceOver or TalkBack.

Design direction is **not** settled here. `PRODUCT.md` records product truth
only; the visual world is established separately via the impeccable `new-work`
flow when implementation begins, and lands in `DESIGN.md`. The binding
constraints that flow are: Operate mode (the user is completing a task, not
being persuaded), legible in direct sunlight, one-handed, and provenance badges
that are visually distinct enough to never be mistaken for each other at a
glance.

---

## 10. PWA and offline

- `vite-plugin-pwa` generates `manifest.webmanifest` and a Workbox service worker.
- **Precache** the app shell (HTML, JS, CSS, icons) at build time, so the app
  opens instantly with no network.
- **Runtime cache** `GET /api/stops/:id/arrivals` and `/api/stops?q=` with a
  stale-while-revalidate strategy: show the cached body immediately, refresh in
  the background.
- **Offline behaviour.** With no network the app renders the last-known arrivals
  and computes the age from the cached `serverTime`. Rows older than a threshold
  (say 10 minutes) are visually demoted to "last known", because a countdown
  ticking against data from half an hour ago is a lie told with confidence.
- **Icons** must be supplied by the user; they are the only asset this plan
  cannot generate. Maskable icons for Android adaptive launchers.
- **Not included:** push notifications, background sync, periodic background
  refresh. All ruled out by the no-notifications decision. iOS additionally
  requires Home Screen install before push works at all, which is a further
  reason to keep it out of the MVP.

---

## 11. Testing strategy

TDD throughout, per the standing project convention: write the failing test
first for each unit below.

The hard logic is no longer ours — TransitClock owns prediction. What remains and
must be tested is the **merge** (three differently-shaped archives into one) and the
**adapter** (TransitClock's response into our envelope, plus the scheduled
fallback). Both must be tested against **recorded real fixtures**, not synthetic
data: synthetic GTFS hides exactly the schema variance that caused the corrections
in §1.

- **Fixture capture.** A small script saves real upstream protobuf responses and
  the real static archives (including `rapid-rail-kl`) into `test/fixtures/`, committed to the repo.
  Deterministic tests replay them with a frozen clock. Capture each realtime feed
  once at peak hour and once late at night — counts differ by an order of
  magnitude (22 vs 100 observed at 23:30).
- **Unit: merge/normalise.** One test per row of the §5 normalisation table —
  synthesised `agency_id` for mrtfeeder, `stop_code` present-but-empty for
  rapid-bus-kl, missing `route_color`, `route_long_name` fallback for the display
  name, computed `shape_dist_traveled` for rapid-bus-kl and preserved upstream
  values for mrtfeeder, header-driven (not positional) parsing of the reordered
  `trips.txt`, GTFS times past `24:00:00`, single-digit-hour rail times,
  `__MACOSX/` zip metadata skipped, quoted commas.
- **Unit: merge safety.** The zero-overlap assertion on `route_id`, `stop_id`,
  `trip_id`, `shape_id` runs as a test on every import and **fails loudly** if
  upstream ever introduces a collision.
- **Unit: AVL merge.** Two fixture feeds merge into one `FeedMessage` with unique
  entity ids; a single feed failing yields the other's vehicles rather than an
  empty feed; header timestamp is the newest of the inputs.
- **Unit: sanitisation.** One test per rule in §7 that is still ours, including
  the Null Island coordinate, the zero-bearing-at-rest case, duplicate `trip_id`,
  and the 5-minute staleness cutoff.
- **Unit: rate-limit governor.** With a fake clock, more than 3.5 upstream calls
  in a minute results in skipped ticks and `stale: true`, never a request that
  would `429`. The activity gate keys on `/api/*` hits, **not** on TransitClock's
  `/avl` polling — a test must assert that continuous `/avl` traffic alone does
  not keep the upstream poller alive.
- **Unit: adapter + fallback.** TransitClock returns predictions → live rows with
  provenance and age. TransitClock returns nothing → headway window for a
  rapid-bus-kl stop, scheduled times for an mrtfeeder stop, and never a fabricated
  minute. Rail yields `scheduled_headway` windows (all 48 trips have
  `frequencies.txt` rows). Live rows sort above scheduled ones.
- **Unit: service day.** MYT date resolution across midnight and against a UTC
  container clock — the most likely source of a "wrong day" bug. Plus the
  mrtfeeder calendar-expiry case: when no service day matches today, the app
  reports "no scheduled service" rather than an empty list.
- **Integration:** `/api/stops/:id/arrivals` against a running TransitClock with
  fixture data imported, replaying recorded `/avl` output.
- **Not unit-testable, and the real gate:** TransitClock's prediction *accuracy*
  on this dataset. That needs the Phase 2 real-world check — predicted versus
  actual arrival for a sample of buses at different hours, with the error
  distribution recorded in the README.
- **Not tested:** visual appearance beyond the accessibility assertions in §9.
  That belongs to a later impeccable critique/audit pass, not to unit tests.

---

## 12. Open questions for implementation

1. **Stop-name quality.** `stop_name` values are uppercase Malay
   (`STESEN BRT SETIA JAYA`). Search must be diacritic- and case-insensitive, and
   the display casing should probably be title-cased. Decide whether to show the
   upstream string verbatim or normalise it.
2. **Headsign derivation.** Measured 2026-12-08: `trip_headsign` is empty for
   1,019 of 2,119 rapid-bus-kl trips (48%) and for 0 of 6,291 mrtfeeder trips.
   Deriving it from first/last stop names needs a direction convention check
   against `direction_id`, and must only run as a fallback.
3. **`arrival_time` vs `departure_time`.** Identical in the sampled rows. Confirm
   across both full datasets; if always equal, the merge can carry one value.
4. **Seremban's two operators.** `mybas-seremban-a` and `-b` must both be queried
   for complete coverage. Out of MVP scope, but the feed config should model
   "multiple feeds per city" from day one so it is not a refactor later. Note the
   AVL merge in §6 already generalises to N feeds, so this is cheaper than before.
5. **Whether the 4 req/min budget is per-family or per-IP across all families.**
   The rate-limit page's per-family table suggests separate budgets, but it never
   says so. Mitigated rather than resolved: total traffic is held to 2 req/min
   and the poller pauses during static imports, so the distinction cannot bite.
   Confirm by observation in Phase 2 if it ever matters.
6. **TransitClock state persistence.** Its Postgres 17 volume holds the imported
   agency. A host rebuild that loses the volume forces a full GTFS re-import
   before predictions work again. Decide between an attached volume (faster boot,
   more configuration) and boot-time import (slower, self-healing). The merged zip
   must be regenerable from upstream on demand either way.
   **Decided 2026-12-19 (Phase 5):** keep the attached Postgres volume; the daily
   re-import refreshes data and total volume loss is recovered by re-import.
7. **Hosting is constrained again.** The 60 s poll interval had made serverless
   viable; a long-running Core JVM plus Postgres 17 plus Tomcat is not a good fit
   for it. **Fly.io is no longer the recommendation either** — it has no native
   docker-compose support, and TransitClock ships compose plus `quickstart.sh`, so
   a plain Docker VPS in or near Singapore is the lower-impedance answer. See §3
   "Deployment strategy". Cloudflare Workers is ruled out. As of 2026-12-20 the
   Node app is deployed on Azure App Service with `LIVE_ENABLED=0`, which covers
   the application layer only, not the TransitClock stack.
8. **Whether the ~6-request burst is stable.** The token-bucket behaviour observed
   in the burst test is undocumented and could change. The governor is set to
   3.5 req/min so nothing depends on it, but do not "optimise" by spending the
   burst.
9. **Does TransitClock return anything for a stop with no matched vehicle?** The
   whole scheduled/headway fallback design (§6) assumes it does not. Verify early
   in Phase 2 — if it *does* return scheduled departures, our adapter gets simpler
   and §5's in-memory maps can shrink.
10. **TransitClock resource sizing.** Postgres 17 + Core JVM + Tomcat + our Node
    app on one host. Unmeasured; assume ≥2 GB RAM as a planning figure only. The
    shipped compose pins `agencyId = 1` and DB `wmata`, both of which must be
    edited. Establish the real memory floor during the **Phase 0** spike before
    choosing a host size.
11. **Does TransitClock handle frequency-based trips correctly?** rapid-bus-kl is
    almost entirely headway-based (`exact_times = 0`). TransitClock has
    frequency-aware code paths (`frequencybasedhistoricalaveragecachekeys` in its
    API), but whether it predicts sensibly for a feed with no absolute schedule is
    untested here. This is the single biggest accuracy unknown.
12. **Merged-agency correctness.** Two feeds with different schemas merged into
    one agency is unusual. Verify TransitClock's GTFS importer accepts the merged
    zip without warnings, and that predictions from both feeds appear under the
    single agency. If it rejects the merge, the fallback is two TransitClock
    stacks — roughly double the ops.
13. **GPL-3.0 hygiene.** Do not vendor TransitClock source into this repository.
    Consume it as a container built from its own repo, keep our code in a separate
    program talking over HTTP, and preserve its licence notices. Self-hosting does
    not trigger source-distribution obligations under GPL-3.0 (no network clause),
    but modifying *and distributing* it would.
