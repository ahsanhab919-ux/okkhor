# Plan: Player Brand Experience — Netflix-Style Brand Moments Inside the Player

Source: `docs/superpowers/specs/2026-12-03-player-brand-experience-design.md` (commit `8ddb136`)
Created: 2026-12-03
Status: draft for review
Branch: `fix/cdn-r2-delivery`

## Summary

Four independently-shippable increments that wrap the existing bespoke player in brand, using only
the assets already in `public/brand/` and the `--okkhor-*` tokens already in `theme.css` (spec §4.6).
Nothing crosses the island boundary (`ADR-002`): every surface is rendered from data `watch-player.tsx`
already holds — poster, title, `nextUp`, reduced-motion, playback state.

1. **Branded buffering** — upgrade the existing `.okkhor-buffer-scrim` in place: a primary-tinted
   veil plus the small lockup above the loader ring (`D1`).
2. **Persistent watermark** — a bottom-left `okkhor-mark-reverse.svg`, decorative and
   non-interactive, suppressed under the hero `compact` variant (`D4`, `D8`, `D10`).
3. **Intro sting** — a load-time lockup overlay that yields on `canplay` **and** a deliberate
   `INTRO_MIN_BEAT_MS` beat; the static lockup under reduced motion (`D3`, `D6`).
4. **Branded end-card** — a full-screen next-episode takeover replacing the small bottom-right card,
   with a countdown, a Cancel control, and no auto-advance under reduced motion (`D5`, `D6`).

Delivery order and dependencies are the spec's §6. Acceptance criteria are the spec's §7; the
mapping to executable proofs is in **Acceptance-criteria → proof** below.

## Assessment — what exists today (evidence-backed)

