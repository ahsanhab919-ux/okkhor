# Spec: Okkhor Phase-One Launch — Paid Membership, Adaptive Streaming & Delivery

- **Status:** Draft for review
- **Date:** 2026-12-02
- **Source of intent:** `docs/phase-one-prd.md` (Phase One Product Requirements)
- **Related ADRs:** `ADR-001` (modular monolith), `ADR-003` (Cloudflare R2 for assets), `ADR-004` (PostgreSQL), `ADR-005` (Redis), `ADR-006` (Qdrant — deferred), `ADR-007` (offline-first — deferred)
- **Related docs:** `ADR_IMPLEMENTATION_GAP_AUDIT.md`, `docs/architecture/payments-slice.md`, `docs/architecture/security-settings-slice.md`, `docs/architecture/content-review-slice.md`, `docs/architecture/media-ingestion-slice.md`
- **Supersedes:** none. Complements `docs/superpowers/specs/2026-12-02-ha-multi-node-production-design.md` (infrastructure) by covering the product surface that the infrastructure hosts.

## 1. Purpose

The project goal is to *launch a **paid, video-first** research-training service for South Asian learners* (`docs/phase-one-prd.md` §Product goal). An infrastructure go-live design already exists (`2026-12-02-ha-multi-node-production-design.md`), and an executable plan exists (`docs/plans/2026-12-02-selfhost-production-go-live.md`).

This spec answers a different question: **does the product itself meet the PRD's launch requirements, and if not, what must be built?** It is a combined gap assessment + forward design + roadmap for the seven areas named in the request (**Cloudflare Durable Objects, CDN, adaptive streaming, upload system, player, authentication, recommendation engine**) plus every other subsystem the PRD treats as a launch must-have.

The scope decision taken during brainstorming: **Full PRD launch scope** — the PRD's launch requirements are binding, including the paid membership journey.

## 2. Assessment — what already exists (evidence-backed)

Verdicts are based on repository inspection. `Present` = shipped and wired; `Partial` = exists but incomplete or not surfaced; `Absent` = not implemented.

### 2.1 Media, streaming, and edge

| Subsystem | Verdict | Evidence |
|---|---|---|
| Upload system | **Present** | Presigned-PUT direct-to-R2, admin-only, driver-selectable (`MEDIA_OBJECT_DRIVER`). `src/modules/media/application/media-service.ts`, `src/modules/media/infrastructure/r2-object-store.ts`, `src/modules/media/infrastructure/sigv4.ts`. Max 2 GiB, URL TTL 900 s. |
| Player | **Present** | Bespoke chrome over a native `<video>`: `src/modules/experience/ui/consumer/watch-player.tsx`. Scrub, 10 s skip, rates, PiP, fullscreen, `<track>` captions (bn+en), server-backed resume. No autoplay (PRD-compliant). |
| CDN | **Partial** | `media.okkhor.io` R2 custom domain + `next/image` `remotePatterns` exist (`next.config.ts`); public asset URLs resolve through `NEXT_PUBLIC_CDN_BASE_URL`. Cover art still served from local `public/images/*.webp`. |
| Adaptive streaming | **Absent** | Single `src={source.src}`; no HLS/DASH/m3u8/transcode/ffmpeg/bitrate. `src/modules/experience/ui/consumer/playback-source.ts` returns `{ kind: "file", src }`. |
| Low-data option | **Absent** | No quality/bitrate/saveData/NetworkInformation logic. PRD requires "a low-data option". |
| Cloudflare Durable Objects | **Absent** | No `wrangler`, no `@cloudflare/*`, no Workers, no realtime (WS/SSE). |

### 2.2 Commerce (the PRD's core)

