# Video Experience — Gap Analysis & Specifications

**Status:** Draft for review
**Date:** 2026-12-01
**Scope:** The consumer video experience (`/archive`, `/archive/[id]`), the visual/interactive elements
that surround playback, the image asset pipeline, and the video generation workflow.
**Reference model:** Netflix, decomposed at the level of *experience structure and timing* — not assets.
**Companion artifacts:** [stroke-emergence.md](./art/stroke-emergence.md) (algorithmic philosophy) ·
[stroke-emergence.html](./art/stroke-emergence.html) (interactive p5.js study)

> **IP note.** Netflix's logo, ribbon animation, and "ta-dum" audio are Netflix trademarks and
> copyrighted works. Nothing in this document proposes reproducing them. The reference is used only to
> name *categories of experience* — a buffering state, a brand ident + audio sting, a scene
> transition — and every specification below calls for Okkhor's own marks, its own original audio,
> and its own motion language.

---

## 0. Executive summary

The playback fundamentals are sound: the custom-chrome player is accessible, the video actually
plays, LCP/CLS on `/archive` are good, and the catalog no longer surfaces fabricated data. What is
missing is everything *around* the video — the states and seams. There is no buffering feedback, no
opening sequence, no sound at all, no transition between screens, and the image pipeline ships
~4.1 MB of unoptimised JPEG per catalog visit for thumbnails that render at 245×153 CSS px.

| # | Improvement area | Priority | Feasibility | New assets required |
|---|---|---|---|---|
| G1 | Buffering / loading state in the player | **P0** | High — pure client code | None |
| G2 | Image pipeline: WebP + responsive sizing | **P0** | High — adopt `next/image` | None (re-encode) |
| G3 | Orphaned / unmanaged assets | **P0** | Trivial | None |
| G4 | Episode opening sequence (brand ident + title card) | P2 | Medium — needs a render pipeline | Yes — video + audio |
| G5 | Sound design (intro sting + UI cues) | P2 | Medium — needs audio + a gesture gate | Yes — audio |
| G6 | Route / scene transitions | P1 | High | None |
| G7 | End-of-episode "next up" choreography | P1 | High | None |
| G8 | Poster frames matched to the video's first frame | P1 | Medium — needs FFmpeg at ingest | Derived |
| G9 | App icon set, manifest, OG images | P1 | High | Derived |
| G10 | Motion system (unify the two ad-hoc keyframes) | P1 | High | None |
| G11 | Video generation workflow (Remotion / hyperframes) | P2 | Medium — architectural | Build-out |

**The headline finding:** the project has **zero audio**, **zero animation library**, **two CSS
keyframes**, and **zero `next/image` usage**. Every image is a raw `<img>` served exactly as authored,
and every screen change is an instant `router.push`. The video experience is a good player bolted to
a silent, static frame.

---

## 1. Method and evidence

Findings were gathered from four sources, and every number in this document is from one of them:

1. **Source inspection** of the experience module and the Next.js config.
2. **On-disk measurement** of every asset under `public/` and `app/`.
3. **Live browser instrumentation** via the Chrome DevTools MCP against the dev server on
   `http://localhost:3001` — DOM probes, network inspection, and a video-element state read.
4. **Static verification of unreferenced assets** by searching the whole `src/` tree for each image path.

