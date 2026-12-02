# Spec: Media Delivery Hardening — A Fail-Soft Boundary for Protected HLS Delivery

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Source of intent:** Brainstorming session — "how to make it more robust" (scope decision: **End-to-end delivery**; drivers: **availability/resilience, security/content protection, operability/debuggability, pre-launch hardening**; blast radius: **App tier only**; approach: **A — Fail-soft boundary**).
- **Related ADRs:** `ADR-001` (modular monolith), `ADR-002` (Next.js App Router), `ADR-003` (Cloudflare R2 for assets), `ADR-004` (PostgreSQL as source of truth).
- **Related docs:** [2026-12-02-phase-one-launch-design.md](2026-12-02-phase-one-launch-design.md) §4.2 (protected HLS delivery), §4.3 (adaptive pipeline), §4.5 (CDN), §7 (cost model), §9 (risk: signed-URL mechanics); [media-ingestion-slice.md](../../architecture/media-ingestion-slice.md); [2026-12-03-bkash-robustness-design.md](2026-12-03-bkash-robustness-design.md) (the resilience-pattern sibling).
- **Supersedes:** none. **Hardens** §4.2/§4.3 of `2026-12-02-phase-one-launch-design.md` — the delivery chain that spec introduced.

## 1. Purpose

The protected HLS delivery chain works end-to-end today: a membership-checked route brokers a personalized master playlist, variant playlists sign their own short-lived segment URLs, and the player consumes them. That happy path is proven.

This spec hardens the chain around that happy path. The failure modes that matter are **not** "the feature is missing" — they are "R2 hiccups for 30 seconds and every viewer sees an unlogged 500", "one segment signature fails and the whole playlist is discarded", "the player treats a recoverable network blip as terminal", and "an operator cannot answer 'is delivery healthy right now?'". The goal is a delivery chain that **degrades gracefully, recovers in the player, and is observable** — delivered as thin, independently shippable increments (§6).

The scope decisions taken during brainstorming were: focus on **end-to-end delivery**, driven by **all four** concerns (availability, security/content protection, operability, pre-launch hardening), with the blast radius limited to the **app tier** (no infrastructure change), using **approach A — a fail-soft boundary**.

## 2. Current state and gaps (evidence-backed)

The delivery chain today is:

- `app/api/media/hls/[episodeId]/hls-broker.ts` (new) — `authorizeHlsEpisode(...)` (membership check), `hlsNotFound()`, `hlsPlaylistResponse()`, and `SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60`.
- `app/api/media/hls/[episodeId]/master.m3u8/route.ts` — reads the master playlist from R2, rewrites variant-playlist URIs to the gated app route and signs every other URI.
- `app/api/media/hls/[episodeId]/[rendition]/index.m3u8/route.ts` — reads one variant playlist, validates the rendition segment with `^[a-zA-Z0-9_-]+$`, and signs its segment URIs.
- `src/modules/media/application/hls-playlist.ts` — `rewriteHlsPlaylist({ playlist, basePrefix, sign })`, a pure rewriter that `await`s `sign` per bare URI line, serially.
- `src/modules/media/infrastructure/r2-object-store.ts` + `sigv4.ts` — `getObject` throws on any non-404; `presign` builds a SigV4 URL with `OPERATION_URL_TTL_SECONDS = 60`.
- `src/modules/experience/ui/consumer/watch-player.tsx` — hls.js (`enableWorker: true`) for non-Safari, native HLS on Safari; the fatal-error handler emits `playback_start_failure` and sets `failed(true)` with **no recovery**.
- `app/scheduler/transcode-runner.ts` — writes each output object with `store.putObject(key, bytes, contentType, cacheControl)` where `cacheControlForHlsObject` returns `"public, max-age=31536000, immutable"` for `.ts`/`.m4s` and `"private, no-store"` for `.m3u8`.

