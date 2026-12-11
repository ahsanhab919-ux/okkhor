# Cloudflare Stream — Hybrid Video Hosting (free on R2, paid on Stream)

**Date:** 2026-12-11
**Status:** Proposed (design) — pending review
**Author:** brainstorming session (user-directed)
**Related:** ADR-003 (Cloudflare R2 for assets), ADR-011 (application-layer authorization), [media-delivery-hardening.md](../../security/media-delivery-hardening.md), [ROADMAP.md](../../ROADMAP.md) §5–§6, [2026-12-11-cacheable-public-surface-phase-4-worker-edge-delivery.md](../../plans/2026-12-11-cacheable-public-surface-phase-4-worker-edge-delivery.md) (adjacent, not superseded)
**Scope:** Add Cloudflare Stream as a **second delivery lane** for video, alongside the existing self-hosted R2 + ffmpeg HLS pipeline. **Paid / members-only** titles and **creator full-length uploads** are hosted on Stream (up to 1080p). **Free samples** and the **existing / editorial library** stay on R2, where a 720p free cap is enforced. Both lanes coexist indefinitely. This is sub-project **B** of the Cloudflare media adoption work (A = cover images on Images/Transformations, C = K2 — each separately specified).

---

## 1. Problem

Today all video is self-hosted: `ffmpeg` transcodes an HLS ladder on a VPS origin, the ladder is stored in R2, and a broker (`app/api/media/hls/[episodeId]`) signs short-lived tokens so a members-only playlist is only served while the member holds an admitted playback stream.

This works, but it puts **all** video economics and reliability on our own box:

- **ffmpeg compute and startup latency are ours.** Every new title costs VPS CPU to transcode, and small-tier segments (240p/300 kbps) are the floor — fine for low-data viewers, weak for consistent ABR startup.
- **The HLS ladder is one rendition set per title.** Serving different quality tiers to free vs. paid viewers means the broker must selectively sign variants — a capability Stream does not have (see §4, D8).
- **No managed ABR / global delivery.** Stream encodes and delivers H.264 ABR from 360p–1080p across Cloudflare's network with zero transcode ops.

We want a **hybrid**: keep the cheap R2 lane for the large existing library and for free samples, and use Stream for the content that most benefits from managed encoding/delivery — paid and creator-uploaded video — **without** reverse-engineering the working R2 pipeline.

## 2. Goals

1. **Two coexisting lanes**, chosen per episode by the existing `videoProvider` discriminator — no new column, no data migration.
2. **Paid / members-only** titles delivered by **Cloudflare Stream**, up to **1080p** (H.264 ABR).
3. **Creator full-length uploads** ingest **directly to Stream** (bytes never touch our origin; no API token exposed to the client).
4. **Free samples** delivered from **R2**, capped at **720p**, so anonymous visitors see good-but-not-full quality.
5. **Existing / editorial** library keeps playing unchanged from R2.
6. **The members-only gate is preserved verbatim** on both lanes: access level + `hasActiveStreamForEpisode` concurrency binding. A Stream token is minted only after the gate passes.
7. **Secrets stay server-side** — the Stream API token and signing key never reach the browser.
8. **1080p is the quality ceiling**; no 4K. The low-data rendition required by ROADMAP §5 remains available (R2 240p; Stream 360p).

## 3. Non-goals

- **Migrating the existing R2 catalog to Stream** — the back catalog stays on R2; there is no re-encode project.
- **Removing the ffmpeg ladder or the R2 lane** — it remains the delivery path for free samples and the existing library.
- **Enforcing a resolution cap on Stream-hosted content** — impossible; see §4 (D8). Any title on Stream is 1080p-available to whoever holds a token.
- **Above 1080p (4K)** — out of scope for both lanes.
- **Live streaming** (Stream Live / WebRTC) — on-demand only.
- **Sub-projects A (cover images) and C (K2)** — separate specs; this document does not cover them.

## 4. Decisions log