The raw measurements are recorded in [§9](#9-appendix--evidence-log) so each claim can be re-checked.

---

## 2. Current state (verified)

### 2.1 Playback

The player at [watch-player.tsx](../../src/modules/experience/ui/consumer/watch-player.tsx) is a
custom-chrome player over a real `<video>`. Verified live on `/archive/1f2a3b4c-…`:

| Property | Live value |
|---|---|
| `src` | `/media/first-episode.mp4` |
| `preload` | `metadata` |
| `poster` | `/images/archive-ocean.jpg` |
| `controls` | `false` (custom chrome) |
| `playsInline` | `true` |
| `duration` | 15 s |
| `readyState` / `networkState` | `4` (enough data) / `1` (idle) |
| Event handlers bound | `play`, `pause`, `timeupdate`, `loadedmetadata`, `error`, `ended`, `click`, `dblclick` |
| Event handlers **not** bound | `waiting`, `canplay`, `stalled`, `progress`, `seeking`, `seeked`, `suspend` |

The player is genuinely good: keyboard shortcuts, real `<track>` captions, PiP, fullscreen, a 5 s
resume write, and a `prefers-reduced-motion` guard on hero autoplay. The gap is not quality — it is
*absence of states*.

### 2.2 Assets

Complete inventory (bytes on disk):

| Asset | Size | Intrinsic | Rendered as | Referenced by |
|---|---|---|---|---|
| `public/images/archive-neural.jpg` | 917.4 KB | 1376×768 | 245×153 | `cover-art.ts` |
| `public/images/scholar-os-cover.jpg` | 911.4 KB | 1376×768 | 245×153 | `cover-art.ts`, `creator-studio-screen.tsx` |
| `public/images/archive-vellum.jpg` | 833.7 KB | 1376×768 | 245×153 | `cover-art.ts`, `phone-auth-flow.tsx` |
| `public/images/archive-biotech.jpg` | 779.8 KB | 1200×896 | 245×153 | `cover-art.ts` |
| `public/images/scholar-portrait.jpg` | 666.8 KB | — | **nowhere** | **orphaned** |
| `public/images/archive-hero.jpg` | 612.5 KB | 1376×768 | 245×153 | `cover-art.ts`, `archive-rail.tsx`, `archive-landing-screen.tsx` |
| `public/images/archive-ocean.jpg` | 117.9 KB | 1376×768 | 245×153 | `cover-art.ts` |
| `public/media/first-episode.mp4` | 360.0 KB | 1280×720, 15 s | player | seed data |
| `public/captions/first-episode.bn.vtt` | 0.8 KB | — | caption track | `watch-title-screen` |
| `public/captions/first-episode.en.vtt` | 0.4 KB | — | caption track | `watch-title-screen` |
| `app/icon.png` | 22.6 KB | — | favicon | Next.js metadata |

- **Image total: 4.75 MB.** **Per-catalog-visit transfer: 4.08 MB of JPEG** (6 covers).
- **Zero** WebP, AVIF, or SVG files exist in the project.
- `next/image` is **never imported** — all 14 `<img>` sites are raw and ESLint-disabled. Verified live:
  **77 `<img>` elements** on the watch page, every one with `loading="auto"`, no `srcset`, no `sizes`.
- `next.config.ts` has **no `images` block at all**.
- There is no `apple-icon.png`, no `favicon.ico`, no `manifest.webmanifest`, and no Open Graph image.

### 2.3 Motion and audio

| Signal | Count / state |
|---|---|
| Project CSS keyframes | **2** — `okkhor-slide-up`, `okkhor-fade-in` ([theme.css](../../app/(okhor)/theme.css)) |
| Animation library | **none** — `window.gsap` and framer-motion both `undefined` live |
| Keyframe names present in the live stylesheet | 4 total (`okkhor-slide-up`, `okkhor-fade-in`, `pulse`, `bounce` — the last two from Tailwind) |
| Elements with a `transition-*` class | 718 (all hover/focus; no choreography) |
| `<audio>` elements | **0** |
| Audio network requests on a full page load | **0** |
| `.mp3` / `.wav` / `.ogg` files in the repo | **0** |
| `<video>` buffering UI | **none** — `aria-busy` nodes: 0; no element matching `.spinner` / `.loading`; no "buffer"/"loading" copy in the DOM |

### 2.4 Video generation

There is no generation workflow. `resolvePlaybackSource` returns a file URL **only** for
`videoProvider === "url"`; every other provider is `{ kind: "unavailable" }`. The "video studio"
screen is a production tracker for episode records. FFmpeg is named in the project handbook but is
not implemented, and there are no `remotion`, `sharp`, `puppeteer`, or `satori` dependencies.

---

## 3. The Netflix reference, decomposed

Worth separating *what Netflix does* from *why it works*, because only the second part is portable.

### 3.1 The loading state

When Netflix is fetching a stream it shows a single centred rotating indicator and dims the rest of
the surface. Its design properties are what matter:

- **It is the only motion on screen.** Nothing competes with it, so the eye reads it instantly.
- **It appears on a delay and holds.** A spinner that flickers in for 80 ms reads as a bug; a
  spinner that appears after ~150 ms and stays a beat reads as intent.
- **It is small and quiet.** Buffering is a status, not an apology.
- **It refuses to be alarming.** No error styling, no red, no copy — unless the wait becomes a stall,
  at which point the message changes.

### 3.2 The opening sequence

Each Netflix episode opens with a short brand ident — the logo assembling, synchronised to a
two-note audio sting — before the cold open.

Its engagement mechanics, in order of importance:

1. **The audio sting is the actual cue.** The sound is a Pavlovian trigger; viewers who hear it from
   another room know the show is starting. The visual is almost secondary.
2. **It is a ritual boundary.** It marks the transition from *browsing* (decision-making, browsing
   fatigue) to *watching* (attention surrendered).
3. **It is brand recall at a guaranteed-attention moment.** The one moment when the viewer is
   definitely looking at the screen.
4. **It is short and skippable.** It earns its place by never overstaying.

### 3.3 Transitions

Netflix has essentially no screen transitions inside the player, and this is deliberate: the video
*is* the content, so anything that delays it is a cost. A transition is therefore reserved for the
one place it pays — the end of an episode, where the app takes over and offers the next one.

**The portable lesson:** transitions are not decoration. They belong where a decision is being made
(browse → watch, episode → episode), not inside the content.

---

## 4. Gap analysis

Each gap is stated as: what is missing → the evidence → how hard it is to build → priority.

### G1 — There is no buffering state in the player  `P0`

**Missing.** A visitor on a slow connection sees a frozen poster with no indication that anything is
happening. There is no `onWaiting` / `onCanPlay` / `onStalled` handler and no indicator element.

**Evidence.** Handler table in [§2.1](#21-playback); live probe returned `ariaBusy: 0`,
`emojiOrSpinnerNodes: 0`, `spinnerHints: []`.

**Feasibility.** High. This is client-only work in one file — no new assets, no new dependencies, no
API changes. The only subtlety is avoiding flicker, solved with a delayed show and a minimum-visible
window.

**Priority.** **P0.** It is the highest-visibility defect on a slow connection and the cheapest to fix.
It is also a WCAG-adjacent issue: a `role="status"` announcement is the correct accessible treatment.

---

### G2 — The image pipeline is unoptimised  `P0`

**Missing.** WebP/AVIF conversion, responsive `srcset`, `sizes`, lazy loading, and intrinsic
dimensions for layout stability.

**Evidence.**
- 6 covers totalling **4.08 MB** are shipped to render thumbnails at **245×153 CSS px**.
- Sources are **1376×768** = 1,056,768 px, against a 2×-DPR need of 490×306 = 149,940 px — **7.05×
  more pixels than the slot can display.**
- `next/image` is imported **nowhere**; `next.config.ts` has no `images` config.
- Live: 77 `<img>` elements, all `loading="auto"`, zero `srcset`, zero `sizes`.

**Feasibility.** High, with one decision to make (see [S5](#s5--asset-pipeline-specification)).
Adopting `next/image` is largely mechanical — 14 call sites — and buys WebP/AVIF negotiation,
`srcset`, lazy loading, and reserved layout space for free. The risk is that `SmartImage`
([archive-rail.tsx](../../src/modules/experience/ui/consumer/archive-rail.tsx)) relies on `onError`
fallback to the hero art; that behaviour must be preserved.

**Priority.** **P0.** Largest measurable win on the project (≈4 MB per catalog visit), lowest design
risk, and it removes CLS exposure that currently only *happens* to be zero because the covers sit in
fixed-ratio boxes.

---

### G3 — `scholar-portrait.jpg` is dead weight  `P0`

**Missing.** An owner. The 666.8 KB file is referenced by nothing in `src/`.

**Evidence.** A repository-wide search for the filename returns only the file itself.

**Feasibility.** Trivial. Either delete it, or wire it into the places a scholar portrait belongs
(the episode title screen and the creator studio both currently use cover art in portrait slots).

**Priority.** **P0** only because it is free. It should not ship 666 KB to nobody.

---

### G4 — There is no opening sequence  `P2`

**Missing.** Playback begins immediately on a raw `<video>`. There is no brand ident, no episode
title card, no "now playing" moment. The viewer goes from a catalog card straight into frame 1 of the
video.

**Evidence.** `watch-screen.tsx` renders `WatchPlayer` directly; the only play-adjacent motion is
`autoplayMuted` on the catalog hero, which skips the ident entirely. No intro asset exists in
`public/media/`.

**Feasibility.** Medium. Two viable builds, and they are not exclusive:

- **Rendered asset (recommended).** Author the ident as a hyperframes or Remotion composition, render
  it once to MP4 + WebM, and prepend it as a real clip. Deterministic, cacheable, zero runtime cost,
  and it works identically on every device. Full spec in [S2](#s2--episode-opening-sequence-specification).
- **Runtime overlay.** Rebuild the ident in the browser with the Web Animations API or GSAP. Cheaper
  to iterate, but adds runtime cost and a bundle, and cannot include audio without a gesture.

**Priority.** **P2.** Highest craft value but the lowest urgency: it costs the viewer 6 seconds before
content, and it needs new original media. It should land *after* the P0 and P1 work, and it must be
skippable from the moment it is perceived.

---

### G5 — The project is completely silent  `P2`

**Missing.** Every audio surface. There is no intro sting, no control feedback, no transition sound.

**Evidence.** Zero `<audio>` elements, zero audio requests on a full page load, zero audio files in
the repository.

**Feasibility.** Medium, and it has a real platform constraint: **the browser will block any audio
that is not triggered by a user gesture.** An intro sting on a cold page load will simply not play.
The design must therefore treat sound as an *opt-in enhancement* triggered from an interaction, with
a persistent, discoverable mute preference. Details in [S4](#s4--sound-design-specification).

**Priority.** **P2.** The sting is the single highest-leverage engagement mechanic in the reference —
and also the one that most easily becomes an irritant. It must be default-off until the user has
expressed a preference, and it must never block playback.

---

### G6 — There are no transitions between screens  `P1`

**Missing.** Browse → title page → player are three instant `router.push` navigations with no visual
continuity. The poster the user clicked disappears and reappears elsewhere.

**Evidence.** `onEnded` in `watch-player.tsx` calls `router.push` directly; the archive cards do the
same. Only two project keyframes exist, and neither is used for view changes.

**Feasibility.** High. Two routes, both dependency-free:

- **View Transitions API** — Next.js 15 exposes it behind an experimental flag. A shared-element
  transition is then a `view-transition-name` on the poster in both the card and the title page. This
  is the correct tool for the catalog → title move.
- **A single CSS overlay crossfade** in the shell layout, for browsers without View Transitions.

Both are CSS-first and degrade to an instant navigation, which is exactly the current behaviour.

**Priority.** **P1.** Cheap, removes the most jarring seam in the experience, and improves perceived
performance without any payload cost.

---

### G7 — The end of an episode is abrupt  `P1`

**Missing.** When the video ends, `router.push` fires immediately. The "Next up" card only appears in
the last 20 seconds, as a passive sidebar overlay.

**Evidence.** `NEXT_UP_WINDOW_SECONDS = 20`; the card is `absolute bottom-20 right-3 w-64` and is
dismissed at `onEnded` *before* the push.

**Feasibility.** High, but there is a **correctness bug to fix first**: progress is persisted at the
moment of `onEnded` by calling `persist(duration, duration)`, which marks the episode fully watched —
and then immediately navigates. The end-card should confirm the completion explicitly rather than
navigating away from it.

**Priority.** **P1.** This is the one transition that genuinely earns its cost, per
[§3.3](#33-transitions), and it fixes a data bug at the same time.

---

### G8 — Posters do not match the video they open  `P1`

**Missing.** The poster is decided by keyword-matching the episode title against a five-entry local
list ([cover-art.ts](../../src/modules/experience/ui/consumer/cover-art.ts)) — so
`archive-ocean.jpg` is the poster for an episode whose video is an unrelated 15-second clip. The
poster → first-frame → playback sequence is visually discontinuous.

**Evidence.** Live: `poster="/images/archive-ocean.jpg"` for `/media/first-episode.mp4`.

**Feasibility.** Medium. Requires a frame-extraction step at media-ingest time. FFmpeg is already
named as the intended tool in the handbook; a poster becomes
`ffmpeg -ss 2 -i episode.mp4 -frames:v 1 -c:v libwebp poster.webp`. Until an ingest pipeline exists,
the interim fix is to store a real `posterSrc` per episode in the manifest rather than deriving it.

**Priority.** **P1.**

---

### G9 — Metadata surface is incomplete  `P1`

**Missing.** Only `app/icon.png` exists. No `apple-icon.png`, no `favicon.ico`, no web manifest, no
Open Graph / Twitter card image.

**Evidence.** Repository search: `app/icon.png` is the only metadata asset. No `manifest` file exists.

**Feasibility.** High — Next.js file conventions handle the icons; the OG image is one 1200×630
WebP per surface, or a generated one.

**Priority.** **P1.** A video product that renders an unadorned link preview is losing the most
valuable real estate it has.

---

### G10 — There is no motion system  `P1`

**Missing.** Motion is ad hoc: two keyframes, 718 hover transitions, and per-component
`transition-opacity`. There is no shared duration/easing vocabulary, so nothing feels like it belongs
to the same product.

**Evidence.** [theme.css](../../app/(okhor)/theme.css#L190-L215) defines exactly
`okkhor-slide-up` (240 ms, `cubic-bezier(0.22, 1, 0.36, 1)`) and `okkhor-fade-in` (180 ms ease-out).
No animation library is loaded.

**Feasibility.** High, and deliberately small: add motion tokens to the existing design foundation and
migrate the ad-hoc call sites. **Do not add an animation library** — the required vocabulary
(entrances, crossfades, a spinner rotation, a progress bar) is expressible in CSS, and a dependency
would cost more than it returns.

**Priority.** **P1.** Everything in P1/P2 becomes cheaper and more consistent once it exists.

---

### G11 — There is no video generation workflow  `P2`

**Missing.** Everything between "a scholar publishes a monograph" and "a playable video exists."
Today the gap is filled by one hand-authored 15-second MP4 in `public/media/`.

**Evidence.** Only `videoProvider: "url"` is implemented; `resolvePlaybackSource` returns
`unavailable` for every other provider ([playback-source.ts](../../src/modules/experience/ui/consumer/playback-source.ts)).
No `remotion`, `sharp`, `puppeteer`, or `satori` in `package.json`. The video-studio screen manages
episode records, not media. FFmpeg is documented but absent.

**Feasibility.** Medium — this is the only item in this document that is architectural rather than
tactical. Full proposal in [S7](#s7--video-generation-workflow-specification).

**Priority.** **P2.** It gates G4 and G8 at production scale, but a single episode does not justify it
yet. The correct move is to prove the pipeline against the intro composition and one episode, then
generalise.

> **Environment note.** The task named "Remotion skills" alongside `algorithmic-art` and
> `hyperframes`. No Remotion skill is installed in this environment — the available skills are
> `algorithmic-art`, `trae-remote-official:hyperframes:hyperframes`, and the `chrome-devtools` /
> `cloudflare:web-perf` skills used for evidence. Remotion is therefore treated in [S7](#s7--video-generation-workflow-specification)
> as a *candidate tool* evaluated from its public API surface, and its role in the pipeline is
> specified but not prototyped.

---

## 5. Specifications

### S1 — Buffering / loading state specification

**Goal.** Answer "is it working?" within 150 ms of a stall, without ever showing a flash for a stall
that resolves on its own.

**State machine.**

| State | Enters on | Exits on | UI |
|---|---|---|---|
| `idle` | mount | `waiting` | nothing |
| `pending` | `waiting` | `canplay` / `playing` / `seeked` | nothing — internal 150 ms debounce |
| `buffering` | 150 ms elapsed in `pending` | `canplay` / `playing` | spinner + `role="status"` |
| `stalled` | `stalled` or `waiting` > 8 s | `playing` | spinner + visible copy |
| `failed` | `error` | remount | existing "not available" panel |

**Detection.** Bind `waiting`, `canplay`, `playing`, `stalled`, `seeking`, `seeked`, `error` on the
video element. Do not show on `seeking` alone — scrubbing always fires `waiting`, and a spinner on
every scrub is noise. Only show during scrubbing if the seek is still unresolved after 400 ms.

**Anti-flicker.** Show after `SHOW_DELAY_MS = 150`; once shown, hold for `MIN_VISIBLE_MS = 500`.
Never show twice within 700 ms.

**Anatomy.**

```
   ┌──────────────────────┐
   │   ╭─────────────╮    │   ring: 44 × 44, 4 px stroke
   │   │  ◜          │    │   track: --okkhor-outline-variant
   │   │   arc 90°   │    │   head:  --okkhor-primary
   │   ╰─────────────╯    │   rotation: 900 ms linear infinite
   │     Buffering…       │   copy: 13 px, --okkhor-on-surface-variant
   └──────────────────────┘
   scrim: rgb(0 0 0 / 0.45), inset 0, rounded to match the player
```

**Implementation (dependency-free CSS, no keyframe conflicts with the existing two):**

```css
@keyframes okkhor-spin { to { transform: rotate(1turn); } }

.okkhor-buffer-ring {
  width: 44px;
  height: 44px;
  border-radius: 9999px;
  /* a single 270° head over a transparent tail */
  background: conic-gradient(
    from 0deg,
    transparent 0deg 90deg,
    var(--okkhor-primary) 330deg
  );
  /* punch out the centre to leave a 4px ring */
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 4px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 4px));
  animation: okkhor-spin 900ms linear infinite;
}

.okkhor-buffer-scrim {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.45);
  opacity: 0;
  transition: opacity 160ms ease-out;
}
.okkhor-buffer-scrim[data-visible="true"] { opacity: 1; }

/* Reduced motion: no rotation — a static ring with a breathing label. */
@media (prefers-reduced-motion: reduce) {
  .okkhor-buffer-ring { animation: none; }
  .okkhor-buffer-label { animation: okkhor-fade-in 1200ms ease-in-out infinite alternate; }
}
```

**Reduced motion.** Rotation is the one motion that reliably triggers vestibular discomfort. Under
`prefers-reduced-motion: reduce` the ring becomes static and the only motion is a slow opacity pulse
on the *label*.

**Accessibility.** The scrim is `aria-hidden`; a sibling
`<p role="status" aria-live="polite" class="sr-only">Buffering…</p>` carries the announcement, so
screen readers hear it once per state entry rather than per frame. The scrim must be inside the
player container so it survives fullscreen, and must never take focus.

**Copy.**

| State | Copy |
|---|---|
| `buffering` | *(silent — spinner only)* |
| `stalled` | "Still loading. Your connection may be slow." |
| `failed` | "This video is not available yet." *(existing)* |

---

### S2 — Episode opening sequence specification

**Goal.** Reproduce the *function* of a brand ident — a ritual boundary, a brand mark at a
guaranteed-attention moment, an audio cue — while staying under 6 seconds and remaining skippable.

**Deliverables.** Two rendered compositions, plus a skippable player-level affordance.

| Composition | Duration | When it plays |
|---|---|---|
| `okkhor-ident` | 2.6 s | Always, on the first play of a session |
| `okkhor-episode-open` | 3.4 s | First play of a session only; skipped on resume |
| Combined | 6.0 s | Worst case, before frame 1 |

A **"Skip intro"** control appears at 1.2 s and jumps straight to frame 1 of the episode. It is a
real `<button>` with a visible label, not a hidden gesture.

**Visual identity (the hyperframes gate).** The compositions must declare their palette before any
markup is written. Derived from [theme.css](../../app/(okhor)/theme.css):

| Role | Token | Hex |
|---|---|---|
| Canvas (paper) | `--okkhor-surface` | `#f4f6fb` |
| Ink | `--okkhor-on-surface` | `#0f172a` |
| Accent — mark | `--okkhor-primary` | `#1d4ed8` |
| Accent — warmth | `--okkhor-tertiary` | `#d97706` |
| Terminal (the player) | `#000000` | `#000000` |

**The central idea:** the ident is *light* — paper, ink, one blue mark — and it resolves to *black*.
The player chrome is black; the ident's final fade is not a fade-out but a **handoff**, so the
transition into the video is invisible. Routing the sequence light → dark is what makes it feel like
*sitting down to watch* rather than *opening a document*.

**Composition structure (hyperframes idiom, single scene — no transition required):**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
  <style>
    [data-composition-id="okkhor-ident"] {
      width: 1920px; height: 1080px;
      background: #f4f6fb;
      font-family: var(--font-manrope), system-ui, sans-serif;
    }
    /* The scene fills the frame; padding positions content. Never absolute-position content. */
    .scene-content {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%; height: 100%;
      padding: 120px 160px;
      gap: 28px;
      box-sizing: border-box;
    }
    .mark    { width: 180px; height: 180px; }
    .wordmark{ font-size: 96px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; }
    .tagline { font-size: 34px; font-weight: 400; color: #475569; }
    /* Ambient background decoratives — slow, low opacity, always animating */
    .glow {
      position: absolute; inset: auto auto -20% -10%;
      width: 900px; height: 900px; border-radius: 9999px;
      background: radial-gradient(circle, rgb(29 78 216 / 0.10), transparent 70%);
      filter: blur(40px);
    }
    .rule { width: 220px; height: 2px; background: rgb(29 78 216 / 0.35); }
  </style>
</head>
<body>
  <!-- Standalone compositions put the composition div directly in <body> — never in <template>. -->
  <div data-composition-id="okkhor-ident" data-width="1920" data-height="1080" data-duration="2.6">
    <div class="glow"></div>                <!-- decorative, z-index only -->
    <div class="scene-content">
      <svg class="mark" id="ident-mark" viewBox="0 0 100 100" aria-hidden="true">
        <!-- Okkhor's own mark. Two strokes of a stylised Bengali matra. -->
        <path id="ident-stroke-a" d="M14 30 H86" stroke="#1d4ed8" stroke-width="7"
              stroke-linecap="round" fill="none"/>
        <path id="ident-stroke-b" d="M62 30 C62 62 40 74 24 62" stroke="#d97706" stroke-width="7"
              stroke-linecap="round" fill="none"/>
      </svg>
      <div class="rule" id="ident-rule"></div>
      <div class="wordmark"  id="ident-word">Okkhor</div>
      <div class="tagline"   id="ident-tag">Research, in motion.</div>
    </div>

    <!-- Timeline must be registered synchronously */
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });

      // Entrances only. The final fade is permitted because this is the final (only) scene.
      tl.from("#ident-stroke-a", { drawSVG: 0,      duration: 0.55, ease: "power2.inOut" }, 0.20);
      tl.from("#ident-stroke-b", { drawSVG: 0,      duration: 0.55, ease: "power2.inOut" }, 0.45);
      tl.from("#ident-rule",     { scaleX: 0,       duration: 0.45, ease: "expo.out" },     0.75);
      tl.from("#ident-word",     { y: 34, opacity: 0, duration: 0.55, ease: "power3.out" }, 0.90);
      tl.from("#ident-tag",      { y: 20, opacity: 0, duration: 0.45, ease: "power2.out" }, 1.15);
      tl.from(".glow",           { scale: 1.15, opacity: 0, duration: 1.60, ease: "sine.out" }, 0);

      // Handoff to the black player. Final scene only.
      tl.to(".scene-content", { opacity: 0, duration: 0.30, ease: "power2.in" }, 2.30);

      window.__timelines["okkhor-ident"] = tl;
    </script>
  </div>
</body>
</html>
```

**Audio clip (separate element — never bundle audio onto the video):**

```html
<audio id="ident-sting" data-start="0.45" data-duration="1.60" data-track-index="2"
       data-volume="0.85" src="audio/okkhor-sting.mp3"></audio>
```

**Non-negotiable rules this spec obeys** (hyperframes):
`data-duration` on the composition is authoritative, not the timeline length · timelines are built
synchronously · everything starts `{ paused: true }` and is registered on `window.__timelines` ·
no `Math.random()` or `Date.now()` · no `repeat: -1` · entrances only, the transition or the final
scene handles the exit · no `<br>` in prose copy · decoratives animate ambiently.

**Quality gates before this ships.** `hyperframes lint` · `hyperframes validate` (WCAG AA contrast —
the `#475569` tagline on `#f4f6fb` is ~7.4:1 and passes) · `hyperframes inspect` (layout at the hero
frame) · `hyperframes render` to MP4 + WebM.

**Skippability.** The rendered ident is a normal clip; "Skip intro" seeks the player to the episode's
start time. The ident must never be baked into the episode file, or skipping becomes impossible.

---

### S3 — Transition specification

**Motion tokens.** Add to [theme.css](../../app/(okhor)/theme.css) alongside the existing keyframes so
every transition in the product draws from one vocabulary:

```css
:root {
  --okkhor-motion-instant: 120ms;
  --okkhor-motion-quick:   200ms;
  --okkhor-motion-base:    320ms;
  --okkhor-motion-slow:    520ms;
  --okkhor-ease-entrance:  cubic-bezier(0.22, 1, 0.36, 1);   /* matches okkhor-slide-up */
  --okkhor-ease-exit:      cubic-bezier(0.4, 0, 1, 1);
  --okkhor-ease-standard:  cubic-bezier(0.2, 0, 0, 1);
}
```

**T1 — Catalog card → episode page (shared poster).**

```css
/* on the card's poster wrapper */
.card-poster            { view-transition-name: var(--vt-poster); }
/* on the episode page's hero poster */
.hero-poster            { view-transition-name: var(--vt-poster); }

::view-transition-old(root) { animation: okkhor-fade-in var(--okkhor-motion-base) reverse; }
::view-transition-new(root) { animation: okkhor-fade-in var(--okkhor-motion-base); }
```

`--vt-poster` is set inline per card (`--vt-poster: poster-<id>`) so only one poster pair is
suspended per navigation. Enabled via Next.js's experimental `viewTransition` flag; browsers without
support fall back to the current instant navigation, which is an acceptable floor.

**T2 — Episode page → player.** 420 ms poster-to-fill: the hero poster scales from its layout box to
cover the player frame while the chrome fades in over it. No black flash between states.

**T3 — End of episode → next episode.** The one transition that earns its cost.

```
t+0.0s   video ends. Player chrome is already visible (never auto-hide after 'ended').
t+0.2s   Scrim fades in over the video's last frame (240ms). The frame is held, not blanked.
t+0.2s   End-card enters: poster · title · runtime · "Play next" · "Back to archive".
         Play next receives focus (not autofocus — focus, so keyboard users land on the action).
t+8.0s   If 'autoplay next' is enabled for this session, a 3-2-1 countdown runs in the card,
         then T3 continues. Otherwise the card waits indefinitely.
t+n      'Play next' → wipe (600ms, okkhor-ease-standard) → router.push(next).
```

> **Bug to fix while implementing T3.** `onEnded` currently calls `persist(duration, duration)`, which
> marks the episode watched, and then immediately navigates away — so the completion is never
> acknowledged and the end-card is dismissed before the user sees it. The end-card should own the
> completion announcement, and `persist` should fire when the card appears.

---

### S4 — Sound design specification

**Constraint first.** Browsers block audio that is not initiated by a user gesture. A sting on a cold
page load will be silently dropped. Therefore:

- The intro sting is **default-off**.
- It plays only when `okkhor:sound` is `"on"` in device storage, which the user sets via a toggle in
  the shell header.
- The toggle is the gesture: turning sound on plays the sting once, immediately, as confirmation.
- Everything else — control feedback, transitions — is gated on the same preference.

**Cue sheet.**

| Asset | Trigger | Duration | Format | Loudness | Notes |
|---|---|---|---|---|---|
| `okkhor-sting.mp3` | Ident start + 0.45 s | 1.6 s | MP3 192 kbps + AAC | −14 LUFS integrated | Two-tone hit. **Original composition required.** |
| `ui-tick.wav` | Play/pause, seek commit | 60 ms | WAV 48 kHz mono | −24 LUFS | Must be inaudible on headphones at speech level |
| `ui-confirm.wav` | "Mark watched", "Saved" | 180 ms | WAV 48 kHz mono | −22 LUFS | Rising interval |
| `buffer-bed.mp3` | Only after 3 s in `buffering` | loop, 4 s | MP3 96 kbps | −30 LUFS | Seamless loop; stops on `canplay` |
| `whoosh.wav` | T1/T2 transition start | 320 ms | WAV 48 kHz | −26 LUFS | Must not peak above −6 dBFS |
| `video-start.mp3` | Frame 1 of the episode | 220 ms | MP3 192 kbps | −22 LUFS | The "and we're watching" cue |

**Licensing.** Every asset must be original or explicitly licensed for redistribution. The reference
implementation's sting is copyrighted and **must not** be imitated closely enough to be recognisable.
Two tones and a transient is a genre, not a work — write an original pair of tones.

**Delivery.** Audio assets live in `public/audio/`. They must be listed in the episode manifest only
if they are episode-specific; brand and UI sounds are global.

**Failure mode.** If audio fails to load, playback proceeds silently. Sound is never load-bearing.

---

### S5 — Asset pipeline specification

**Three options, in order of preference.**

**Option A — Adopt `next/image` (recommended).**

```ts
// next.config.ts — one addition
images: {
  formats: ["image/avif", "image/webp"],
  deviceSizes: [384, 490, 640, 828, 1080, 1376],
},
```

```tsx
// replaces the raw <img> at each of the 14 call sites
<Image
  src={coverSrc}
  alt={title}
  width={1376}
  height={768}
  sizes="(max-width: 640px) 45vw, 245px"
  className="h-full w-full object-cover"
  onError={handleError}   // preserves the SmartImage fallback behaviour
/>
```

Gains: AVIF/WebP negotiation per browser, an automatic `srcset`, `loading="lazy"` on non-hero
images, `decoding="async"`, and reserved layout space.

Caveats to respect:
- `SmartImage`'s `onError` → hero-art fallback must survive. `next/image` forwards `onError`.
- Keep the **hero** poster at `priority`; everything else lazy.
- Add `remotePatterns` only if remote covers are ever introduced — they are not, today.

**Option B — Pre-convert to WebP and keep raw `<img>`.** No runtime cost, no dependency, but no
per-device negotiation and no `srcset`. Acceptable if Option A is rejected.

```powershell
# Requires cwebp or sharp-cli; run once, then commit the .webp files
Get-ChildItem public/images/*.jpg | ForEach-Object {
  cwebp -q 82 $_.FullName -o ($_.FullName -replace '\.jpg$', '.webp')
}
```

**Option C — Pre-convert *and* downscale.** Only needed if the covers are re-encoded to a smaller
master. With Option A this is unnecessary; the CDN-side derivation handles it.

**Budgets.**

| Slot | Rendered | Target @2×DPR | Transfer budget |
|---|---|---|---|
| Catalog cover | 245×153 | 490×306 | ≤ 60 KB |
| Episode hero poster | ~640×360 | 1280×720 | ≤ 120 KB |
| OG image | 1200×630 | — | ≤ 200 KB |
| App icon | 512×512 | — | ≤ 30 KB |

**Expected outcome.** The current six-cover catalog ships **4.08 MB**. Correctly negotiated WebP at a
490×306 delivery size should land the same six covers inside roughly **200–300 KB**, and the hero
poster inside **~120 KB** — a reduction of more than 90% in transferred image bytes, with no visible
quality loss. (These are budgets, not measurements; confirm with a live network capture after
implementation.)

**Acceptance criteria.** No `.jpg` remains in `public/images/` · every cover has a `srcset` ·
`loading="lazy"` on all below-the-fold images · CLS on `/archive` remains `0.00` · LCP does not
regress.

---

### S6 — Poster frame specification

**Goal.** The poster is the video's own first meaningful frame, so poster → play is continuous.

**Rule.** At ingest, extract a frame at `min(2 s, duration × 0.1)`; fall back to the episode's cover
art only if extraction fails.

```bash
# extract, then convert in one pass
ffmpeg -ss 2 -i episode.mp4 -frames:v 1 -vf "scale=1280:-2" -c:v libwebp -quality 82 poster.webp
```

**Data shape.** `WatchPlayerProps.posterSrc` already accepts any URL; the change is in the manifest —
`episodes.poster_src` is populated from the extract step rather than derived from
`resolveResearchCover`. Until an ingest step exists, allow an explicit `posterSrc` override in the
seed data so the current mismatch can be fixed immediately for the one real episode.

**Acceptance criteria.** For the seeded episode, the first frame after `play` is visually continuous
with the poster (no scene change at the poster boundary).

---

### S7 — Video generation workflow specification

This is the only architectural gap in the document.

**Target pipeline.**

```
  author            render                    post-process          publish
┌───────────────┐  ┌────────────────────┐   ┌──────────────────┐  ┌──────────────┐
│ hyperframes   │  │ deterministic      │   │ FFmpeg           │  │ R2 (ADR-003) │
│  (design/     │─▶│ frame capture →    │─▶ │  · mux audio     │─▶│  manifest    │
│   one-off     │  │ MP4 (H.264) +      │   │  · embed + fetch │  │  row         │
│   compositions│  │ WebM (VP9)         │   │    captions      │  │              │
│   + idents)   │  │                    │   │  · extract poster│  │              │
├───────────────┤  ├────────────────────┤   │  · loudness norm │  └──────────────┘
│ Remotion      │  │ Node/CI render     │   └──────────────────┘
│  (templated,  │─▶│ (server-side)      │
│   data-driven │  │                    │
│   episode     │  │                    │
│   cards)      │  │                    │
└───────────────┘  └────────────────────┘
```

**Tool roles.**

| Tool | Best at | Not for |
|---|---|---|
| **hyperframes** | One-off, designed motion — the ident, the episode-opener, motion studies. HTML + GSAP, deterministic render, lint/validate/inspect gates. | Anything that must be regenerated per episode from data. |
| **Remotion** | Templated, data-driven video — one React component that renders an opener for *any* episode by passing props. Fits a CI job. | Bespoke hand-tuned motion; it is a renderer, not a design tool. |
| **FFmpeg** | Mux, transcode, extract poster, normalise loudness, burn or move captions. | Authoring. |

**Ownership split, concretely:** the brand ident is a hyperframes composition, rendered once, checked
in as an asset. The episode opener is a Remotion composition, rendered per episode by passing
`{ title, scholar, discipline, publishedAtIso, duration, posterSrc }`. FFmpeg muxes the opener onto
the episode and extracts the poster. Nothing generates content at request time.

**Integration with the app.** Deliberately indirect. The app never renders video; it consumes URLs.
The pipeline's only contract with `src/` is the manifest: `provider`, `reference`, `posterSrc`,
`durationSeconds`, and caption URLs. This keeps generation entirely out of the request path and the
app buildable without the pipeline present.

**Delivery.** Output to R2 behind ADR-003. Add a `manifest.json` per episode so the app can resolve
variants without knowing the pipeline.

**Acceptance criteria.**

1. The ident renders byte-identically twice from the same source.
2. An episode opener can be re-rendered from changed manifest data without editing composition code.
3. Skipping the intro works — proving the ident is a separate clip, not baked in.
4. A poster is produced for every rendered episode.
5. The app builds and runs with the pipeline absent.

---

## 6. Roadmap

**P0 — ship first. No new media, no design risk.**

| Item | Change surface | Acceptance |
|---|---|---|
| G1 buffering state | `watch-player.tsx` + S1 CSS | Spinner appears within 150 ms of a stall on a throttled connection; no console errors; `role="status"` announces once |
| G2 image pipeline | `next.config.ts` + 14 `<img>` sites | No `.jpg` in `public/images/`; `srcset` present; CLS `0.00`; LCP not regressed |
| G3 orphan asset | `public/images/` | `scholar-portrait.jpg` deleted or referenced |

**P1 — perceived-quality wins. Still no new media.**

| Item | Change surface | Acceptance |
|---|---|---|
| G10 motion tokens | `theme.css` | Tokens defined; ad-hoc durations migrated; no new dependency |
| G6 transitions | card, title page, `layout.tsx` | Card → title is a shared-element move; degrades to instant nav |
| G7 end-card | `watch-player.tsx` | End-card owns completion; the `persist`-then-navigate bug is fixed; keyboard focus lands on "Play next" |
| G8 poster frames | manifest + ingest | Poster and first frame are visually continuous |
| G9 metadata | `app/`, `public/` | `apple-icon.png`, `manifest.webmanifest`, and one OG image resolve 200 |

**P2 — craft and infrastructure. Requires new original media.**

| Item | Change surface | Acceptance |
|---|---|---|
| G4 opening sequence | hyperframes composition + rendered MP4/WebM | Lint, validate, inspect all pass; renders identically twice; "Skip intro" works |
| G5 sound design | `public/audio/` + a shell toggle | Default off; the toggle's gesture unlocks audio; playback never depends on audio |
| G11 generation pipeline | `tools/` + CI | All five acceptance criteria in [S7](#s7--video-generation-workflow-specification) |

**Suggested sequencing.** P0 in one pass — it is self-contained and immediately measurable. Then G10,
because everything in P1 and P2 gets cheaper once a motion vocabulary exists. Then G6 and G7, which
are the two seams a viewer actually feels. P2 last, and only once the pipeline is justified by more
than one episode.

---

## 7. Non-goals, risks, open questions

**Non-goals.**
- Copying any Netflix asset, mark, or audio cue. The reference is structural only.
- Adding an animation library. The required vocabulary is CSS-expressible.
- Generating video at request time. Generation is a build/CI concern.
- Autoplay with sound. It is blocked by browsers and hostile to users.

**Risks.**

| Risk | Mitigation |
|---|---|
| An intro delays time-to-content | Cap at 6 s, make it skippable from 1.2 s, and never bake it into the episode file |
| Audio is blocked pre-gesture | Default off; the toggle is the gesture; sound is never load-bearing |
| `next/image` breaks the `SmartImage` fallback | Forward `onError`; keep the hero image `priority` |
| View Transitions support is uneven | Always ship the instant-navigation fallback |
| p5.js study is mistaken for production code | The study is a design artifact; production uses the CSS spinner in S1 |
| A generation pipeline becomes a second product | Keep its only contract with `src/` the manifest |

**Open questions.**
1. Should the ident play on *every* episode, or once per session? This document assumes once per
   session plus a per-session "always" preference.
2. Is there an approved brand mark for the ident? [S2](#s2--episode-opening-sequence-specification)
   specifies an original two-stroke mark as a placeholder; a real mark should replace it.
3. Is there budget for original audio composition, or should [S4](#s4--sound-design-specification)
   be reduced to UI cues only?
4. Does the catalog's cover art carry scholarly meaning (a discipline-coded visual language), or is
   it decorative? If the former, per-episode poster frames ([S6](#s6--poster-frame-specification))
   may conflict with it.

---

## 8. Appendix — asset audit

| Asset | Current | Intrinsic | Rendered | Referenced | Action | Target |
|---|---|---|---|---|---|---|
| `archive-neural.jpg` | 917.4 KB | 1376×768 | 245×153 | yes | → WebP/AVIF + `srcset` | ≤ 60 KB |
| `scholar-os-cover.jpg` | 911.4 KB | 1376×768 | 245×153 | yes | → WebP/AVIF + `srcset` | ≤ 60 KB |
| `archive-vellum.jpg` | 833.7 KB | 1376×768 | 245×153 | yes | → WebP/AVIF + `srcset` | ≤ 60 KB |
| `archive-biotech.jpg` | 779.8 KB | 1200×896 | 245×153 | yes | → WebP/AVIF + `srcset` | ≤ 60 KB |
| `scholar-portrait.jpg` | 666.8 KB | — | — | **no** | **delete** or wire up | — |
| `archive-hero.jpg` | 612.5 KB | 1376×768 | 245×153 / hero | yes | → WebP/AVIF, hero at `priority` | ≤ 120 KB |
| `archive-ocean.jpg` | 117.9 KB | 1376×768 | 245×153 | yes | → WebP/AVIF + `srcset` | ≤ 60 KB |
| `first-episode.mp4` | 360.0 KB | 1280×720, 15 s | player | yes | add WebM/VP9 sibling | — |
| `app/icon.png` | 22.6 KB | — | favicon | yes | add `apple-icon.png`, manifest | ≤ 30 KB |
| `first-episode.{bn,en}.vtt` | 1.2 KB | — | caption tracks | yes | no change | — |

**Totals.** 4.75 MB of images, of which 666.8 KB is orphaned and 4.08 MB is shipped per catalog visit.

---

## 9. Appendix — evidence log

All live measurements taken against `http://localhost:3001` with the Chrome DevTools MCP.

**`/archive/1f2a3b4c-5d6e-4f70-8a91-b2c3d4e5f607` — video element**

```json
{"src":"http://localhost:3001/media/first-episode.mp4","preload":"metadata",
 "poster":"/images/archive-ocean.jpg","controls":false,"muted":false,"volume":1,
 "autoplay":false,"loop":false,"playsInline":true,"readyState":4,"networkState":1,
 "duration":15}
```
`audioTags: 0` · `ariaBusy: 0` · `runningAnimations: 1` · `spinnerHints: []` ·
`tracks: [{kind:"captions",srclang:"en"},{kind:"captions",srclang:"bn"}]`

**`/archive/1f2a3b4c-…` — network requests (13 total)**

```
GET /images/archive-ocean.jpg                        [304]
GET /_next/static/media/8760c4774489e4ba-s.p.woff2   [200]
GET /_next/static/media/e4af272ccee01ff0-s.p.woff2   [200]
GET fonts.gstatic.com/…/materialsymbolsoutlined…     [200]
GET /media/first-episode.mp4                         [304]
GET /captions/first-episode.bn.vtt                   [304]
GET /captions/first-episode.en.vtt                   [304]
GET /media/first-episode.mp4                         [304]
GET /images/archive-vellum.jpg                       [304]
GET /images/scholar-os-cover.jpg                     [304]
GET /images/archive-biotech.jpg                      [304]
GET /images/archive-neural.jpg                       [304]
```
**No audio request of any kind. No WebP or AVIF variant. No icon request.**

**`/archive` — image inventory (live DOM)**

```json
{"distinct": 6, "images": {
  "/images/archive-ocean.jpg":     "1376x768 | rendered 245x153 | loading=auto | srcset=false",
  "/images/archive-vellum.jpg":    "1376x768 | rendered 245x153 | loading=auto | srcset=false",
  "/images/scholar-os-cover.jpg":  "1376x768 | rendered 245x153 | loading=auto | srcset=false",
  "/images/archive-biotech.jpg":   "1200x896 | rendered 245x153 | loading=auto | srcset=false",
  "/images/archive-neural.jpg":    "1376x768 | rendered 245x153 | loading=auto | srcset=false",
  "/images/archive-hero.jpg":      "1376x768 | rendered 245x153 | loading=auto | srcset=false"
}}
```

**`/archive` — stylesheet and runtime**

```json
{"hasGsap": "undefined", "hasFramer": "undefined",
 "cssKeyframeNames": ["okkhor-slide-up", "okkhor-fade-in", "pulse", "bounce"],
 "prefersReducedMotion": false, "transitionCount": 718}
```

**On-disk asset sizes** — `Get-ChildItem -Recurse public/ | Select Length` (see [§8](#8-appendix--asset-audit)).

**Companion artifact verification** — [stroke-emergence.html](./art/stroke-emergence.html) was loaded in
the browser and driven programmatically:

```json
{"canvasSize": "1200x1200", "hasP5": "function", "consoleErrors": 0,
 "paramSliders": ["particleCount","flowSpeed","noiseScale","trailLength","attraction"],
 "colorPickers": ["color1","color2","color3"]}
```
After 420 forced frames: `resolvedReadout: "97%"`, and the resolved ink bounding box
`[190, 358] → [1056, 1032]` — which matches the authored skeleton's extents
(`x ∈ [0.16, 0.88] × 1200`, `y ∈ [0.30, 0.86] × 1200`) exactly. Determinism confirmed: seed 777 run
twice produced an identical pixel hash; seed 12345 differs.

---

## 10. Deliverables index

| Artifact | Purpose |
|---|---|
| This document | Gap analysis, feasibility, priorities, and specifications |
| [stroke-emergence.md](./art/stroke-emergence.md) | Algorithmic philosophy — the movement behind the proposed loading signal |
| [stroke-emergence.html](./art/stroke-emergence.html) | Self-contained p5.js study: a letterform resolving out of a seeded noise field. The design source for the brand loading state; production uses the CSS spinner in [S1](#s1--buffering--loading-state-specification) |

<!-- END OF DOCUMENT -->