| # | Gap | Evidence | Consequence |
|---|---|---|---|
| G1 | **The broker routes have no fault boundary** | `master.m3u8/route.ts` and `[rendition]/index.m3u8/route.ts` call `store.getObject(...)` with no `try`/`catch`; R2 has no timeout | An R2 5xx/timeout becomes an **unlogged 500**; the viewer sees a dead player and no operator sees a signal |
| G2 | **One failed signature discards the whole playlist** | `rewriteHlsPlaylist` awaits `sign` per URI with no per-URI tolerance; a throw rejects the whole rewrite | A single transient presign failure takes the entire playlist offline for that request |
| G3 | **The R2 client has no timeout and no retry** | `r2-object-store.ts` `getObject`/`putObject` call `fetch` directly; `sigv4.ts` presigning is local but the S3 calls are not bounded | A slow R2 connection pins a request until the platform kills it; a transient 5xx fails a user permanently |
| G4 | **The player treats every fatal hls.js error as terminal** | `watch-player.tsx` fatal handler emits `playback_start_failure` + `setFailed(true)` with no branch on `error.type` | A recoverable network error (a dropped segment, a stale playlist) forces a full reload instead of a self-heal |
| G5 | **A 4 h segment TTL has no reload path** | `SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60`; a viewer who pauses past the TTL then resumes hits a 403 on segments, and nothing re-fetches the playlist | Long-session and resume-from-`watch_progress` viewers can hit an unrecoverable 403 wall |
| G6 | **Cache-Control on transcode outputs is unreviewed for re-transcode** | `cacheControlForHlsObject` returns a 1-year `immutable` header for `.ts`/`.m4s` keyed by `buildTranscodeOutputKey` | Re-transcoding in place (new ladder rung, corrected source) is **invisible** behind `immutable` for up to a year |
| G7 | **Delivery emits no logs and no health signal** | The broker routes, the rewriter, and the R2 store emit nothing; `/api/health/ready` probes only PostgreSQL | There is no `[media]` trail for an incident and no delivery-specific readiness surface |

**The fact that shapes the design:** G1–G3 are all **app-tier** fault-tolerance gaps — they can be closed without touching R2, Caddy, or the transcode scheduler. G4–G5 are **client** resilience. G6–G7 are **operability**. Approach A treats the broker as a **fail-soft boundary**: every external failure is caught, classified, logged, and answered with a controlled response the player can react to — never an unlogged 500.

## 3. Decisions taken

| # | Decision | Rationale |
|---|---|---|
| D1 | **Approach A — fail-soft boundary, app tier only.** | User decision. The broker becomes the single place where R2 failures are caught and classified; no infrastructure change. |
| D2 | **One spec, seven thin increments.** | User decision. Each increment is independently shippable and reversible (§6). |
| D3 | **A shared `[media]` logger mirroring `payment-log.ts`.** | User decision. Matches the repo's `[module]`-prefixed `console.*` convention (`logPaymentEvent`); no logger library. |
| D4 | **Per-URI signature tolerance in the rewriter.** Failing URIs are dropped (and logged); the rest of the playlist survives. | User decision. Availability first: a partial playlist that plays is better than a perfect playlist that 500s. |
| D5 | **Bounded timeout + retry on the R2 client.** Idempotent GET/HEAD retry; PUT/DELETE do not retry. | User decision. Mirrors the bKash policy (read-safe retries, writes never). |
| D6 | **The player classifies fatal errors and attempts bounded recovery** before surfacing the failure UI. | User decision. `Hls.ErrorTypes.NETWORK_ERROR` → `startLoad()` retry; `MEDIA_ERROR` → `recoverMediaError()`; only after the retry budget is exhausted is the failure terminal. |
| D7 | **403 on a segment re-fetches the playlist once**, then fails. | User decision. Closes G5 without lengthening the TTL (the security/availability trade-off §4.6 keeps the short TTL). |
| D8 | **The `immutable` header is scoped to content-addressed keys.** Re-transcode writes a new key (or bumps a version segment); it never overwrites a key served `immutable`. | User decision. Closes G6 by contract rather than by shortening a cache lifetime that CDN egress depends on (`§7` of the launch spec). |
| D9 | **Delivery health is a new readiness sub-signal**, not a new endpoint. | User decision. `GET /api/health/ready` gains a delivery check; the existing probe contract is preserved. |

## 4. Design

### 4.1 Component map

| Component | Location | Responsibility |
|---|---|---|
| Media logger | `src/modules/media/infrastructure/media-log.ts` (new) | `logMediaEvent(event, fields)` → `[media]` JSON lines; `level: "error"` → `console.error` |
| Fault boundary | `app/api/media/hls/[episodeId]/hls-broker.ts` | `withDeliveryFaultBoundary(fn)` wrapper: catch, classify, log, return a controlled response |
| Resilient rewriter | `src/modules/media/application/hls-playlist.ts` | Per-URI `try`/`catch`; drop + log failed URIs; return `{ playlist, dropped }` |
| Bounded R2 client | `src/modules/media/infrastructure/r2-object-store.ts` | `AbortController` timeout + bounded retry on idempotent operations |
| Player recovery | `src/modules/experience/ui/consumer/watch-player.tsx` | `error.type` classification + bounded self-heal before the failure UI |
| Key contract | `app/scheduler/transcode-runner.ts` | Content-addressed output keys; `immutable` only on versioned keys |
| Delivery health | `app/api/health/ready/route.ts` + `src/modules/media/infrastructure/delivery-health.ts` (new) | A cheap "can the broker read a known object?" probe |

### 4.2 The fail-soft boundary (G1)