| # | Decision | Chosen | Rationale |
|---|---|---|---|
| D1 | Lane split | **R2** = free samples + existing/editorial; **Stream** = paid/members-only + creator full-length | The lane that can cap resolution carries the capped content; the lane that can't carries content needing no cap |
| D2 | Discriminator | Reuse `Episode.videoProvider` (add `"stream"`) + `videoReference` (Stream uid) | The model already routes on `videoProvider`; a second field would fork that decision |
| D3 | Gated invariant | Relax `GATED_VIDEO_PROVIDER` from `"hls"` to the set `{"hls","stream"}` | A `members_only` title may be gated by either lane, still never a raw `url` |
| D4 | Free-sample quality | **≤ 720p**, enforced by the R2 broker (omit the 1080p variant from a public `master.m3u8`) | Resolution is a paid lever; only the R2 lane can enforce it |
| D5 | Paid quality | **Up to 1080p** via Stream ABR | Managed encoding; paid viewers get the full ladder |
| D6 | Ceiling | **1080p**, no 4K | Both lanes top out at 1080p (R2 ladder 1080p/5000 kbps; Stream 360p–1080p) |
| D7 | Gate reuse | Extract shared `authorizePlayback(episodeId)`; both routes call it | The members-only + concurrency gate must not be duplicated |
| D8 | Stream token | **RS256** self-signed via a signing key; `exp` ≤ 24 h | Tokens carry **no resolution claim** — this is *why* free content cannot live on Stream |
| D9 | Creator ingestion | **Direct Creator Upload** + `video.ready` webhook | Bytes go straight to Cloudflare; token never exposed; webhook flips the episode to playable |
| D10 | Client seam | Add `"stream"` to `resolvePlaybackSource` | Its contract states this is the one place a provider maps to a browser source |
| D11 | Analytics | Stream GraphQL, filtered by `creator` id | Matches the creator-scoped analytics rule |
| D12 | Failure posture | Token-mint failure → `503`; webhook delay → episode stays non-playable | Reuse the existing controlled-unavailable response pattern |

### 4.1 Why free samples cannot live on Stream (the crux)