| Subsystem | Verdict | Evidence |
|---|---|---|
| Membership tables | **Partial** | `memberships` and `membership_payments` exist in `migrations/20261130153259_phase_one_database_baseline.cjs` (with `UNIQUE(provider, provider_reference)`), plus `access_days`/`access_applied_at` in `20261130153300_complete_phase_one_database.cjs`. **No application code reads or writes them.** |
| Payment provider | **Absent** | No Stripe/bKash/SSLCommerz SDK in `package.json`. `src/modules/payments/**` is an **admin revenue ledger** (`RevenueEntry`), not checkout. `docs/architecture/payments-slice.md` states "no processor, no webhook". |
| Checkout flow | **Absent** | No checkout route; pricing cards in `archive-landing-screen.tsx` only link to `/auth`. |
| Payment webhook / idempotency | **Absent** | No payment callback handler or signature verification. |
| Server-side access enforcement | **Absent** | `accessLevel: "free" \| "members_only"` exists (`src/modules/episodes/domain/episode-types.ts`), but `app/(okhor)/archive/[id]/page.tsx` resolves `videoReference` for any signed-in viewer and `GET /api/episodes/[id]` returns it publicly. Gating is client-side only (`watch-title-screen.tsx` line 94). |
| Access level field | **Present** | Domain + schema + `episodes.access_level` column + UI badges. |

### 2.3 Editorial

| Subsystem | Verdict | Evidence |
|---|---|---|
| Review workflow + approver record | **Present** | 5-state lifecycle (`draft → submitted → under_review → changes_requested → published`) in `src/modules/episodes/domain/episode-state.ts` and `src/modules/content/domain/content-state.ts`; `approvedBy`/`reviewedAt`/`publishedAt` stamped in `episode-service.ts`; DB CHECK constraints enforce them. |
| Publish gate (video + permission) | **Present** | `assertPublishableEpisode` + `episode_publishers` table + `canApproveEpisodes` role check. |
| Source paper (DOI/authors/venue/year) + PDF rights | **Partial** | DB columns `paper_doi`, `paper_authors`, `paper_venue`, `paper_year`, `paper_pdf_asset_id`, `paper_pdf_redistribution_allowed` exist (`20261130153300_complete_phase_one_database.cjs`) but are **not exposed** in `ResearchItem`, schemas, repository, or UI. Episode detail shows only title/abstract/sourceUrl. |
| Publish gate requires source paper | **Partial** | DB FK requires a `content_items` row, but no check that it is published or carries citation metadata. |
| Correct published notes | **Absent** | Published items are frozen (`EDITABLE_STATUSES` excludes `published`); PRD requires correction. |
| Episode ↔ media mapping | **Partial** | Episode stores `video_provider`/`video_reference`/`duration_seconds` directly; `video_productions` has no FK to episodes or `media_assets`. |

### 2.4 Identity and communications

| Subsystem | Verdict | Evidence |
|---|---|---|
| Auth core | **Present** | Phone+password, dual-runtime JWT (`jose` edge + `jsonwebtoken` node), refresh rotation (30 s grace), 7 named Redis rate limits, CSRF, route guards, learner/scholar/admin roles. |
| Password change | **Present** | `PATCH /api/auth/password` → `changePassword()`; current-password check, revokes other sessions (`security-settings-slice.md`). |
| Email change | **Partial** | `PATCH /api/auth/profile` sets `email` with **no ownership verification** (`app/api/auth/profile/route.ts`). |
| Email/SMS delivery | **Partial** | Generic webhook channels (`email-notification-channel.ts`, `sms-notification-channel.ts`) exist; **default config sends nothing in production** (`notification-channel-config.ts`). No provider SDK. |
| Notifications / broadcast | **Partial** | In-app inbox persisted (real); outbound conditional on configured gateway URLs. |

### 2.5 Measurement, i18n, offline

| Subsystem | Verdict | Evidence |
|---|---|---|
| Analytics / measurement | **Partial** | Watch-time + completion real from `watch_progress`; PRD events (sample starts, checkout conversion, playback failures, rebuffering) absent; dashboard mixes live + hardcoded benchmarks (`analytics-screen.tsx`). |
| Localization (EN/BN) | **Partial** | 1,107 mirrored keys + server-side infra (`src/modules/experience/i18n/**`); player strings hardcoded English (`watch-player.tsx`). |
| Recommendation engine | **Absent** | Only vote-based trending + keyword `scoreDocument()`; ADR-006 deferred. |
| Offline-first (ADR-007) | **Deferred** | localStorage episode-ID list only; no service worker/queue. |
| Autoplay prevention | **Present** | No `autoPlay` on the `<video>`. |

### 2.6 The headline finding

