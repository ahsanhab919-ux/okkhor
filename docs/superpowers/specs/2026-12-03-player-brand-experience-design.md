# Spec: Player Brand Experience — Netflix-Style Brand Moments Inside the Player

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Source of intent:** Brainstorming session — "we want to use our brand kit asset like Netflix do inside player" (scope decisions: surfaces = **Intro sting, Branded buffering, Watermark overlay, Branded end-card**; **separate spec** from delivery hardening; intro = **overlay during load with a deliberate beat**; watermark = **persistent, bottom-left**; end-card = **full-screen + countdown**).
- **Related ADRs:** `ADR-002` (Next.js App Router — the player is a client island with a plain-data contract).
- **Related docs:** [2026-12-01-watch-video-player-design.md](2026-12-01-watch-video-player-design.md) (the player this spec decorates); [2026-12-02-phase-one-launch-design.md](2026-12-02-phase-one-launch-design.md) §4.8 (playback events), §4.10 (player localization); [2026-12-03-media-delivery-hardening-design.md](2026-12-03-media-delivery-hardening-design.md) (the delivery resilience this sits on top of).
- **Supersedes:** none. **Extends** the player design by adding brand surfaces; it does not change transport, source, or resume behaviour.

## 1. Purpose

Netflix does not just stream video — it wraps playback in brand: a logo sting before the first frame, an on-brand buffering spinner, a watermark that travels with the picture, and a branded "next episode" takeover. Okkhor already owns a **brand kit** (`public/brand/`) and a bespoke player (`watch-player.tsx`) that renders a brand loader during buffering. This spec turns those ad-hoc touches into a **coherent branded playback experience** using the assets that already exist.

Every surface obeys one rule: **the brand never blocks playback.** A sting holds a deliberate beat but yields once `canplay` has fired *and* its beat has elapsed; a watermark is decorative; an end-card is dismissible and never auto-advances under `prefers-reduced-motion`. Brand is a layer over the player, not a gate in front of it.

The scope decisions taken during brainstorming were: all four surfaces are in scope; this is a **separate spec** from delivery hardening; the intro is an **overlay during load with a deliberate beat**; the watermark is **persistent, bottom-left**; the end-card is **full-screen with a countdown**.

## 2. Current state (evidence-backed)

- `src/modules/experience/ui/consumer/watch-player.tsx` — bespoke chrome over `<video crossOrigin="anonymous">`; hls.js for non-Safari, native HLS on Safari. `prefersReducedMotion()` is already available in-island. `NEXT_UP_WINDOW_SECONDS = 20` already toggles `showNextUp` in the final 20 s. The buffering scrim renders `/brand/okkhor-loader.svg` as `.okkhor-buffer-ring` inside an `<img>` (deliberately **not** `next/image`). A small bottom-right next-up card renders at lines ~991–1007.
- `public/brand/` — the kit: `okkhor-lockup-horizontal.svg`, `okkhor-lockup-stacked.svg`, `okkhor-mark{,-ink,-mono,-reverse}.svg`, `okkhor-wordmark{,-bilingual}.svg`, `okkhor-loader.svg`, `okkhor-loader-static.svg`, `app-icon-*.png`, `og-default.png`.
- `app/(okhor)/theme.css` — `--okkhor-*` **colour and motion** tokens, including `--okkhor-motion-duration-{instant,fast,base,slow}` and `--okkhor-motion-ease-{standard,out}`.
- `src/modules/experience/ui/consumer/playback-events.ts` — `emitPlaybackEvent` / `createPlaybackSessionId`, the existing telemetry seam.
- `WatchPlayerLabels` in `watch-player.tsx` — the localization seam; any missing key falls back to its English default, so new strings are additive and safe.

**The fact that shapes the design:** the player has **three ready-made seams** — the buffering scrim (reused for the intro), the `prefersReducedMotion()` helper (the motion contract for every new surface), and `emitPlaybackEvent` (the telemetry). No new data crosses the island boundary (`ADR-002`); every new surface is rendered from data the island already holds (poster, title, `nextUp`, reduced-motion, playback state).

## 3. Decisions taken

| # | Decision | Rationale |
|---|---|---|
| D1 | **Four surfaces, one spec:** intro sting, branded buffering, watermark, branded end-card. | User decision. They share assets, tokens, and the reduced-motion contract. |
| D2 | **Separate spec from delivery hardening.** | User decision. Brand is orthogonal to resilience; neither should gate the other. |
| D3 | **The intro is an overlay during load with a deliberate beat**, not a pre-roll video. | User decision. No extra asset to ship or buffer; the sting plays while the real video loads and dismisses once `canplay` has fired **and** its beat has elapsed. |
| D4 | **The watermark is persistent, bottom-left.** | User decision. A single stable position; never in the transport bar's way. |
| D5 | **The end-card is a full-screen takeover with a countdown.** | User decision. Netflix-style; replaces the small bottom-right card. |
| D6 | **`prefers-reduced-motion` is the off-switch for every animated surface.** | Repo convention (`prefersReducedMotion()`). Static lockup for the intro; no auto-advance for the end-card. |
| D7 | **All new strings go through `WatchPlayerLabels`.** | Repo convention (§4.10). Additive optional keys; English defaults preserve existing call sites and tests. |
| D8 | **Brand surfaces are `aria-hidden` decoration** except the end-card's controls. | The intro, watermark, and buffering scrim are not content; the end-card's auto-advance and Cancel are real, focusable controls. |
| D9 | **Telemetry reuses `emitPlaybackEvent`.** | Repo convention. New events: `brand_intro_shown`, `brand_endcard_shown`, `brand_endcard_auto_advance`. |
| D10 | **The hero `compact` variant stays clean.** | The watermark and full chrome are suppressed under `compact`, matching the existing "no interactive chrome" rule. |