`withDeliveryFaultBoundary` wraps the body of both broker routes. It catches `MediaError` (the module's existing error type, `src/modules/media/domain/media-errors.ts`) and unknown throws, and maps them to a **controlled response**:

| Failure | Response | Log event |
|---|---|---|
| Membership check fails | unchanged (`401`/`403` from `authorizeHlsEpisode`) | `hls_denied` |
| Object missing (404) | `404` (today's `hlsNotFound()`) | `hls_missing` |
| R2 5xx / timeout / unknown | `503` + `Retry-After: 5` | `hls_upstream_error` (`level: "error"`) |

The key property: **the boundary never leaks a raw 500**. A 503 with `Retry-After` is a response the player can act on (§4.5) and a signal an operator can alert on. `MediaError` gains one code, `MEDIA_DELIVERY_UNAVAILABLE` (503), so the boundary is expressed with the module's existing convention rather than ad-hoc status codes.

### 4.3 Resilient playlist rewriting (G2)

`rewriteHlsPlaylist` changes from "await every `sign` or reject" to "sign-tolerantly":

- Each bare-URI line is signed inside its own `try`/`catch`.
- A URI that fails to sign is **dropped from the output** and recorded (`{ key, error }`).
- The function returns `{ playlist, dropped }`; the route logs `hls_playlist_partial` with the drop count when `dropped.length > 0`.
- `URI="…"` attributes (e.g. `EXT-X-KEY`/`EXT-X-MAP`) are treated the same way.

A playlist with **zero** surviving URIs is a real failure: the route answers `503` (via the boundary, §4.2) rather than serving an empty playlist. The comment lines, tags, and absolute URIs continue to pass through untouched, exactly as today — the change is *only* the per-URI tolerance and the richer return shape.

### 4.4 Bounded R2 client (G3)

`r2-object-store.ts` wraps each S3 call in an `AbortController` timeout (`R2_OPERATION_TIMEOUT_MS`, default 5 000) and applies a bounded retry:

- **Retry** (up to `R2_MAX_RETRIES = 2`, exponential backoff): `getObject`, `headObject` — idempotent reads.
- **No retry**: `putObject`, `deleteObject` — writes.
- A timeout or exhausted retry surfaces as a `MediaError` with `MEDIA_DELIVERY_UNAVAILABLE`, which §4.2's boundary turns into the 503.

Presigning (`presign*`) stays **local and synchronous** — `sigv4.ts` computes a signature from the URL and clock; it never calls the network, so it needs no timeout. Only the whole-object `fetch` calls are bounded.

### 4.5 Player error taxonomy and recovery (G4, G5)

The fatal-error handler in `watch-player.tsx` branches on `data.type` before surfacing `failed`:

| hls.js fatal | First action | If it recurs (past the retry budget) |
|---|---|---|
| `NETWORK_ERROR` | `hls.startLoad()` (re-request the current fragment/playlist) | emit `playback_start_failure`, `setFailed(true)` |
| `MEDIA_ERROR` | `hls.recoverMediaError()` | same |
| other | — | same |

Two support pieces:

- **A 403 handler.** When a request for a segment/playlist returns 403, the player calls `hls.loadSource(src)` once to re-broker the (re-signed) playlist — this is D7 and closes G5. A second 403 is terminal.
- **The retry budget** is a small counter (`PLAYBACK_RECOVERY_ATTEMPTS = 2`) reset on a successful `canplay`, so a long-but-healthy session is not penalised.

Every recovery attempt emits a `playback_recovery` event through the existing `emitPlaybackEvent` seam (`playback-events.ts`), so self-heals are measurable rather than silent.

### 4.6 Key contract and cache lifetimes (G6)

Delivery keeps the **short segment TTL** (4 h) — lengthening it would weaken the sharing/protection trade-off noted in `2026-12-02-phase-one-launch-design.md` §9. Instead, G6 is closed by the **key contract**:

- Transcode output keys are **content-addressed** (the key embeds a source/version token). `buildTranscodeOutputKey` already normalises paths; it gains the version token.
- `cacheControlForHlsObject` keeps `"public, max-age=31536000, immutable"` for `.ts`/`.m4s` **only** because those keys are now immutable by construction.
- Re-transcoding (a new ladder rung, a corrected source) writes a **new key**; the old key is superseded, not overwritten. `immutable` is never a lie.

This is a **contract**, enforced by a unit test that asserts two different transcode versions never produce the same output key. It changes no cache header and therefore no CDN behaviour.

### 4.7 Delivery logging and health signal (G7)

**Logging.** A new `src/modules/media/infrastructure/media-log.ts` mirrors `payment-log.ts` exactly:

```ts
export type MediaLogEvent =
  | "hls_denied" | "hls_missing" | "hls_upstream_error"
  | "hls_playlist_partial" | "hls_served"
  | "r2_retry" | "r2_timeout";

export function logMediaEvent(event: MediaLogEvent, fields: Record<string, unknown>): void {
  const line = `[media] ${JSON.stringify({ event, ...fields })}`;
  if (fields.level === "error") console.error(line); else console.info(line);
}
```

The broker logs `hls_served` (with `rendition`, `segmentCount`, `durationMs`) on success and `hls_upstream_error` on failure, so an operator can see both delivery volume and delivery failures.

**Health.** `GET /api/health/ready` gains a **delivery sub-signal**: `delivery-health.ts` exposes `checkDeliveryHealth()` which, in production with an R2 driver configured, performs a single cheap, bounded `headObject` (or a `getObject` of a tiny sentinel) against a well-known key and reports `ok`/`degraded`. The response body becomes:

```json
{ "status": "ready", "database": "connected", "delivery": "ok", "checkedAt": "…" }
```

`delivery: "degraded"` does **not** by itself force a 503 (the DB is the hard dependency); it is an observable signal. The probe is `runtime = "nodejs"`, `dynamic = "force-dynamic"` — unchanged.

## 5. Non-goals

- **No infrastructure change.** No Caddy, docker-compose, R2 bucket policy, or DNS change. This is app-tier only (D1).
- **No change to the segment TTL.** Lengthening it is explicitly rejected (D7 / §4.6).
- **No change to the transcode ladder or ffmpeg pipeline.** Only the output **key** gains a version token (§4.6).
- **No new monitoring stack.** Delivery health uses the existing readiness endpoint and `console` logs (D3, D9).
- **No multi-CDN or failover origin.** Out of scope for a single-region R2 delivery.

## 6. Increments

| # | Increment | Depends on | Closes | Ships |
|---|---|---|---|---|
| 1 | **Media logger** (`media-log.ts`) | — | G7 (logs) | The `[media]` seam everything else logs through |
| 2 | **Bounded R2 client** (timeout + retry) | 1 | G3 | Timeout + bounded retry; `r2_retry`/`r2_timeout` logs |
| 3 | **Fail-soft boundary** (`withDeliveryFaultBoundary` + `MEDIA_DELIVERY_UNAVAILABLE`) | 1, 2 | G1 | No unlogged 500 from the broker |
| 4 | **Resilient rewriter** (per-URI tolerance) | 1 | G2 | `{ playlist, dropped }`; `hls_playlist_partial` |
| 5 | **Player recovery** (error taxonomy + 403 reload) | 3, 4 | G4, G5 | Self-heal before the failure UI; `playback_recovery` |
| 6 | **Key contract** (versioned transcode keys) | — | G6 | Immutable keys are immutable by construction |
| 7 | **Delivery health** (`/api/health/ready` sub-signal) | 2, 3 | G7 (health) | `delivery: ok\|degraded` |

Each increment is independently shippable: 1 is pure addition; 2–4 change only media-module internals behind existing seams; 5 is client-only; 6 is a scheduler key change with a unit test; 7 adds one field to a response body.

## 7. Testing

- **Unit — logger:** `logMediaEvent` prefixes `[media]` and routes `level: "error"` to `console.error` (mirrors the `payment-log` test).
- **Unit — rewriter:** a `sign` that throws for one URI yields a playlist containing the survivors plus a `dropped` entry; an all-throw `sign` yields zero URIs (route-level 503 covered by an integration test).
- **Unit — R2 retry:** a `fetch` that fails once then succeeds is retried for `getObject` and **not** retried for `putObject`; a timeout aborts.
- **Unit — key contract:** two transcode versions of the same episode never collide on an output key.
- **Integration — broker fault boundary:** with the object store stubbed to throw, `master.m3u8` and the variant route answer `503` (not 500) and emit `hls_upstream_error`.
- **Integration — existing HLS route suite:** the 403 / traversal-404 / member-200 / non-HLS-404 cases in `tests/integration/hls-playlist-route.test.ts` stay green.
- **Integration — player recovery:** a mocked hls.js `NETWORK_ERROR` triggers `startLoad()` and emits `playback_recovery`; only the second fatal is terminal.
- **Integration — readiness:** `/api/health/ready` reports `delivery: "degraded"` when the sentinel read fails, and still `200` when the DB is reachable.

## 8. Open decisions (recorded, not actioned)

- **Whether `delivery: "degraded"` should ever fail readiness.** This spec keeps it advisory (D9). A future ops decision could promote it to a 503 when an orchestrator should stop routing to a node whose R2 access is broken.
- **A delivery SLO.** No target (e.g. "99.9% of `hls_served` under 400 ms") is set here; the logs from increment 1 make one measurable later.
- **Multi-CDN / origin failover.** Explicitly out of scope (§5); revisit only if egress cost or a regional outage forces it.