| Area | State | Evidence |
|---|---|---|
| Buffering scrim | Flat black, ring only | `.okkhor-buffer-scrim { background: rgb(0 0 0 / 0.45) }`, ring `<img>` with no lockup ([theme.css](file:///c:/Users/USER/New%20folder/app/(okhor)/theme.css#L248-L273), [watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L915-L932)) |
| Watermark | **Absent** | No brand mark is rendered over the frame |
| Intro sting | **Absent** | The player mounts straight into the poster/chrome; no load-time overlay |
| Next-up card | Small bottom-right card | Rendered from `showNextUp` + `nextUp` ([watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L991-L1007)) |
| Reduced-motion helper | **Available in-island** | `prefersReducedMotion()` reads `window.matchMedia` ([watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L144-L150)) |
| Labels seam | Additive optional keys | `WatchPlayerLabels` + `DEFAULT_LABELS` (`Required<…>`) ([watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L64-L118)) |
| Telemetry seam | `emitPlaybackEvent` | 5 playback names, posts to `/api/analytics/events` ([playback-events.ts](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/playback-events.ts#L8-L14)) |
| Taxonomy | 9 event names | `ANALYTICS_EVENT_NAMES`; the recorder validates against it ([analytics-types.ts](file:///c:/Users/USER/New%20folder/src/modules/analytics/domain/analytics-types.ts#L5-L15)) |

**The fact that shapes the design:** the player already has the three seams this spec needs — the
buffering scrim (reused by the intro), `prefersReducedMotion()` (the motion contract for every new
surface), and `emitPlaybackEvent` (the telemetry). Every increment is a layer, not a rewrite.

## Files (whole-plan)

- **Create**
  - `src/modules/experience/ui/consumer/brand-watermark.tsx` *(inc 2)*
  - `src/modules/experience/ui/consumer/brand-intro.tsx` *(inc 3)*
  - `src/modules/experience/ui/consumer/brand-endcard.tsx` *(inc 4)*
- **Modify**
  - `app/(okhor)/theme.css` *(inc 1–4: `.okkhor-brand-*` classes + the scrim tint)*
  - `src/modules/experience/ui/consumer/watch-player.tsx` *(inc 1–4)*
  - `src/modules/experience/ui/consumer/playback-events.ts` *(inc 3, 4: new event names)*
  - `src/modules/analytics/domain/analytics-types.ts` *(inc 3, 4: taxonomy)*
  - `tests/integration/watch-player.test.tsx` *(inc 1–4)*
  - `tests/unit/analytics-service.test.ts` *(inc 3, 4: taxonomy length)*

## Decomposition

Each row is one increment (one mergeable PR). Files recur across increments only where the spec's
own delivery order demands it (noted with **↻**); the later increment edits the file the earlier one
produced.

| # | Increment | Files | Ships in |
|---|---|---|---|
| 1 | Branded buffering | `theme.css`, `watch-player.tsx`, `watch-player.test.tsx` | inc 1 |
| 2 | Persistent watermark | `brand-watermark.tsx`, `watch-player.tsx` **↻**, `theme.css` **↻**, `watch-player.test.tsx` **↻** | inc 2 |
| 3 | Intro sting | `brand-intro.tsx`, `watch-player.tsx` **↻**, `theme.css` **↻**, `playback-events.ts`, `analytics-types.ts`, `analytics-service.test.ts`, `watch-player.test.tsx` **↻** | inc 3 |
| 4 | Branded end-card | `brand-endcard.tsx`, `watch-player.tsx` **↻**, `theme.css` **↻**, `playback-events.ts` **↻**, `analytics-types.ts` **↻**, `analytics-service.test.ts` **↻**, `watch-player.test.tsx` **↻** | inc 4 |

Increments 1 and 2 are pure additions with no cross-increment dependency; 3 reuses the scrim's
structure and introduces the `reducedMotion` state; 4 reuses that state and is self-contained behind
the existing `showNextUp` flag.

## Cross-plan dependency (taxonomy length)

The `media-delivery-hardening` plan adds `playback_recovery` to `PLAYBACK_EVENT_NAMES` and
`ANALYTICS_EVENT_NAMES` and moves the taxonomy to **10** (it owns that edit and the
`toHaveLength(10)` assertion). **This plan assumes that landed first.** Increment 3 then adds
`brand_intro_shown` (10 → **11**) and increment 4 adds `brand_endcard_shown` +
`brand_endcard_auto_advance` (11 → **13**), so the final launch taxonomy is **13 names** across both
plans. If this plan ships *before* `media-delivery-hardening`, every expected length below is one
lower (11 → 10, 13 → 12) and `playback_recovery` becomes the later addition; the only change is the
literal in `analytics-service.test.ts`.

Every new name must be added to **both** `PLAYBACK_EVENT_NAMES` (the client's own union) and
`ANALYTICS_EVENT_NAMES` (the server's validation tuple), or `POST /api/analytics/events` rejects the
event with `ANALYTICS_VALIDATION_FAILED`.

---

## Increment 1 — Branded buffering

**Goal.** The existing `.okkhor-buffer-scrim` gains a brand tint and the small lockup above the
loader ring, without changing its trigger, timings, or `aria-live` behaviour (`D1`).

### 1.1 Brand tint + lockup class

File: `app/(okhor)/theme.css`

In `.okkhor-buffer-scrim`, replace the flat background (line 255) with a primary-tinted veil:

```css
  /* Branded scrim (D1): a primary-tinted veil over the frame, not flat black. */
  background:
    radial-gradient(circle at 50% 38%, rgb(29 78 216 / 0.32), transparent 60%),
    rgb(0 0 0 / 0.6);
```

Add the lockup class directly after `.okkhor-buffer-ring`:

```css
/* The small lockup that sits above the loader ring inside the branded scrim (D1). */
.okkhor-brand-lockup {
  display: block;
  width: clamp(96px, 26%, 148px);
  height: auto;
  margin-bottom: 4px;
  opacity: 0.92;
}
```

### 1.2 Render the lockup in the scrim

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Inside the scrim's inner `flex flex-col items-center gap-3` (line 917), insert the lockup **before**
the ring `<img>`:

```tsx
        <div className="flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
          <img src="/brand/okkhor-lockup-horizontal.svg" alt="" className="okkhor-brand-lockup" />
          {/* The brand loader (M8) — an animated SVG, so it is deliberately not routed through
              next/image (the optimizer would strip the embedded animation). */}
          <img
            src="/brand/okkhor-loader.svg"
            alt=""
            width={44}
            height={44}
            className="okkhor-buffer-ring"
          />
          {stalled && (
            <p className="okkhor-buffer-label text-white/85">{labels.stalled}</p>
          )}
        </div>
```

The scrim's `aria-hidden="true"` (line 916) and the sibling `role="status"` paragraph (lines 933–935)
are unchanged: the screen reader still hears only `labels.buffering` / `labels.stalled`.

### 1.3 Verify

```bash
npx vitest run tests/integration/watch-player.test.tsx
npm run typecheck
```

Add one case to the existing `watch player buffering indicator` suite in
`tests/integration/watch-player.test.tsx` (the suite already has `scrim(container)`, `playSpy`, and
fake timers):

```tsx
  it("renders the brand lockup inside the buffering scrim", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.waiting(video);
    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(scrim(container).querySelector(".okkhor-brand-lockup")).not.toBeNull();
  });
```

The five existing buffering assertions (150 / 149 / 500 / 400 ms and the 8000 ms stall) must stay
green — this increment changes the scrim's *look*, not its contract.

---

## Increment 2 — Persistent watermark

**Goal.** A `BrandWatermark` pins `okkhor-mark-reverse.svg` at the bottom-left of the frame for the
whole playthrough, decorative and non-interactive, and is absent under the hero `compact` variant
(`D4`, `D8`, `D10`).

### 2.1 The component

File: `src/modules/experience/ui/consumer/brand-watermark.tsx` (new)

```tsx
"use client";

/**
 * The persistent bottom-left brand watermark (`D4`, `D8`). Decorative and non-interactive: it is
 * `aria-hidden` and `pointer-events-none`, so it never intercepts a click or covers the captions or
 * the transport bar. `watch-player.tsx` suppresses it under the hero `compact` variant (`D10`).
 */
export function BrandWatermark() {
  return (
    <div className="okkhor-brand-watermark" aria-hidden="true">
      {/* The reverse mark reads on the dark picture; an SVG, so never routed through next/image. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
      <img src="/brand/okkhor-mark-reverse.svg" alt="" width={28} height={28} />
    </div>
  );
}
```

### 2.2 Mount it

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Add the import beside the existing consumer imports:

```tsx
import { BrandWatermark } from "./brand-watermark";
```

Render it as a direct child of the player container (the `<div ref={containerRef} …>` at line 810),
immediately after the `role="status"` paragraph (line 935), so it sits above the picture and below
the chrome regardless of `chromeShown`:

```tsx
      {!compact && <BrandWatermark />}
```

### 2.3 Styles

File: `app/(okhor)/theme.css` (append beside the other player classes)

```css
/* D4 — persistent bottom-left watermark. Sits above the picture, clear of the control bar, and
   never takes pointer events. The player uses 12/16px chrome padding, so the offsets match. */
.okkhor-brand-watermark {
  position: absolute;
  left: 16px;
  bottom: 76px;
  z-index: 15;
  opacity: 0.55;
  pointer-events: none;
}
.okkhor-brand-watermark img {
  display: block;
  width: 28px;
  height: 28px;
}
```

### 2.4 Verify

```bash
npx vitest run tests/integration/watch-player.test.tsx
npm run typecheck
```

Add a new suite to `tests/integration/watch-player.test.tsx`:

```tsx
/*
 * D4/D10 — the persistent watermark is a decoration for the full player only; the hero `compact`
 * variant renders no interactive chrome and no watermark.
 */
describe("watch player brand watermark", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders for the normal player and is suppressed under compact", () => {
    const { container, unmount } = renderPlayer();
    expect(container.querySelector(".okkhor-brand-watermark")).not.toBeNull();
    unmount();

    const { container: hero } = renderPlayer({ compact: true });
    expect(hero.querySelector(".okkhor-brand-watermark")).toBeNull();
  });
});
```

---

## Increment 3 — Intro sting

**Goal.** A `BrandIntro` overlay shows a lockup over the poster on mount and dismisses only once the
video has reached `canplay` **and** the deliberate `INTRO_MIN_BEAT_MS` beat has elapsed; under
reduced motion it shows the static asset and skips the beat (`D3`, `D6`). It emits
`brand_intro_shown` once on mount (`D9`).

### 3.1 The component

File: `src/modules/experience/ui/consumer/brand-intro.tsx` (new)

```tsx
"use client";

import { useEffect, useState } from "react";

/**
 * The deliberate beat the sting holds before it may fade (`D3`, §4.2). It is the only hard-coded
 * duration in the brand layer; tune it after real `brand_intro_shown` telemetry (spec §9).
 */
export const INTRO_MIN_BEAT_MS = 1200;

/** Matches `--okkhor-motion-duration-slow`, the fade the scrim uses. */
const INTRO_FADE_MS = 320;

type BrandIntroProps = {
  /** True once the video has fired `canplay`. */
  ready: boolean;
  /** When set, the beat is skipped and the static lockup is shown (`D6`). */
  reducedMotion: boolean;
  /** Screen-reader label; the surface is `aria-hidden`, so this is a courtesy alt only. */
  alt: string;
};

/**
 * The load-time brand sting (`D3`, §4.2): a lockup over the poster that yields only once `canplay`
 * has fired **and** the beat has elapsed. It never gates playback, never takes pointer events, and
 * is `aria-hidden` (`D8`); a failure elsewhere replaces the player before it can mask an error.
 */
export function BrandIntro({ ready, reducedMotion, alt }: BrandIntroProps) {
  const [beatElapsed, setBeatElapsed] = useState(reducedMotion);
  const [gone, setGone] = useState(false);
  const dismissing = ready && beatElapsed;

  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    const timer = setTimeout(() => setBeatElapsed(true), INTRO_MIN_BEAT_MS);

    return () => clearTimeout(timer);
  }, [reducedMotion]);

  useEffect(() => {
    if (!dismissing) {
      return;
    }

    const timer = setTimeout(() => setGone(true), reducedMotion ? 0 : INTRO_FADE_MS);

    return () => clearTimeout(timer);
  }, [dismissing, reducedMotion]);

  if (gone) {
    return null;
  }

  return (
    <div
      className="okkhor-brand-intro"
      data-dismissed={dismissing}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
      <img
        src={
          reducedMotion ? "/brand/okkhor-loader-static.svg" : "/brand/okkhor-lockup-horizontal.svg"
        }
        alt={alt}
        className="okkhor-brand-intro-lockup"
      />
    </div>
  );
}
```

### 3.2 Mount it and emit the telemetry

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Add the import:

```tsx
import { BrandIntro } from "./brand-intro";
```

Add the label keys to `WatchPlayerLabels` (line 64) and `DEFAULT_LABELS` (line 97) — the default set
is `Required<WatchPlayerLabels>`, so every key needs one:

```tsx
  // in WatchPlayerLabels, after `nextUp?: string;`
  introAlt?: string;
```

```tsx
  // in DEFAULT_LABELS, after `nextUp: "Next up",`
  introAlt: "Okkhor",
```

Add two pieces of state beside the other `useState` calls (line 190 and below):

```tsx
  // The motion contract for every brand surface (`D6`); read once — the OS setting is stable.
  const [reducedMotion] = useState(() => prefersReducedMotion());
  const [introReady, setIntroReady] = useState(false);
```

Emit `brand_intro_shown` once, when the sting is actually mounted (skip the `compact` hero):

```tsx
  useEffect(() => {
    if (compact) {
      return;
    }

    emitPlaybackEvent({
      name: "brand_intro_shown",
      sessionId,
      episodeId,
      properties: { reducedMotion },
    });
  }, [compact, episodeId, reducedMotion, sessionId]);
```

Set `introReady` when the video reaches `canplay` — extend the existing handler (line 881):

```tsx
        onCanPlay={() => {
          setIntroReady(true);
          hideBuffer();
        }}
```

Render the sting as a direct child of the container, right after `</video>` (line 913) and **before**
the buffering scrim — its higher `z-index` keeps it on top until it fades:

```tsx
      {!compact && <BrandIntro ready={introReady} reducedMotion={reducedMotion} alt={labels.introAlt} />}
```

### 3.3 Styles

File: `app/(okhor)/theme.css` (append)

```css
/* D3 — the load-time intro sting. Full-frame, `aria-hidden`, never interactive; it sits above the
   buffering scrim (z 20) so the two never fight, and fades once `canplay` and the beat have both
   passed. */
.okkhor-brand-intro {
  position: absolute;
  inset: 0;
  z-index: 24;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.72);
  pointer-events: none;
  opacity: 1;
  transition: opacity var(--okkhor-motion-duration-slow) var(--okkhor-motion-ease-out);
}
.okkhor-brand-intro[data-dismissed="true"] {
  opacity: 0;
}
.okkhor-brand-intro-lockup {
  width: clamp(160px, 40%, 260px);
  height: auto;
  animation: okkhor-fade-in var(--okkhor-motion-duration-slow) var(--okkhor-motion-ease-out) both;
}
```

Extend the existing `prefers-reduced-motion` block (line 282) with the intro so the fade and the
entrance are both suppressed:

```css
  .okkhor-brand-intro,
  .okkhor-brand-intro-lockup {
    animation: none;
    transition: none;
  }
```

### 3.4 Telemetry taxonomy

File: `src/modules/experience/ui/consumer/playback-events.ts`

Add the name to `PLAYBACK_EVENT_NAMES`:

```ts
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "brand_intro_shown",
] as const;
```

File: `src/modules/analytics/domain/analytics-types.ts`

Add the same name to `ANALYTICS_EVENT_NAMES` (after `resume_success`), taking the launch taxonomy to
**11** under the ordering assumption in **Cross-plan dependency**:

```ts
export const ANALYTICS_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
  "resume_success",
  "returning_watcher",
  "brand_intro_shown",
] as const;
```

### 3.5 Verify

```bash
npx vitest run tests/integration/watch-player.test.tsx tests/unit/analytics-service.test.ts
npm run typecheck
```

Update the taxonomy assertion in `tests/unit/analytics-service.test.ts` (line 68):

```ts
  it("covers the full eleven-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(11);
  });
```

Add a new suite to `tests/integration/watch-player.test.tsx` (fake timers, so it pins the beat):

```tsx
/*
 * D3/D6 — the intro sting. It must hold past the beat when the video has not reached canplay, and
 * yield only once canplay has fired AND the beat has elapsed; reduced motion skips the beat.
 */
describe("watch player brand intro", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const intro = (container: HTMLElement) => container.querySelector(".okkhor-brand-intro");

  it("holds the sting past the beat until canplay, then dismisses", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(intro(container)).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    // The beat elapsed, but the video has not reached canplay — the sting still holds.
    expect(intro(container)).toHaveAttribute("data-dismissed", "false");

    fireEvent.canPlay(video);
    expect(intro(container)).toHaveAttribute("data-dismissed", "true");

    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(intro(container)).toBeNull();
  });

  it("skips the beat and shows the static lockup under reduced motion", () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(container.querySelector('img[src="/brand/okkhor-loader-static.svg"]')).not.toBeNull();

    fireEvent.canPlay(video);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(intro(container)).toBeNull();
  });
});
```

---

## Increment 4 — Branded end-card

**Goal.** Inside the final `NEXT_UP_WINDOW_SECONDS` window with a `nextUp`, the small bottom-right
card is replaced by a full-screen `BrandEndcard` with a countdown and a Cancel control; it does not
auto-advance under reduced motion; it emits `brand_endcard_shown` on appearance and
`brand_endcard_auto_advance` when the countdown reaches zero (`D5`, `D6`, `D9`).

### 4.1 The component

File: `src/modules/experience/ui/consumer/brand-endcard.tsx` (new)

```tsx
"use client";

import Image from "next/image";
import Link from "next/link";

export type BrandEndcardLabels = {
  /** Heading: the localized `nextUp` string. */
  title: string;
  /** The countdown template, e.g. `Next in {n}s` — `{n}` is replaced with the remaining seconds. */
  nextIn: string;
  /** The reduced-motion affordance: an explicit advance action. */
  playNext: string;
  /** Dismisses the takeover. */
  cancel: string;
};

type BrandEndcardProps = {
  nextUp: { id: string; title: string; posterSrc: string };
  /** Seconds until the current episode ends; `0` means it has ended. */
  secondsLeft: number;
  /** When set, no countdown is shown and no auto-advance happens (`D6`). */
  reducedMotion: boolean;
  labels: BrandEndcardLabels;
  onCancel: () => void;
};

/**
 * The branded next-episode takeover (`D5`, §4.5): a full-screen overlay replacing the small
 * bottom-right card while `showNextUp` is true. Its Cancel and Play-next controls are real and
 * focusable (`D8`); it traps no focus and can always be dismissed.
 */
export function BrandEndcard({
  nextUp,
  secondsLeft,
  reducedMotion,
  labels,
  onCancel,
}: BrandEndcardProps) {
  return (
    <div className="okkhor-brand-endcard" role="dialog" aria-label={labels.title}>
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
      <img
        src="/brand/okkhor-lockup-stacked.svg"
        alt=""
        width={140}
        height={44}
        className="okkhor-brand-endcard-lockup"
      />
      <p className="okkhor-brand-endcard-eyebrow">{labels.title}</p>
      <Image
        src={nextUp.posterSrc}
        alt=""
        width={240}
        height={135}
        className="okkhor-brand-endcard-art"
      />
      <p className="okkhor-brand-endcard-title">{nextUp.title}</p>

      {reducedMotion ? (
        <Link href={`/archive/${nextUp.id}`} className="okkhor-brand-endcard-cta">
          {labels.playNext}
        </Link>
      ) : (
        <p className="okkhor-brand-endcard-count" aria-hidden="true">
          {labels.nextIn.replace("{n}", String(secondsLeft))}
        </p>
      )}

      <button
        type="button"
        onClick={onCancel}
        className="okkhor-brand-endcard-cancel"
      >
        {labels.cancel}
      </button>
    </div>
  );
}
```

### 4.2 Mount it and emit the telemetry

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Add the import:

```tsx
import { BrandEndcard } from "./brand-endcard";
```

Add the label keys to `WatchPlayerLabels` and `DEFAULT_LABELS`:

```tsx
  // in WatchPlayerLabels, after `introAlt?: string;`
  cancelAutoAdvance?: string;
  playNext?: string;
  nextIn?: string;
```

```tsx
  // in DEFAULT_LABELS, after `introAlt: "Okkhor",`
  cancelAutoAdvance: "Cancel",
  playNext: "Play next",
  nextIn: "Next in {n}s",
```

Add the cancel state and a once-per-playthrough telemetry ref beside the other refs/state:

```tsx
  const [nextUpCancelled, setNextUpCancelled] = useState(false);
  const endcardShownRef = useRef(false);
  const nextCountdown = nextUp ? Math.max(0, Math.ceil(duration - currentTime)) : 0;
```

Emit `brand_endcard_shown` when the takeover first becomes visible:

```tsx
  useEffect(() => {
    if (compact || !showNextUp || !nextUp || nextUpCancelled || endcardShownRef.current) {
      return;
    }

    endcardShownRef.current = true;
    emitPlaybackEvent({
      name: "brand_endcard_shown",
      sessionId,
      episodeId,
      properties: { hasNextUp: true },
    });
  }, [compact, showNextUp, nextUp, nextUpCancelled, episodeId, sessionId]);
```

Replace the `onEnded` navigation block (lines 892–901) so the takeover owns the advance and respects
Cancel and reduced motion:

```tsx
        onEnded={() => {
          hideBuffer();
          persist(duration, duration);
          writeServerProgress(duration, true);
          setShowNextUp(false);

          // Only the countdown auto-advances; a cancelled takeover and reduced motion wait for the
          // explicit "Play next" affordance on the end-card.
          if (nextUp && !nextUpCancelled && !reducedMotion) {
            emitPlaybackEvent({
              name: "brand_endcard_auto_advance",
              sessionId,
              episodeId,
              properties: { nextId: nextUp.id },
            });
            router.push(`/archive/${nextUp.id}`);
          }
        }}
```

Replace the small next-up card (lines 991–1007) with the takeover:

```tsx
      {!compact && showNextUp && nextUp && !nextUpCancelled && (
        <BrandEndcard
          nextUp={nextUp}
          secondsLeft={nextCountdown}
          reducedMotion={reducedMotion}
          labels={{
            title: labels.nextUp,
            nextIn: labels.nextIn,
            playNext: labels.playNext,
            cancel: labels.cancelAutoAdvance,
          }}
          onCancel={() => setNextUpCancelled(true)}
        />
      )}
```

### 4.3 Styles

File: `app/(okhor)/theme.css` (append)

```css
/* D5 — the full-screen branded end-card. Replaces the small bottom-right card for the final
   `NEXT_UP_WINDOW_SECONDS`; its controls are real, focusable, and above the chrome (z 30). */
.okkhor-brand-endcard {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  text-align: center;
  background: rgb(0 0 0 / 0.88);
  animation: okkhor-fade-in var(--okkhor-motion-duration-base) var(--okkhor-motion-ease-out) both;
}
.okkhor-brand-endcard-lockup {
  width: clamp(112px, 30%, 156px);
  height: auto;
}
.okkhor-brand-endcard-eyebrow {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(255 255 255 / 0.7);
}
.okkhor-brand-endcard-art {
  width: 240px;
  max-width: 60%;
  height: auto;
  border-radius: 12px;
  object-fit: cover;
}
.okkhor-brand-endcard-title {
  margin: 0;
  max-width: 32rem;
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
}
.okkhor-brand-endcard-count {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: rgb(255 255 255 / 0.85);
}
.okkhor-brand-endcard-cta,
.okkhor-brand-endcard-cancel {
  border-radius: 12px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.okkhor-brand-endcard-cta {
  background: var(--okkhor-primary);
  color: var(--okkhor-on-primary);
}
.okkhor-brand-endcard-cancel {
  background: transparent;
  border: 1px solid rgb(255 255 255 / 0.3);
  color: #ffffff;
}
```

Extend the existing `prefers-reduced-motion` block (line 282) with the end-card entrance:

```css
  .okkhor-brand-endcard {
    animation: none;
  }
```

### 4.4 Telemetry taxonomy

File: `src/modules/experience/ui/consumer/playback-events.ts`

```ts
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
] as const;
```

File: `src/modules/analytics/domain/analytics-types.ts`

```ts
export const ANALYTICS_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
  "resume_success",
  "returning_watcher",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
] as const;
```

### 4.5 Verify

```bash
npx vitest run tests/integration/watch-player.test.tsx tests/unit/analytics-service.test.ts
npm run typecheck
```

Update the taxonomy assertion in `tests/unit/analytics-service.test.ts` to the final count:

```ts
  it("covers the full thirteen-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(13);
  });
```

Add a new suite to `tests/integration/watch-player.test.tsx`:

```tsx
/*
 * D5/D6 — the branded end-card. Within the final 20s with a nextUp it replaces the small card; its
 * Cancel dismisses the takeover (and suppresses auto-advance); reduced motion shows no countdown.
 */
describe("watch player brand endcard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const nextUp = { id: "ep-2", title: "The next episode", posterSrc: "/images/archive-hero.webp" };

  function setDuration(video: HTMLVideoElement, seconds: number): void {
    Object.defineProperty(video, "duration", { value: seconds, configurable: true });
  }

  it("replaces the small card with the takeover inside the next-up window, and Cancel dismisses it", () => {
    const { container } = renderPlayer({ nextUp });
    const video = container.querySelector("video") as HTMLVideoElement;

    setDuration(video, 600);
    video.currentTime = 590; // 10s left — inside the 20s window
    fireEvent.timeUpdate(video);

    expect(container.querySelector(".okkhor-brand-endcard")).not.toBeNull();
    // Missing labels fall back to the English defaults (D7).
    expect(container.querySelector(".okkhor-brand-endcard-count")).toHaveTextContent("Next in 10s");

    fireEvent.click(
      container.querySelector(".okkhor-brand-endcard-cancel") as HTMLButtonElement,
    );
    expect(container.querySelector(".okkhor-brand-endcard")).toBeNull();
  });

  it("shows an explicit Play next and no countdown under reduced motion", () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const { container } = renderPlayer({ nextUp });
    const video = container.querySelector("video") as HTMLVideoElement;

    setDuration(video, 600);
    video.currentTime = 590;
    fireEvent.timeUpdate(video);

    expect(container.querySelector(".okkhor-brand-endcard-count")).toBeNull();
    expect(container.querySelector(".okkhor-brand-endcard-cta")).toHaveTextContent("Play next");
  });
});
```

---

## Acceptance-criteria → proof (spec §7)

| Spec criterion | Increment | Proof |
|---|---|---|
| Intro renders on mount; still present before `canplay` after the beat; fades once `canplay` **and** the beat elapsed | 3 | `watch player brand intro` › "holds the sting past the beat until canplay, then dismisses" |
| Reduced motion: sting shows the static asset and skips the beat; end-card shows no countdown and does not auto-advance | 3, 4 | "skips the beat and shows the static lockup under reduced motion"; "shows an explicit Play next and no countdown under reduced motion" |
| Watermark renders for normal playback; absent in the `compact` hero variant | 2 | `watch player brand watermark` › "renders for the normal player and is suppressed under compact" |
| Within the final 20 s with a `nextUp`, the takeover replaces the small card; Cancel dismisses it; countdown-zero emits `brand_endcard_auto_advance` and advances | 4 | `watch player brand endcard` › "replaces the small card … Cancel dismisses it" (advance path is the `onEnded` branch guarded by the same condition) |
| Missing label keys fall back to English defaults | 3, 4 | "…toHaveTextContent(\"Next in 10s\")" with no labels passed |
| Existing suites stay green | 1–4 | `npx vitest run tests/integration/watch-player.test.tsx` (buffering timings, account sync) |

## Open questions

1. **`INTRO_MIN_BEAT_MS`.** 1200 ms is the spec's starting value (spec §9); it is tunable once
   `brand_intro_shown` telemetry is real. The plan keeps it as a single exported constant.
2. **End-card countdown length.** It rides the existing 20 s `NEXT_UP_WINDOW_SECONDS` window; whether
   the takeover deserves its own shorter window is deferred (spec §9).
3. **Watermark in fullscreen-with-captions-only.** The plan hides it only under `compact`; hiding it
   in a captions-only fullscreen mode is deferred (spec §9).
4. **Taxonomy ordering across plans.** The expected lengths in increments 3 and 4 assume
   `media-delivery-hardening` (with `playback_recovery`) lands first; see **Cross-plan dependency**.

## Out of scope

Unchanged from spec §8: **no** pre-roll video sting; **no** new brand assets; **no** change to
transport, source resolution, resume, or captions; **no** player-skin overhaul; **no** audio branding
or sound.

---

### Increment 4 — replacement of the small card (reference)

The block removed in §4.2 — for reviewers diffing the change:

```tsx
      {!compact && showNextUp && nextUp && (
        <div className="absolute bottom-20 right-3 w-64 overflow-hidden rounded-2xl border border-white/20 bg-black/80 p-3 sm:bottom-24 sm:right-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/70">
            {labels.nextUp}
          </p>
          <Link href={`/archive/${nextUp.id}`} className="flex items-center gap-3">
            <Image
              src={nextUp.posterSrc}
              alt=""
              width={80}
              height={48}
              className="h-12 w-20 rounded-lg object-cover"
            />
            <span className="line-clamp-2 text-xs font-bold text-white">{nextUp.title}</span>
          </Link>
        </div>
      )}
```
