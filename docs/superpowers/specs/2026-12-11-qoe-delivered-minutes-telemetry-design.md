# Playback QoE + Delivered-Minutes Telemetry (TQ)

**Date:** 2026-12-11
**Status:** Proposed (design) — pending review
**Author:** brainstorming session (user-directed)
**Related:** [2026-12-11-cloudflare-stream-hybrid-video-hosting-design.md](./2026-12-11-cloudflare-stream-hybrid-video-hosting-design.md) (the lane split this measures), [2026-12-11-cloudflare-stream-hybrid-video-hosting.md](../../plans/2026-12-11-cloudflare-stream-hybrid-video-hosting.md) (the plan that landed the lanes), [media-delivery-hardening.md](../../security/media-delivery-hardening.md), [regional-readiness.md](../../runbooks/regional-readiness.md) (Eid/Friday spike windows), [ROADMAP.md](../../ROADMAP.md) §5–§6
**Scope:** Add **playback QoE and delivered-minutes telemetry** to the existing `analytics` module, measured per delivery lane (R2 self-hosted vs. Cloudflare Stream). Introduce a **Cloudflare K2 stream** as the durable ingest buffer for the high-volume QoE records, and an **in-app recurring consumer** that materializes queryable Postgres rollups the admin dashboard reads. This is **sub-project TQ**, the first of the re-sequenced "Posture 3 (pre-invest)" work (`Order A — Measure-first`): TQ → CMAF segment format → Stream ingestion readiness → *(gated)* per-title encoding.

---

## 1. Problem

The hybrid video design splits delivery across two lanes — self-hosted **R2** (free samples ≤720p, editorial) and **Cloudflare Stream** (paid/members-only up to 1080p, creator uploads) — but we **cannot see how either lane performs or what it costs**:

- **No quality picture.** We do not know startup time, rebuffering, the rendition viewers actually land on, or playback-failure/completion rates. The `analytics` events are **counts by name** only (`rebuffer`, `playback_start`, …) — there is no numeric measurement, so "quality of experience" is unmeasurable.
- **No delivered-minutes.** Nothing accumulates *played seconds* or *delivered bytes* per lane, so there is no denominator for cost.
- **No cost per lane.** R2 is egress-priced (`$/GB`) and Stream is per-minute-priced (`$/delivered-minute`); with no delivered volume and no rate model we cannot compute `$/delivered-hour` — the number that decides whether **per-title encoding** (PTE) is ever worth building and whether the **Stream lane** is economically viable.
- **Two lanes, two failure modes, no cross-check.** A paid viewer silently served the free lane (a lane misroute) is invisible today.

Every gated decision in the rest of Posture 3 depends on these numbers. TQ builds the measurement layer first.

## 2. Goals

1. **One QoE record per playback session**, lane-tagged, carrying: startup time, played seconds, delivered bytes, rebuffer count + seconds, selected/switch rendition height, playback failures, and completion.
2. **Full QoE stack** — per-lane and platform-wide **delivered-minutes**, **QoE percentiles** (startup P50/P95, rebuffer ratio), **failure rate**, **completion rate**, and **`$/delivered-hour`**, with **per-episode** drill-down.
3. **Reuse the existing measurement system.** Extend the `analytics` module — same taxonomy, same beacon transport, same repository pattern, same admin page. No parallel product-analytics stack.
4. **Introduce K2 as the durable ingest buffer** for QoE records, so beacons survive Eid/Friday spikes and are replayable, decoupled from the database write path.
5. **Keep attribution unspoofable.** The acting member is resolved server-side from the cookie (unchanged); the client never carries `userId`.
6. **Make the cost number honest and swappable** — a config-driven rate table behind a seam, replaceable by a real billing feed later.
7. **Flag lane mismatches** — the client reports the lane it played and the server stamps the expected lane, so a silent fallback is observable.

## 3. Non-goals