Every infrastructure piece for go-live is planned, but the **product's paid journey does not exist in code**: no payment provider, no checkout, no webhooks, no server-side membership enforcement. `access_level` defaults to `'free'`, and members-only episodes are gated only in the browser. The `memberships`/`membership_payments` tables were created but never wired. Okkhor currently behaves as a **free archive** — which contradicts the PRD's "paid" goal and its acceptance criterion *"A visitor without valid paid access cannot obtain paid playback directly."*

## 3. Decisions taken

| # | Decision | Rationale |
|---|---|---|
| D1 | **Full PRD launch scope** is binding. | Product goal is "paid"; the PRD's acceptance criteria assume commerce. |
| D2 | Payment provider = **hybrid SSLCommerz + Stripe**. | Max coverage: BD wallets/cards via SSLCommerz, international cards via Stripe. |
| D3 | Adaptive streaming = **self-hosted ffmpeg → HLS ladder on R2**. | Reuses ADR-003; no per-minute fees; consistent with the repo's DIY posture. |
| D4 | **Cloudflare Durable Objects = evaluated and dropped.** | No phase-one realtime requirement; stack is self-hosted Next.js + Redis. |
| D5 | Cross-device sync = **Redis pub/sub + SSE**. | Satisfies the near-real-time need without introducing Workers/DO. |
| D6 | Access term model = **term-based** (30/90/365 days), not auto-renew. | Matches existing `access_days`/`access_ends_at` schema. |
| D7 | Recommendation engine = **deferred to phase two** (ADR-006 path). | Not a phase-one PRD requirement. |
| D8 | Offline-first = **stays deferred** (ADR-007). | No named journey yet. |
| D9 | **Cloudflare Durable Objects = evaluated and rejected on cost.** | A control-plane primitive: cannot transcode, and cannot reduce R2's zero-egress delivery or cheap storage. See §7. |

## 4. Design

### 4.1 Commerce — hybrid SSLCommerz + Stripe (§2)

New module `src/modules/membership/` (domain / application / infrastructure / api), using the existing tables.

- **Provider port** — `interface PaymentProvider { createCheckout(input): Promise<{ url, providerReference }>; verifyWebhook(raw, headers): Promise<ParsedEvent>; }` with two adapters:
  - `infrastructure/sslcommerz-provider.ts` — hosted checkout page + the SSLCommerz validation/IPN API.
  - `infrastructure/stripe-provider.ts` — Stripe Checkout Session + signed webhook.
- **Checkout** — `POST /api/payments/checkout` with `{ planCode, next? }`:
  1. Requires an authenticated session.
  2. Inserts a `membership_payments` row (`status='pending'`, `provider`, `provider_reference`, `amount_minor`, `currency`).
  3. Returns the hosted payment URL. The PRD's "preserve the intended episode" travels in `next` through sign-in → checkout → provider return.
- **Webhook** — `POST /api/payments/webhooks/[provider]`:
  1. Verify the provider signature / validation callback.
  2. **Idempotent** upsert keyed on `UNIQUE(provider, provider_reference)`: if already `confirmed`, no-op.
  3. On success: set `status='confirmed'`, `confirmed_at`, compute the access window from `access_days`, and upsert `memberships` (`access_starts_at`, `access_ends_at`).
  4. Transitions: `pending → confirmed | failed | cancelled`; expiry derived from `access_ends_at` (revoked via `revoked_at`).
- **Plans** — term-based access; price/currency/term/renewal shown before payment (PRD "Identity and checkout").
- **Separation** — the existing admin **revenue ledger** (`src/modules/payments/`) remains the finance book of record and is not repurposed for checkout.
- **Surface** — a `/settings/billing` (or `/membership`) page showing current access state (active / pending / failed / expired) and a checkout entry point.

### 4.2 Server-side access enforcement (§3)

- **Single decision point** — `resolvePlaybackAccess(viewer, episode)` in `src/modules/episodes/application/`:
  - `free` → allowed for everyone.
  - `members_only` → allowed only when the viewer has an active membership (`memberships.access_starts_at ≤ now < access_ends_at` and `revoked_at IS NULL`).