## 4. Design

### 4.1 Component map

| Component | Location | Renders |
|---|---|---|
| `BrandIntro` | `src/modules/experience/ui/consumer/brand-intro.tsx` (new) | The load-time sting overlay |
| Buffering scrim | `watch-player.tsx` (modified) | Brand-tinted scrim + lockup + loader (upgraded `.okkhor-buffer-scrim`) |
| `BrandWatermark` | `src/modules/experience/ui/consumer/brand-watermark.tsx` (new) | Persistent bottom-left mark |
| `BrandEndcard` | `src/modules/experience/ui/consumer/brand-endcard.tsx` (new) | Full-screen next-episode takeover |
| Player stylesheet | the player's existing CSS (`app/(okhor)/theme.css` tokens) | New `.okkhor-brand-*` classes |

All four are **presentational**: they receive plain props from `watch-player.tsx` and hold no data of their own (`ADR-002`).

### 4.2 Intro sting (G/D3)

`BrandIntro` renders inside the player scrim, **over the poster**, as soon as the player mounts. It shows `okkhor-lockup-horizontal.svg` (or the stacked lockup on narrow viewports) with a short brand animation driven by `--okkhor-motion-duration-slow` / `--okkhor-motion-ease-out`.

The exit is the delicate part — the sting must **never gate playback**:

- It holds a **deliberate beat**: `INTRO_MIN_BEAT_MS ≈ 1200`.
- It fades out when **both** conditions are true: the video reached `canplay`, **and** the beat elapsed.
- If `canplay` arrives first, the sting still holds until the beat passes (deliberate, per D3). If the network is slow, the sting holds until `canplay` — it becomes the branded loading state rather than a fixed wait.
- Under `prefers-reduced-motion`, the sting renders `okkhor-loader-static.svg`/lockup **with no animation** and fades immediately once `canplay` passes (the beat is skipped).
- The sting is `aria-hidden` and `pointer-events-none`; it never intercepts a click or a keyboard event.

Failure interaction: if playback fails before `canplay` (§4.5 of the delivery-hardening spec), the sting is dismissed and the failure UI takes over — the brand never masks an error.

### 4.3 Branded buffering (D1)

The existing `.okkhor-buffer-scrim` is upgraded in place — same trigger (the `waiting`/`stalled` state), same asset role, richer chrome:

- A **brand-tinted translucent scrim** (a `--okkhor-*` surface colour at low alpha) over the frame.
- The `okkhor-lockup-horizontal.svg` lockup, small, above the ring.
- The existing `okkhor-loader.svg` ring beneath it, and the localized **stalled** message (`labels.stalled`) when the stall passes a threshold.

This is the surface that already exists; the increment hardens its visual coherence rather than adding a new trigger. The scrim stays `aria-live="polite"` so a screen reader hears "Buffering" without hearing the decoration.

### 4.4 Persistent watermark (D4)

`BrandWatermark` pins `okkhor-mark-reverse.svg` at the **bottom-left** of the video frame at low opacity. It is:

- **Persistent** — present for the whole playthrough, not only while chrome is visible.
- **Non-interactive** — `aria-hidden`, `pointer-events-none`.
- **Suppressed** under the hero `compact` variant and (optionally) when the player is in fullscreen-with-captions-only mode, to avoid colliding with transport chrome.
- Positioned with `--okkhor-*` spacing tokens so it respects the player's existing safe areas.

It moves with the picture and never overlaps the bottom control bar.

### 4.5 Branded end-card (D5)

When `showNextUp` becomes true (`NEXT_UP_WINDOW_SECONDS = 20`), the current small bottom-right card is replaced by a **full-screen `BrandEndcard`**:

- `okkhor-lockup-stacked.svg` at the top.
- The next episode's artwork + title (`props.nextUp`, already available).
- An **auto-advance countdown** (a localized `Next in {n}s`) driven by the same 20 s window.
- A **Cancel** control (`labels.cancelAutoAdvance`) that dismisses the takeover and returns to the video for its final seconds.

Behaviour:

- **No auto-advance under `prefers-reduced-motion`** (D6) — the end-card shows without a countdown and offers an explicit "Play next" instead.
- When the current episode ends with no `nextUp`, the end-card is not shown; the player's normal end state applies.
- The end-card's controls are **real, focusable, and keyboard-reachable** (D8); it traps no focus and can always be dismissed.

### 4.6 Tokens, assets, i18n, accessibility

- **Tokens:** every new surface uses existing `--okkhor-*` colour/motion tokens; no hard-coded durations outside the requested `INTRO_MIN_BEAT_MS`/countdown constants. This keeps the brand consistent with the rest of the app and makes reduced-motion a single switch.
- **Assets:** only existing files in `public/brand/` are used — no new image generation. The loader stays an `<img>` (as the current scrim does) to avoid `next/image` optimising an SVG.
- **i18n:** new labels — `introAlt` (screen-reader-only, if any), `cancelAutoAdvance`, `playNext`, and a `nextIn` template — are **optional keys** on `WatchPlayerLabels` with English defaults (D7).
- **a11y:** decoration is `aria-hidden`; the buffering scrim keeps `aria-live="polite"`; the end-card's controls are labelled and focusable; the watermark never covers captions or controls.

### 4.7 Telemetry (D9)

Three events through `emitPlaybackEvent`:

| Event | When | Fields |
|---|---|---|
| `brand_intro_shown` | `BrandIntro` mounts | `sessionId`, `reducedMotion` |
| `brand_endcard_shown` | The end-card becomes visible | `sessionId`, `hasNextUp` |
| `brand_endcard_auto_advance` | The countdown reaches zero and the next episode begins | `sessionId`, `nextId` |

These make the brand surfaces measurable (e.g. how often a sting is actually seen, how often auto-advance is taken vs. cancelled) without adding a new analytics pipeline.

## 5. Files

| File | Change |
|---|---|
| `src/modules/experience/ui/consumer/brand-intro.tsx` | **New** — the sting overlay |
| `src/modules/experience/ui/consumer/brand-watermark.tsx` | **New** — the persistent mark |
| `src/modules/experience/ui/consumer/brand-endcard.tsx` | **New** — the next-episode takeover |
| `src/modules/experience/ui/consumer/watch-player.tsx` | **Modified** — mount the three components; upgrade the buffering scrim; add the new labels and telemetry |
| the player's stylesheet / `app/(okhor)/theme.css` | **Modified** — `.okkhor-brand-*` classes + any new tokens |
| `tests/integration/watch-player.test.tsx` | **Modified** — assert the surfaces render, the sting yields on `canplay`, and reduced-motion suppresses auto-advance |

## 6. Increments

| # | Increment | Depends on | Ships |
|---|---|---|---|
| 1 | **Branded buffering** (upgrade the existing scrim) | — | Lowest-risk visual coherence win |
| 2 | **Persistent watermark** | — | A decorative, position-stable mark |
| 3 | **Intro sting** | 1 (shares the scrim) | The load-time brand moment |
| 4 | **Branded end-card** | — | The next-episode takeover + telemetry |

Each is independently shippable; 1 and 2 are pure additions, 3 reuses the scrim's structure, and 4 is self-contained behind the existing `showNextUp` flag.

## 7. Testing

- **Integration — intro:** the sting renders on mount; it is still present before `canplay` even after `INTRO_MIN_BEAT_MS`, and it fades once `canplay` has fired **and** the beat has elapsed.
- **Integration — reduced motion:** with `prefersReducedMotion()` stubbed true, the sting shows the static asset and skips the beat; the end-card shows no countdown and does not auto-advance.
- **Integration — watermark:** `BrandWatermark` renders for normal playback and is **absent** in the `compact` hero variant.
- **Integration — end-card:** within the final 20 s with a `nextUp`, the takeover replaces the small card; Cancel dismisses it; the countdown reaching zero emits `brand_endcard_auto_advance` and advances.
- **Unit/contract — labels:** missing keys fall back to English defaults (existing behaviour, extended to the new keys).
- **Regression:** the existing `watch-player.test.tsx` and `post-merge-stabilization.test.tsx` assertions stay green.

## 8. Non-goals

- **No pre-roll video sting.** The sting is an overlay, not a buffered clip (D3).
- **No new brand assets.** Only `public/brand/` as it exists today.
- **No change to transport, source resolution, resume, or captions.** This spec only adds layers.
- **No player skin overhaul.** The chrome stays as designed in `2026-12-01-watch-video-player-design.md`.
- **No audio branding / sound.** Out of scope for this pass.

## 9. Open decisions (recorded, not actioned)

- **Watermark visibility in fullscreen-with-captions-only.** This spec hides it in that mode to avoid collisions; whether a viewer ever wants a watermark there is deferred.
- **Exact `INTRO_MIN_BEAT_MS`.** 1200 ms is the starting value; it is tunable after seeing real `brand_intro_shown` telemetry.
- **End-card countdown length.** It currently rides the existing 20 s window; whether the brand takeover deserves its own shorter window is deferred.