- **Multi-CDN, DRM/CENC, dual-manifest DASH** — all remain threshold-gated; explicitly excluded (see §11).
- **Per-title encoding (PTE)** — this spec *produces the data that would justify it*; it does not implement it.
- **CMAF/fMP4 segment format** — that is the next sub-project (CMAF), not TQ.
- **A real billing integration** — the rate table is a configuration estimate with a seam, not the Cloudflare invoice.
- **Edge ingest** — the beacon terminates at the origin route, not a Worker (see §6, D6).
- **Measuring the `file` (direct-URL) lane** — deprecated; not instrumented.
- **Creator-scoped analytics (D11)** — the storage and lane dimension here make it possible later; this spec does not build the creator view.

## 4. Decisions log

| # | Decision | Chosen | Rationale |
|---|---|---|---|
| D1 | Scope | Full QoE stack + delivered-minutes + `$/delivered-hour`, per lane | The gating metrics for the rest of Posture 3 — the whole point of measuring first |
| D2 | Placement | **Extend the existing `analytics` module** | One measurement system to reason about; the beacon, taxonomy, repo, and admin page already exist |
| D3 | Metric set | Lane-tagged delivered-minutes, startup, rebuffer, rendition/bitrate, failure & completion rates, per-episode percentiles | Enough to gate PTE and Stream economics with no speculative metrics |
| D4 | Sink | **Introduce Cloudflare K2** as the durable ingest buffer | Decouples the high-volume QoE write path from Postgres; absorbs spikes; replayable. K2 is a *log*, not a query store |
| D5 | Materialization | **K2 → in-app recurring consumer → Postgres rollups** | K2 cannot answer `GROUP BY`/percentiles; rollups must be materialized into a queryable store |
| D6 | Ingest path | Existing origin route `POST /api/analytics/events` **produces to K2 server-side**; K2 stays private (`authentication: true`) | Preserves the "server resolves the acting member" invariant; keeps the beacon unchanged; no public write endpoint |
| D7 | Lane attribution | **Client-reported lane + server-stamped expected lane + `laneMismatch` flag** | Catches silent lane fallbacks (a paid viewer served the free lane) — one of the two-lane weaknesses |
| D8 | Cost model | **Config-driven rate table behind a seam**; billing feed later | Deterministic, unit-testable, honest about being an estimate |
| D9 | K2 path scope | **Only QoE events take the K2 path**; funnel events (`checkout_success`, …) keep writing to Postgres directly | Minimal blast radius; the K2 buffer is justified by the one high-volume workload |
| D10 | Rollup model | **Per-session rows (exact) + minute/hour aggregates (fast reads)**; idempotent by deterministic session id | Exact `percentile_cont` and per-episode distributions *and* cheap dashboard reads; K2 is at-least-once with no dedupe, so the consumer dedupes |
| D11 | Consumer home | **In-app recurring job** in `app/scheduler`, under the existing Postgres leader lock | House convention: "no cron service, a queue, or a second system to run" (`recurring-job-runner.ts`) |
| D12 | Retention | K2 raw **7 days**; `qoe_sessions` **90 days**; minute/hour rollups **indefinite** | Raw is transient; the durable numbers are the rollups |
| D13 | Failure posture | Beacon loss tolerated; consumer lag = dashboards lag one tick; a consumer batch failure is contained and redelivered | Telemetry must never disturb playback; staleness is acceptable, loss is not |

## 5. Current-state audit — what already helps, what must change

**Already helps (reuse as-is):**