- **Contract change** — `GET /api/episodes/[id]` **must not return `videoReference`** for `members_only` episodes to non-members. It returns `accessLevel` and a `locked` flag instead. (This is a deliberate breaking change to a currently-public endpoint; the archive detail page already renders a lock state.)
- **Server page** — `app/(okhor)/archive/[id]/page.tsx` only resolves and passes a `playback` source when `resolvePlaybackAccess` allows it; otherwise it passes `{ kind: "unavailable", reason: "members_only" }`.
- **Protected HLS delivery** — the R2 bucket is **private**. A membership-checked endpoint (e.g. `GET /api/media/hls/[episodeId]/master.m3u8`) reads the stored master playlist from R2 and returns a **personalized playlist whose segment/variant URIs are short-lived signed R2 GET URLs**. Video bytes therefore still serve from the CDN edge; only the playlist is brokered by the app. TTL is long enough to watch one episode, short enough to prevent sharing.
- **Alternative considered** — a Cloudflare Worker validating a signed token and streaming from R2. Deferred: plain Workers are out of scope after D4; revisit only if playlist brokering becomes a bottleneck.

### 4.3 Adaptive streaming pipeline (§4)

- **ffmpeg** added to the runtime image (`Dockerfile`) produces an HLS ladder + master playlist:
  | Rendition | Target bitrate | Role |
  |---|---|---|
  | 240p | ~0.3 Mbps | **low-data rendition** (PRD) |
  | 360p | ~0.7 Mbps | default on constrained connections |
  | 480p | ~1.2 Mbps | |
  | 720p | ~2.5 Mbps | best available |
  Audio: a single AAC track.
- **Storage** — artifacts under `media/{assetId}/hls/…` in R2; the original uploaded MP4 is retained as the source of truth.
- **Trigger** — a `media_transcode_jobs` table drained by the existing leader-elected recurring runner (`app/scheduler/recurring-job-runner.ts`), queued when an upload completes (`/api/media/assets/[id]/complete`) or when an episode is submitted for review.
- **Sizing risk** — transcoding is CPU-heavy; the node has ~1.5 GB headroom. Mitigation options: run off-peak, cap concurrency to 1, or dedicate a transcode worker. Decision deferred to the plan; flagged here.

### 4.4 Player upgrade (§5)

- Add **hls.js** (native HLS on Safari via `canPlayType`), with a **progressive-file fallback** for episodes that only have a single MP4.
- Add a **quality / "Data saver"** control that caps playback to the low-data rendition.
- Add a clear **retry state** (PRD "clear retry state") and keep the existing buffering indicator.
- Keep **autoplay prevention** (no `autoPlay`).
- Emit the playback events in §4.8.
- Localize all player strings (§4.9).

### 4.5 CDN (§6)

- Move **cover art and brand assets** to R2 under `media.okkhor.io` with long-lived cache headers; update the cover-art resolver (`src/modules/**/cover-art.ts` and `public/images/*.webp` usage) to use the CDN base.
- Keep the existing `next/image` `remotePatterns` for `media.okkhor.io`.

### 4.6 Cross-device sync — Redis pub/sub + SSE (§7)

- **Server** — `GET /api/stream/events` (SSE, authenticated) subscribes the connection to per-user Redis channels (`user:{id}`).
- **Publishers** — the app publishes on: watch-progress save, new notification creation, unread-count change.
- **Client** — `EventSource` (cookie-authenticated) updates badges and progress live; replaces polling for unread counts and notifications.
- **Note** — this is the requirement that the "Durable Objects" item was actually standing in for; it is satisfied in-stack per D5.

### 4.7 Delivery — email/SMS (§8)

- Wire the **existing generic webhook channel** to real providers via `NOTIFICATION_EMAIL_WEBHOOK_URL` / `NOTIFICATION_SMS_WEBHOOK_URL` (email: Resend or SES; SMS: a Bangladesh gateway).
- **Launch blocker** — with default config, production delivers nothing, so the password-reset flow silently fails and notifications never leave the app. Configuring a real gateway is part of P0.
- A first-class provider adapter may replace the generic webhook later; not required for launch.

### 4.8 Measurement (§10)

- **Storage** — a new `analytics_events` table (id, name, user_id?, episode_id?, session_id, properties jsonb, occurred_at).
- **Taxonomy** — `sample_start`, `playback_start`, `playback_start_failure`, `rebuffer`, `checkout_start`, `checkout_success`, `first_paid_playback`, `resume_success`, `returning_watcher`.
- **Emission** — server-side where authoritative (checkout, first paid playback, resume); `navigator.sendBeacon` for player events.
- **Surface** — the admin analytics dashboard reads real events, replacing the hardcoded benchmark values.

