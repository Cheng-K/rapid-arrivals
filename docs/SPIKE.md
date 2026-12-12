# Phase 0 spike — TransitClock against `rapid-bus-kl`

Run on 2026-12-12 against commit `5ac88a44fa55c2305ee84bad2c386427c25c2017`
of `OneBusAway/trip-updates`, using the captured fixture
`test/fixtures/static/rapid-bus-kl.zip`. Deployment config lives in
`.deploy/conf/`.

## Verified

| Fact | Value |
| --- | --- |
| Stack | Postgres 17 + Core JVM + Tomcat 11, all healthy |
| Memory | Core 2.15 GiB (shipped `-Xmx6g`), Tomcat 446 MiB, DB 109 MiB |
| GTFS import | 4,111 stops, 2,116 trips, 2,116 blocks, 6,810 stop paths |
| AVL | 64–99 reports parsed per poll, ~54 kept after sanitisation |
| Matching | 35 temporal matches in the first two minutes, nearest `distanceToSegment` 1.89 m |
| Predictions | 1,437 rows; API returns live ETAs, e.g. stop `1000846`, route 771, vehicle `JRJ7842`, ETA ~29 min |
| No-vehicle stop | returns `pred: []` — the scheduled/headway fallback is ours, as the architecture assumes |

Working endpoint shape (JSON only; `?format=human` returns 500):

```
/api/v1/key/<key>/agency/1/command/predictions?s=<stopId>&numPreds=6
/api/v1/key/<key>/agency/1/command/predictionsByLoc?lat=&lon=&maxDistance=
/api/v1/key/<key>/agency/1/command/gtfs-rt/tripUpdates
```

## What had to be changed from the shipped defaults

- `feedPollingRateSecs` 5 s → **60 s** (5 s is 12 req/min against a 4 req/min ceiling).
- AVL bounding box → Klang Valley `2.5–4.0 / 100.5–102.5`. The shipped default
  (`minLatitude=15`, `maxLongitude=-60`) silently discards every Malaysian
  vehicle while logging success.
- Log directory `/var/log/transitclock/1/core/YYYY/MM/DD/` created and made
  writable, otherwise Core produces no diagnostics at all.
- DB password ≤ 31 characters: `WebAgencies.dbEncryptedPassword` is `varchar(60)`
  and jasypt's output grows in 8-character steps, so a 32-character password
  overflows during `CreateWebAgency`.

## Open gate: accuracy is NOT yet measured

TransitClock is proven to return predictions on this data. It is **not** proven
that those predictions are accurate. Until the table below is filled from real
buses, no accuracy claim may be made anywhere in the project.

Procedure: pick a stop served by a route with a matched vehicle, record the
predicted arrival, then record the actual arrival. Repeat at a peak hour and a
quiet hour.

| Date | Stop | Route | Hour | Predicted | Actual | Error |
| --- | --- | --- | --- | --- | --- | --- |
| _pending_ | | | | | | |

## Not tested here

- Merged two-feed agency (this spike is single-feed, as the plan specifies).
- Frequency-based trip accuracy (`noSchedule=true` trips do produce predictions,
  but whether they are good is part of the accuracy gate above).