- **The beacon client.** `emitPlaybackEvent` (`src/modules/experience/ui/consumer/playback-events.ts`) sends `navigator.sendBeacon` to `POST /api/analytics/events`, with a `fetch(keepalive)` fallback; a dropped send is swallowed.
- **The record route + actor resolution.** `app/api/analytics/events/route.ts` is public by design, resolves the acting member from the cookie via `resolveOptionalAnalyticsActor` (`app/api/analytics/analytics-actor.ts`), and never reads `userId` from the body.
- **The taxonomy + service + repository.** `ANALYTICS_EVENT_NAMES` / `AnalyticsEvent` / `AnalyticsRepository` (`src/modules/analytics/domain/analytics-types.ts`), `recordEvent` (`src/modules/analytics/application/analytics-service.ts`), and the Postgres driver (`src/modules/analytics/infrastructure/postgres-analytics-repository.ts`) with `countEventsByName` / `countDistinctSessions`.
- **The scheduler.** `startRecurringJobs` + `RecurringJob` + leader lock (`app/scheduler/recurring-job-runner.ts`), the registry (`app/scheduler/scheduled-jobs.ts`), and the sibling background job pattern (`app/scheduler/transcode-runner.ts`).
- **The player's signals.** `watch-player.tsx` drives **hls.js** with `hls.levels`, `MANIFEST_PARSED`, `canplay`, error handling, `pickCappedLevelIndex`, and an existing completion ratio — every QoE metric has a real measurement point.
- **The lane discriminator.** `resolvePlaybackSource` (`src/modules/experience/ui/consumer/playback-source.ts`) already distinguishes `{ kind: "hls" }` from `{ kind: "stream" }`.

**Must change:**

- **The taxonomy has no numeric/`lane` measurement.** Current events are counts; QoE needs a session-summary event with numeric `properties` and a lane.
- **The route writes straight to Postgres.** QoE records must instead **produce to K2** (D6, D9).
- **No K2 stream, client, or consumer.** Nothing talks to K2 today.
- **No QoE rollup tables or queries.** `qoe_sessions` and the rollups do not exist.
- **No cost model.** No rate table, no `$/delivered-hour`.
- **The admin analytics page has no QoE panels** (see `src/modules/analytics/application/analytics-dashboard.ts`, `app/(staff)/admin/analytics/page.tsx`).

## 6. Target design

### 6.1 End-to-end data flow

```
watch-player (hls.js)
  └─ emitPlaybackEvent("qoe_summary", {
        lane, startupMs, playedSeconds, deliveredBytes,
        rebufferCount, rebufferSeconds, renditionHeight,
        renditionSwitches, failures, completed })
       └─ sendBeacon → POST /api/analytics/events            [transport unchanged]
            ├─ resolve actor from cookie                     [unchanged]
            ├─ zod-validate the QoE payload
            ├─ stamp expectedLane (episode.videoProvider) + laneMismatch
            └─ produce record → K2 stream                    [new: server-side HTTP produce]
K2 stream "okkhor_qoe"   (durable buffer; retention 7d)
  └─ subscription "rollup"
       └─ createQoeRollupRecurringJob (app/scheduler, leader-locked)
            └─ drains a bounded batch → ack/nack the lease
                 └─ Postgres: qoe_sessions (exact) + qoe_rollup_{minute,hour} (fast reads)
                      └─ admin analytics page reads Postgres  [extend existing page]
```

Funnel events are unaffected: for a non-QoE event name the route records exactly as today (D9).

### 6.2 Measurement schema (client → route)

A new analytics event name **`qoe_summary`**, added to `ANALYTICS_EVENT_NAMES` (`src/modules/analytics/domain/analytics-types.ts`), emitted on session end and on a periodic snapshot. Its `properties` (all numeric except `lane`/`completed`):

| field | meaning | hls.js source |
|---|---|---|
| `lane` | `"hls"` \| `"stream"` — the lane the player mounted | `resolvePlaybackSource` result |
| `startupMs` | play-intent → first `canplay` | `canplay` timestamp minus intent |
| `playedSeconds` | accumulated played time | `timeupdate` deltas |
| `deliveredBytes` | bytes pulled from the lane | `Hls.Events.FRAG_LOADED` stats |
| `rebufferCount` / `rebufferSeconds` | stalls and their duration | `waiting` / `playing` |
| `renditionHeight` | final selected rendition | `Hls.Events.LEVEL_SWITCHED` + `hls.levels` |
| `renditionSwitches` | number of level switches | `LEVEL_SWITCHED` count |
| `failures` | fatal/terminal errors in the session | existing hls `ERROR` handling |
| `completed` | reached the completion ratio | existing completion logic |