### 4.9 Editorial (§11)

- **Surface paper metadata** — extend `ResearchItem` (`src/modules/content/domain/content-types.ts`), its schemas, the Postgres repository mapping, and the UI with `paperDoi`, `paperAuthors`, `paperVenue`, `paperYear`, `paperPdfAssetId`, `paperPdfRedistributionAllowed` (columns already exist).
- **Episode detail** — show the paper citation (title, authors, venue, year, DOI/canonical link) and a **PDF download when redistribution is allowed**, otherwise a link to the authorized copy with access conditions indicated.
- **Publish gate** — require the linked research item to carry at least a DOI or canonical URL, in addition to the existing video/editorial/approval checks.
- **Post-publish corrections** — a narrow `correctPublishedNotes` action: authorized publishers may edit `notesEn`/`notesBn` (and the paper URL) on a published item, recording `updatedBy` and a correction timestamp, without reopening full review. (PRD: "allow the editorial team to correct published notes".)

### 4.10 i18n (§12)

- Move the hardcoded English strings in `watch-player.tsx` and the `NAV_LINKS` labels in `consumer-shell.tsx` into the existing en/bn catalog (`src/modules/experience/i18n/**`).

### 4.11 Recommendation engine (§13) — assessed, deferred

- Not a phase-one PRD requirement. The path is ADR-006 (Qdrant). An optional cheap win is a SQL "more from this discipline / these authors" rail using existing tables; otherwise defer to phase two.

### 4.12 Offline-first (§14) — stays deferred

- Only the localStorage episode-ID list exists. No service worker, no write queue at launch. Unchanged, per ADR-007.

## 5. Acceptance criteria (mapped to the PRD)

1. An authorized publisher can take a paper-backed episode from draft to catalog; the episode carries its source citation (DOI/authors/venue/year) and plays at its configured access level.
2. A visitor can find and play a **free sample** on mobile.
3. An **active subscriber** can start a paid episode, leave, and **resume from the saved position on another signed-in device**.
4. A visitor **without valid paid access cannot obtain paid playback directly** — the server does not return `videoReference` for members-only episodes.
5. A **failed payment leaves paid access inactive**; **replayed payment events leave the membership consistent** (idempotent).
6. Playback uses **adaptive streaming with a low-data rendition**, with a **clear retry state** and **no autoplay**.
7. The full visitor→subscriber flow works in **English and Bangla**.
8. The platform **measures** sample starts, checkout conversion, first paid playback, playback start failures, and returning watchers.
9. A member can **change their password** (done) and their **email only after verifying ownership** (new).

## 6. Roadmap

### P0 — launch-blocking
- Commerce: provider adapters, checkout, webhooks, membership activation (§4.1).
- Server-side access enforcement + protected HLS delivery + endpoint contract change (§4.2).
- Adaptive streaming pipeline: ffmpeg ladder + `media_transcode_jobs` (§4.3).
- Delivery: configure a real email/SMS gateway so reset/notification delivery works in production (§4.7).
- Source-paper metadata surfaced + publish-gate strengthening (§4.9).
- Measurement events (§4.8).

### P1 — launch-quality
- CDN-ize cover art and brand assets (§4.5).
- Cross-device sync via Redis pub/sub + SSE (§4.6).
- Player quality selector + data-saver + retry state + hls.js (§4.4).
- i18n move of player/nav strings (§4.10).
- Post-publish corrections (§4.9).

### P2 — post-launch
- Recommendation engine (ADR-006 path) (§4.11).
- Offline PWA (ADR-007) (§4.12).

## 7. Pricing & Cost

### 7.1 Why streaming is nearly free on this stack

Marginal delivery cost is close to zero because the design leans on R2 + Cloudflare's CDN.

| Cost bucket | Driver | Marginal cost at phase-one scale |
|---|---|---|
| Delivery (egress) | R2 + Cloudflare CDN | **$0** — R2 charges no egress, and cached segments never leave the edge. |
| Storage | HLS renditions + originals in R2 | **~$0.006 per episode per month** (~$0.015/GB-month); a 4-rendition ladder for a 20-min episode is well under 1 GB. |
| Transcode | ffmpeg CPU on the app node | **No per-minute bill** — CPU time, not a metered service; costed as node capacity (§4.3). |
| Playlist brokering | App node, signed segment URLs | **Negligible** — one small request per playback session (§4.2). |