Cloudflare Stream signed-token claims are limited to `exp`, `nbf`, `downloadable`, and `accessRules` (IP/geo only) — there is **no resolution or quality claim** ([securing-your-stream](https://developers.cloudflare.com/stream/viewing-videos/securing-your-stream/index.md), token claims table). Stream's ABR manifest always advertises up to the video's maximum. Therefore **any Stream-hosted title is 1080p-available to anyone holding a token**, free or paid, and a **720p free cap is only enforceable on the R2 lane**, where the broker decides which variant playlists exist. This is the single constraint that shapes the entire lane split.

## 5. Current-state audit — what already helps, what blocks

**Already helps (reuse as-is):**

- **Per-episode discriminator.** `Episode.videoProvider` + `videoReference` (`src/modules/episodes/domain/episode-types.ts`) already distinguish `"hls"` (R2) from `"url"`; a third value is additive.
- **The members-only gate.** `authorizeHlsEpisode` (`app/api/media/hls/[episodeId]/hls-broker.ts`) already enforces access level + `hasActiveStreamForEpisode`; the Stream route will reuse this logic.
- **The per-rendition signer.** `createHlsDeliverySigner` / `buildCdnDeliveryUrl` (`src/modules/media/application/hls-delivery.ts`) and `rewriteHlsPlaylist` (`src/modules/media/application/hls-playlist.ts`) already rewrite a master playlist's variant URIs — the seam that will omit the 1080p variant for a public title.
- **The client seam.** `resolvePlaybackSource` (`src/modules/experience/ui/consumer/playback-source.ts`) is documented as the *single* provider→source map.
- **Concurrency gate.** `hasActiveStreamForEpisode` (`src/modules/playback-streams/application/playback-stream-service.ts`) binds paid delivery to an admitted stream.
- **Media-host config.** `resolveMediaDeliveryConfig` (`src/modules/media/domain/media-config.ts`) already models a CDN host + secret for the R2 lane

**Blocks the hybrid (must change):**

- **The gated invariant is single-provider.** `GATED_VIDEO_PROVIDER = "hls"` (`src/modules/episodes/application/episode-service.ts`) rejects a `members_only` episode on any other provider — Stream must be admitted (D3).
- **No Stream client, token minter, or webhook.** Nothing talks to Stream today.
- **The broker signs every variant.** For a public title it must now sign only ≤ 720p variants (D4).
- **No `"stream"` branch in `resolvePlaybackSource`.** The client cannot play Stream content yet (D10).
- **No Stream CSP / image-host allowlist.** `next.config.ts` `images.remotePatterns` lists only `media.okkhor.io` / `media-qa.okkhor.io`.

## 6. Target design

### 6.1 Lane routing

```
                         Episode.videoProvider
                                  │
        ┌─────────────────────────┴─────────────────────────┐
        │ "hls"                                              │ "stream"
        ▼                                                    ▼
  R2 self-hosted lane                                  Cloudflare Stream lane
  ─ free samples (public)  → broker signs ≤ 720p       ─ paid / members-only → up to 1080p
  ─ existing / editorial    → ladder as-is             ─ creator full-length → up to 1080p
  auth: access level + hasActiveStreamForEpisode       auth: access level + hasActiveStreamForEpisode
        │                                                    │
  app/api/media/hls/[episodeId]/…                      app/api/media/stream/[episodeId]/token
```

### 6.2 Data model

- `Episode.videoProvider`: `"hls"` | `"url"` | **new `"stream"`**.
- `Episode.videoReference`: for `"hls"` an R2 key (`media/{batchId}/{assetId}/hls/master.m3u8`); for `"stream"` the **Stream video uid**.
- `GATED_VIDEO_PROVIDER` becomes the set `{"hls","stream"}` — a `members_only` episode must use one of them, still never `"url"`.
- **No new column; no schema migration.**

### 6.3 Quality matrix

| Audience | Lane | Provider | Resolution offered | Low-data option |
|---|---|---|---|---|
| Free sample (anonymous) | R2 | `hls` | **≤ 720p** (broker hides 1080p) | 240p / 360p |
| Paid / members-only | Stream | `stream` | **up to 1080p** (ABR) | 360p |
| Existing / editorial | R2 | `hls` | ladder as-is | 240p / 360p |

### 6.4 Ingestion

- **Paid creator video → Stream.** A new `stream` module mints a **Direct Creator Upload** URL (`POST /accounts/{account_id}/stream/direct_upload`, with `maxDurationSeconds`). The creator uploads **directly to Cloudflare**; we persist a pending record (`videoProvider="stream"`, `videoReference=<returned uid>`, non-playable). A **webhook** (`video.ready`) verifies Cloudflare's `Webhook-Signature` (HMAC-SHA256 over the body + timestamp) and flips the episode to playable.
  - Limits: ≤ 30 GB per video; single POST ≤ 200 MB, larger via **tus**; ≤ 120 videos encoding at once.
- **Free sample → R2.** Presigned PUT → ffmpeg HLS ladder (existing pipeline). A creator's **free teaser is a distinct R2 asset**; their paid full-length video still goes to Stream.
- **Existing / editorial → R2.** Unchanged.

### 6.5 Delivery & gating

- **Shared gate.** Extract the body of `authorizeHlsEpisode` into `authorizePlayback(episodeId)`: (a) published + provider/reference present, (b) `resolvePlaybackAccess(episode, viewer).allowed`, (c) for `members_only`, `hasActiveStreamForEpisode(viewer.userId, episode.id)`. Both routes call it.
- **R2 lane (HLS broker).** Add **access-level variant filtering**: for a public/free title, the rewritten `master.m3u8` lists only variants **≤ 720p**; the 1080p variant URI is omitted. Member titles on this lane are unaffected.
- **New route** `app/api/media/stream/[episodeId]/token`:
  1. `authorizePlayback(episodeId)` — same gate as above; reject with the same `403`/`404` semantics.
  2. Mint an **RS256 token** (signing key) scoped to `videoReference` (the uid), `exp` ≤ 24 h.
  3. Return `{ token }` only — never the API token or signing key.
- **Client.** `resolvePlaybackSource` gains `{ kind: "stream", episodeId }`; the player component fetches `/api/media/stream/{episodeId}/token`, then loads the Stream player or an HLS player using the token in place of the video id.

### 6.6 Views / analytics

- Per-creator analytics pulled from Stream's **GraphQL API**, filtered by `creator` id and video uid; surfaced creator-scoped (never platform-wide).

## 7. Config & secrets

| Variable | Purpose |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Stream API scope |
| `CLOUDFLARE_STREAM_API_TOKEN` | Server-side upload + read (never shipped) |
| `CLOUDFLARE_STREAM_SIGNING_KEY` | RS256 key to self-sign playback tokens |
| `CLOUDFLARE_STREAM_WEBHOOK_SECRET` | Verify `video.ready` webhook signatures |
| `CLOUDFLARE_STREAM_CUSTOMER_CODE` | Player domain (`customer-<CODE>.cloudflarestream.com`) |

- **CSP:** add `*.cloudflarestream.com` / `*.videodelivery.net` to `media-src`, `img-src`, `connect-src` (own player) — and `frame-src`/`default-src` if the Stream Player iframe is used.
- **`next.config.ts` `images.remotePatterns`:** add the Stream customer domain so thumbnails optimize through `next/image`.

## 8. Failure modes

| Failure | Behaviour |
|---|---|
| Token mint throws | `503` with `retry-after` (reuse the `hlsDeliveryUnavailable` pattern) |
| Webhook delayed / missed | Episode stays non-playable until `video.ready`; reconcile by polling Stream's video status |
| Cloudflare Stream outage | Stream lane unavailable; **R2 lane (free samples + library) unaffected** |
| Stream token expiry mid-playback | Player re-requests a token; `exp` ≤ 24 h bounds a copied token |

## 9. Migration

**None.** The change is additive — a new `videoProvider` value and new routes. Existing episodes (`"hls"`, `"url"`) are untouched, and the R2 lane keeps serving them. A **new ADR** supersedes ROADMAP §6 ("Playback hosting — decided 2026-12-08") once this is adopted.

## 10. Cost posture (Growth: 10k–100k min stored, 50k–500k min delivered / mo)

- Stream encoding / ingress: **free**.
- Stream storage: **$5 / 1,000 min / mo**.
- Stream delivery: **$1 / 1,000 min / mo**.
- R2: egress stays **free**; the R2 lane carries the free samples and the existing library at near-zero marginal delivery cost.

## 11. Open questions & risks

1. **Free-teaser production.** If a free sample is a *clip* of a paid Stream title, we must produce the R2 teaser separately (download the encoded MP4 from Stream → clip → ladder), or require the teaser to be uploaded as its own R2 asset. Default: **teaser is its own R2 upload.**
2. **Variant filtering location.** Whether ≤ 720p filtering lives in `rewriteHlsPlaylist` (playlist text) or in the signer (which keys are signed) — to be settled in the plan.
3. **Webhook reconciliation.** Whether `video.ready` is the sole readiness signal or a periodic status poll is also needed.
4. **Anonymous Stream exposure.** None by design (Stream only hosts paid content behind the gate), but confirm no public Stream playback path exists.

## 12. Acceptance criteria

1. A `members_only` episode with `videoProvider="stream"` is playable **only** while the viewer is a member **and** holds an admitted stream; a direct `/api/media/stream/{id}/token` without an admitted stream returns `403`.
2. A free sample on R2 exposes **no 1080p variant** in its `master.m3u8`; a paid Stream title offers **up to 1080p**.
3. A creator uploads a video with **no** Cloudflare API token present in the client; `video.ready` flips the episode to playable.
4. The Stream API token / signing key are **never** present in any client response or bundle.
5. Existing `"hls"` and `"url"` episodes are unaffected (regression suite green).
6. `resolvePlaybackSource` returns a playable source for `"stream"` and unchanged results for `"hls"` / `"url"`.

## 13. Out of scope

Sub-project A (cover images → Cloudflare Images/Transformations on R2), sub-project C (K2), back-catalog migration to Stream, removal of the ffmpeg ladder, 4K, live streaming.