The **route** stamps two server-authoritative fields onto the record before producing it: `expectedLane` (from the episode's `videoProvider` → `hls|stream`) and `laneMismatch` (`lane !== expectedLane`). `userId` continues to come from the cookie only.

### 6.3 K2 stream

- `name: okkhor_qoe`
- `retention_seconds: 604800` (7 days — raw is transient; the rollups are durable)
- HTTP input **enabled + `authentication: true`** — produced **only** by our server (no browser direct produce, no CORS origin, no public endpoint)
- `worker_binding: disabled`
- Endpoint `https://<STREAM_ID>.k2.cloudflarestorage.com/produce`; record `content` is the JSON payload, base64-encoded, with routing `headers` (`event-type: qoe_summary`, `lane`).
- Consumed through a **subscription named `rollup`** (created once on the stream), which the rollup consumer drains (§6.5).
- **Limits respected:** ≤10 GB/account, 20 streams/account, 30 MB/s/stream, record ≤1 MB, 5 MB/request (K2 public beta).
- Env: `QOE_K2_STREAM_ID`, `QOE_K2_SUBSCRIPTION_ID`, `QOE_K2_API_TOKEN`, resolved by a `resolveQoeConfig()` mirroring `resolveStreamConfig` (`src/modules/media/domain/media-config.ts`) — dark unless all three are set.

### 6.4 Produce path (route change)

`recordEvent` (`src/modules/analytics/application/analytics-service.ts`) branches on the event name:

- **non-QoE** → unchanged: `getAnalyticsRepository().recordEvent(event)`.
- **`qoe_summary`** → `getQoeSink().produce(record)` (a K2 producer). The route still returns `202` with an id; the id is generated at produce time.

The K2 producer is a thin client (`src/modules/analytics/infrastructure/qoe-k2-sink.ts`) that POSTs `{ records: [{ content, headers }] }` with `Authorization: Bearer <token>`, reads K2's `{ success, error: { code, message, retryable } }` envelope, and retries **only** when `error.retryable === true` — falling back to the HTTP status only when no error object is present. `10212` (unknown outcome) is `retryable: false` and is **never** retried, since K2 does not deduplicate. It surfaces an error otherwise and is injectable so unit tests mock `fetch`.

### 6.5 Materialization — the consumer

`createQoeRollupRecurringJob()` (`app/scheduler/qoe-rollup-runner.ts`), registered in `scheduled-jobs.ts`, in the shape of `createTranscodeRecurringJob`:

- Each tick, **consume** a bounded batch from the K2 subscription (`POST /subscriptions/<SUBSCRIPTION_ID>/consume` with `{ worker_id, max_records }`, `max_records` ≤ 10 000, ≤10 MB/response); the records are read from the response's `result.records` and the batch token from `result.batch_id`.
- **Dedupe** by a deterministic session id (`sessionId` + a client sequence) via `ON CONFLICT DO NOTHING` — K2 is at-least-once and does **not** dedupe.
- **Upsert** each record into `qoe_sessions`, and increment the `qoe_rollup_minute` / `qoe_rollup_hour` rows for the record's `(bucket_start, lane, episode_id)`.
- **Ack** the batch on success; **nack** (or let the lease expire) on a contained failure so the batch is redelivered — both at `POST /subscriptions/<SUBSCRIPTION_ID>/batches/<BATCH_ID>/{ack,nack}` with `{ worker_id }`.
- Runs under the Postgres leader lock so only one instance drains at a time; a failure is logged and swallowed, never stopping the tick.

### 6.6 Data model (Postgres)

- **`qoe_sessions`** — one row per session: `id` (deterministic), `user_id`, `episode_id`, `lane`, `expected_lane`, `lane_mismatch`, `startup_ms`, `played_seconds`, `delivered_bytes`, `rebuffer_count`, `rebuffer_seconds`, `rendition_height`, `rendition_switches`, `failures`, `completed`, `occurred_at`. Retained 90 days.
- **`qoe_rollup_minute`** / **`qoe_rollup_hour`** — `bucket_start`, `lane`, `episode_id` (nullable = platform rollup), `sessions`, `delivered_seconds`, `delivered_bytes`, `rebuffer_count`, `rebuffer_seconds`, `failures`, `completions`, `mismatches`. Retained indefinitely.
- Exact `percentile_cont` (startup P50/P95) and per-episode distributions come from `qoe_sessions`; fast dashboard aggregates come from the rollups.

### 6.7 Cost model

`resolveQoeRates()` reads `QOE_R2_EGRESS_USD_PER_GB` and `QOE_STREAM_USD_PER_MINUTE` behind a seam:

- **R2 lane** cost = `delivered_bytes` × `QOE_R2_EGRESS_USD_PER_GB`.
- **Stream lane** cost = `delivered_seconds / 60` × `QOE_STREAM_USD_PER_MINUTE`.
- **`$/delivered-hour`** per lane = `cost(lane) / (delivered_seconds / 3600)`.

The seam is where a real Cloudflare usage/billing feed replaces the constants later.

### 6.8 Admin surface

Extend `analytics-dashboard.ts` and the `/admin/analytics` page with QoE panels: per-lane delivered-minutes, `$/delivered-hour`, startup/rebuffer percentiles, failure and completion rates, and lane-mismatch count, plus per-episode drill-down. New repository methods: `qoeSummary(window, lane?)`, `perEpisodeQoe(window, episodeIds)`.

## 7. Failure modes

- **Dropped beacon** — tolerated by design; the client already swallows a failed send (`playback-events.ts`: "telemetry must never disturb playback").
- **Duplicate delivery** — K2 at-least-once and no dedupe; the deterministic session id + `ON CONFLICT` makes the rollup idempotent.
- **Consumer lag / downtime** — dashboards lag by up to a tick; the K2 buffer (7d) absorbs the gap and replays on recovery.
- **Consumer batch failure** — contained per batch; the lease is not acked, so K2 redelivers.
- **K2 unconfigured** — `resolveQoeConfig()` returns `undefined`; the QoE path is dark and the dashboard shows no QoE (mirrors the Stream-lane dark-unless-configured posture).
- **K2 beta limits** — one stream, 7-day retention; well within 20 streams / 10 GB at our volume.

## 8. Testing

- **Unit:** the extended zod schema (numeric QoE fields, `lane` enum); lane stamping + `laneMismatch`; `resolveQoeRates` and `$/delivered-hour` math; rollup aggregation math; the K2 producer (mocked `fetch`, `retryable` vs. terminal errors).
- **Integration:** route produces a `qoe_summary` to K2 (mocked sink) and returns `202`; a non-QoE event still writes to Postgres directly; the consumer drains a fake K2 batch and upserts `qoe_sessions` + rollups **idempotently** (a replayed batch does not double-count); the dashboard query returns per-lane summaries.
- **Regression:** the existing suite (1707 tests) stays green; the analytics module's existing behavior is unchanged for non-QoE events.

## 9. Rollout

1. Stream + sink + schema + route branch (QoE path dark unless `QOE_K2_*` is set).
2. Consumer + `qoe_sessions` / rollups migration.
3. Cost model + repository queries.
4. Dashboard panels.

Each step is independently shippable and dark-able.

## 10. Open questions

- **Percentile source.** Exact percentiles read from `qoe_sessions` (90d). If 90-day retention proves too short for a year-over-year view, add startup-time histograms to the *indefinite* rollups as a durable fallback (approximate P50/P95). Decided in favour of exactness now; revisit only if retention forces it.
- **Snapshot cadence.** How often the periodic mid-session `qoe_summary` fires (a session that never ends cleanly must still report). Leaning to a fixed interval plus a final flush on `pagehide`.
- **Byte accounting on Stream.** `deliveredBytes` is collected on both lanes, but the Stream lane is priced by minute; bytes are retained for cross-lane volume comparison only.

## 11. Deferred (threshold-gated)

- **Real billing ingestion** — replace the `resolveQoeRates` seam when delivered spend is material.
- **K2 retention tuning** — extend beyond 7 days only if replay needs grow.
- **Edge ingest** — terminate the beacon at `media-edge` instead of the origin when origin load justifies it.
- **Multi-CDN, DRM/CENC, DASH** — unchanged from the fork table; still threshold-gated and out of scope.