The real cost centre is **fixed infrastructure** (VPS, Neon, Upstash, monitoring) plus **transcode CPU**, not streaming volume.

### 7.2 Cloudflare Durable Objects cannot cut streaming cost

Durable Objects were evaluated specifically as a cost lever and rejected (D4, D9). A DO is a single-threaded, duration-billed coordination primitive:

- It **cannot transcode** (no ffmpeg; CPU- and time-capped).
- It **cannot reduce delivery cost** — R2 egress is already $0 and CDN-cached bytes are already free.
- It would **add** a duration-billed runtime for a problem the stack already solves.

The need Durable Objects were standing in for (near-real-time cross-device sync) is met by Redis pub/sub + SSE at no incremental delivery cost (§4.6).

### 7.3 Membership tiers

Term-based access (D6): each purchase grants a fixed window (`access_days`); no auto-renew.

| Plan | Term | Price (BDT) | Effective / month | Discount |
|---|---|---|---|---|
| Monthly | 30 days | 299 | 299 | — |
| Quarterly | 90 days | 799 | ~266 | ~11% |
| Annual | 365 days | 2,499 | ~208 | ~30% (anchor) |

The annual tier is the strategic anchor: it maximises prepaid cash and retention while signalling value. Quarterly lowers the first-commitment barrier; monthly is the reference price.

### 7.4 Free vs. paid boundary

- **Free, no account** — sample clips and `access_level='free'` episodes (PRD: play a free sample on mobile).
- **Paid (`members_only`)** — full episodes behind an active membership, enforced server-side (§4.2).

The free sample is the acquisition funnel; its job is to make the paid boundary feel earned.

### 7.5 Payment routing

- **SSLCommerz** — BDT settlement, local cards / wallets / mobile banking.
- **Stripe** — international cards and non-BDT currencies.

Routing is by currency / buyer locale; both converge on one membership record (§4.1).

### 7.6 Unit-economics sanity check

- Monthly ARPU ≈ BDT 299 ≈ **~$2.5/month**; annual ≈ BDT 2,499/yr ≈ **~$208/yr (~$17/month equivalent)**.
- Fixed infrastructure is on the order of **~$200/month** (VPS + Neon + Upstash + observability).
- Break-even is therefore roughly **~80 active monthly-equivalent subscribers**, after which incremental subscribers are near-pure margin (delivery ≈ $0).

Planning estimates, not commitments — they exist to confirm the tier shape is viable.

### 7.7 Cost-cutting levers (optional)

- **Right-size the ladder** — drop 720p where a talking-head episode gains little from it.
- **Off-peak transcode** — drain `media_transcode_jobs` when the node is idle (§4.3).
- **Long CDN cache TTLs** — segments are immutable; cache them aggressively.
- **R2 lifecycle rules** — expire unused intermediates, keep the master + original.

### 7.8 Open decisions

Exact prices, term lengths, and any future cadence change remain product decisions (see §8). The structure above — term-based, annual-anchored, hybrid routing — is the design.

## 8. Risks and open decisions

| Risk / decision | Note |
|---|---|
| ffmpeg on the app node | CPU-heavy against ~1.5 GB headroom; may need a dedicated/off-peak worker. |
| HLS signed-URL mechanics | Playlist brokering must keep segments on the CDN edge; segment TTL vs. sharing trade-off. |
| Two-provider reconciliation | SSLCommerz and Stripe events must converge on one consistent membership record. |
| Email provider | Resend vs SES vs SMTP — a product/ops choice, not architectural. |
| Membership price/term/cadence | Product decision (PRD §Phase two and open decisions). |
| `GET /api/episodes/[id]` contract change | Consumers of the public endpoint must tolerate the removed `videoReference`. |

## 9. Explicitly out of scope

Two-factor / recovery codes; phase-two scholar uploads and paid scholar offerings; native Android/iOS/TV apps; offline-first PWA; Cloudflare Durable Objects / Workers; a managed streaming vendor (Cloudflare Stream / Mux); the Qdrant recommendation engine (phase two).
