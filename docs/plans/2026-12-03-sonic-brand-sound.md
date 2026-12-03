# Plan: Sonic Brand Sound — In-App Use of the Okkhor Soundmark

Source: `docs/superpowers/specs/2026-12-03-sonic-brand-sound-design.md` (approved)
Created: 2026-12-03
Status: draft for review
Branch: `fix/cdn-r2-delivery`

## Summary

Six independently-shippable increments that turn the sonic logo from a delivery-only asset into a
real, first-class in-app brand moment on two surfaces — the player's play start and a successful
sign-in — while keeping the founding rule intact: **sound is never load-bearing**. A sting never
blocks playback, never delays a frame, and a failure to play is silently swallowed (spec §4, `S9`).

1. **Shared client primitive + analytics lift + telemetry taxonomy** — one `src/shared/audio`
   primitive both the player and the sign-in panels import; the `emitPlaybackEvent` seam lifted to
   `src/shared/analytics`; the two new event names added to **both** registries (`S1`, `S8`).
2. **Player play-start sting** — fired from the real Play gesture, timed to the `BrandIntro` beat,
   with the settled `muted`/`reducedMotion` values (`S2`, `S4`, `S10`).
3. **Sign-in sting** — fired on the success branch of credential login, registration, and phone
   auth; nothing on failure (`S2`).
4. **Server preference** — `MemberPreferences`/`UpdatePreferencesInput` gain `brandSound: boolean`
   (default on), with the postgres column, mapper, SQL, and a migration (`S7`).
5. **Settings control + copy** — a `role="switch"` toggle in the Account **Appearance** section,
   wired through `handleSave`/`handleDiscard`, with bilingual copy (`S7`).
6. **Read path** — a signed-in member's stored `brandSound` is seeded into `localStorage` on shell
   mount, so the pre-auth (login) and post-auth (player) reads agree (`§4.6`).

Nothing crosses the player island boundary (`ADR-002`): the player change is a call out of its own
`onPlay` handler. The preference dual-scopes exactly like the theme (spec §4.6).

## Assessment — what exists today (evidence-backed)

| Area | State | Evidence |
|---|---|---|
| Sonic assets | Ten assets serve `200`; `micro.wav` is 0.80 s, `.wav` only | [spec §2](file:///c:/Users/USER/New%20folder/docs/superpowers/specs/2026-12-03-sonic-brand-sound-design.md) |
| Audio in app code | **Absent** — no `new Audio`/`HTMLAudioElement`/`<audio>` anywhere | A full `src/` + `app/` grep returns nothing (spec §1) |
| Player fire site | `onPlay` guarded by `startedRef` (per-mount once) | [watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L967-L984) |
| Settled motion value | `reducedMotion` state + `reducedMotionRef`, set after mount | [watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L225-L233) |
| Login success seams | Credential login/register + phone OTP success branches | [credential-auth-panel.tsx](file:///c:/Users/USER/New%20folder/src/modules/identity/ui/credential-auth-panel.tsx#L164-L207), [phone-auth-flow.tsx](file:///c:/Users/USER/New%20folder/src/modules/identity/ui/phone-auth-flow.tsx#L147-L164) |
| Telemetry seam | `emitPlaybackEvent`, `episodeId` optional | [playback-events.ts](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/playback-events.ts#L33-L68) |
| Taxonomies | Player union **9** names; server tuple **13** names; must stay compatible | [playback-events.ts](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/playback-events.ts#L8-L18), [analytics-types.ts](file:///c:/Users/USER/New%20folder/src/modules/analytics/domain/analytics-types.ts#L5-L19) |
| Client-preference pattern | `GUEST_THEME_KEY` + `localStorage` + dual-write to `PATCH /api/settings` | [consumer-shell.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/consumer-shell.tsx#L148-L161) |
| Settings schema chain | types → zod → defaults → postgres column list | [settings-types.ts](file:///c:/Users/USER/New%20folder/src/modules/settings/domain/settings-types.ts#L11-L47), [postgres-settings-repository.ts](file:///c:/Users/USER/New%20folder/src/modules/settings/infrastructure/postgres-settings-repository.ts#L59-L109) |
| Migration template | `addColumns`/`dropColumns` on `member_preferences` | [20261203130000_add_member_auto_reconcile.cjs](file:///c:/Users/USER/New%20folder/migrations/20261203130000_add_member_auto_reconcile.cjs) |

**The fact that shapes the design:** every seam this spec needs already exists — the `onPlay`
gesture, the settled `reducedMotionRef`, `emitPlaybackEvent`, the `GUEST_THEME_KEY` storage pattern,
and the settings schema chain. Every increment is a layer over one of them, not a rewrite.

## Files (whole-plan)

- **Create**
  - `src/shared/analytics/playback-events.ts` *(inc 1: the lifted emitter)*
  - `src/shared/audio/sonic-brand-sound.ts` *(inc 1: the primitive)*
  - `migrations/20261203140000_add_member_brand_sound.cjs` *(inc 4)*
  - `tests/unit/sonic-brand-sound.test.ts` *(inc 1)*
  - `tests/unit/settings-brand-sound-migration.test.ts` *(inc 4)*
- **Modify**
  - `src/modules/experience/ui/consumer/playback-events.ts` *(inc 1: now a re-export)*
  - `src/modules/analytics/domain/analytics-types.ts` *(inc 1: taxonomy)*
  - `tests/unit/analytics-service.test.ts` *(inc 1: taxonomy length + contract)*
  - `src/modules/experience/ui/consumer/watch-player.tsx` *(inc 2)*
  - `tests/integration/watch-player.test.tsx` *(inc 2)*
  - `src/modules/identity/ui/credential-auth-panel.tsx` *(inc 3)*
  - `src/modules/identity/ui/phone-auth-flow.tsx` *(inc 3)*
  - `tests/integration/auth-page.test.tsx` *(inc 3)*
  - `src/modules/settings/domain/settings-types.ts` *(inc 4)*
  - `src/modules/settings/domain/settings-schemas.ts` *(inc 4)*
  - `src/modules/settings/domain/settings-config.ts` *(inc 4)*
  - `src/modules/settings/infrastructure/postgres-settings-repository.ts` *(inc 4)*
  - `tests/unit/settings.test.ts` *(inc 4)*
  - `tests/integration/settings-routes.test.ts` *(inc 4)*
  - `src/modules/settings/ui/settings-workbench.tsx` *(inc 5)*
  - `app/settings/page.tsx` *(inc 5)*
  - `src/modules/experience/i18n/messages/en/settings.ts` *(inc 5)*
  - `src/modules/experience/i18n/messages/bn/settings.ts` *(inc 5)*
  - `tests/integration/settings-pages.test.tsx` *(inc 5)*
  - `src/modules/experience/ui/consumer/consumer-shell.tsx` *(inc 6)*
  - `app/(okhor)/consumer-shell-server.tsx` *(inc 6)*
  - `tests/integration/consumer-navigation.test.tsx` *(inc 6)*

## Decomposition

Each row is one increment (one mergeable PR). Files recur across increments only where the spec's
own delivery order demands it (noted with **↻**); the later increment edits the file the earlier one
produced. Increments 2 and 3 both depend on inc 1 and are independent of each other; 5 depends on 4;
6 depends on 5.

| # | Increment | Files | Ships in |
|---|---|---|---|
| 1 | Shared primitive + analytics lift + taxonomy | `src/shared/analytics/playback-events.ts`, `src/shared/audio/sonic-brand-sound.ts`, `src/modules/experience/ui/consumer/playback-events.ts`, `src/modules/analytics/domain/analytics-types.ts`, `tests/unit/analytics-service.test.ts`, `tests/unit/sonic-brand-sound.test.ts` | inc 1 |
| 2 | Player play-start sting | `watch-player.tsx`, `tests/integration/watch-player.test.tsx` | inc 2 |
| 3 | Sign-in sting | `credential-auth-panel.tsx`, `phone-auth-flow.tsx`, `tests/integration/auth-page.test.tsx` | inc 3 |
| 4 | Server preference + migration | `settings-types.ts`, `settings-schemas.ts`, `settings-config.ts`, `postgres-settings-repository.ts`, `migrations/20261203140000_add_member_brand_sound.cjs`, `tests/unit/settings.test.ts`, `tests/unit/settings-brand-sound-migration.test.ts`, `tests/integration/settings-routes.test.ts` | inc 4 |
| 5 | Settings control + copy | `settings-workbench.tsx`, `app/settings/page.tsx`, `i18n/messages/en/settings.ts`, `i18n/messages/bn/settings.ts`, `tests/integration/settings-pages.test.tsx` | inc 5 |
| 6 | Shell read-path seed | `consumer-shell.tsx`, `app/(okhor)/consumer-shell-server.tsx`, `tests/integration/consumer-navigation.test.tsx` | inc 6 |

## Cross-plan dependency (taxonomy length)

The sibling plans have **already landed**: `playback_recovery`, `brand_intro_shown`,
`brand_endcard_shown`, and `brand_endcard_auto_advance` are all present in both registries today.
So the baseline is `PLAYBACK_EVENT_NAMES` = **9** and `ANALYTICS_EVENT_NAMES` = **13**. This plan adds
`sonic_brand_sound_played` and `sonic_brand_sound_suppressed`, moving the player union **9 → 11** and
the server tuple **13 → 15**.

Every new name must be added to **both** the client union and the server tuple, or
`POST /api/analytics/events` rejects the event with `ANALYTICS_VALIDATION_FAILED`
([analytics-schemas.ts](file:///c:/Users/USER/New%20folder/src/modules/analytics/domain/analytics-schemas.ts) validates against
`ANALYTICS_EVENT_NAMES`). Both edits land in **Increment 1**, and a contract test locks the subset
relationship.

---

## Increment 1 — Shared primitive, analytics lift, telemetry taxonomy

**Goal.** One shared client primitive that both the player and the sign-in panels import (`S1`); the
telemetry emitter lifted to `src/shared` so identity never imports from inside experience (§4.1);
both registries gain the two new names (`S8`).

### 1.1 Lift the emitter to `src/shared/analytics/playback-events.ts`

Create `src/shared/analytics/playback-events.ts` with the current body of the consumer seam, moved
wholesale, plus the two new names appended to `PLAYBACK_EVENT_NAMES`:

```ts
/**
 * The playback measurement client (`§4.8`). Lives in `src/shared/analytics` so both the player
 * (experience) and the sign-in panels (identity) emit through one client without a cross-module
 * import (`spec §4.1`). Events are sent with `navigator.sendBeacon` so they still leave the page
 * during a navigation or a tab close; `fetch(..., { keepalive: true })` is the fallback where the
 * Beacon API is unavailable. Nothing here is authoritative — the server resolves the acting member
 * from the cookie (`POST /api/analytics/events`) — so a dropped event is swallowed and never allowed
 * to interrupt playback.
 */
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "playback_recovery",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
  "sonic_brand_sound_played",
  "sonic_brand_sound_suppressed",
] as const;

export type PlaybackEventName = (typeof PLAYBACK_EVENT_NAMES)[number];

const ENDPOINT = "/api/analytics/events";

/** Groups a viewer's events across one playthrough (one player mount). */
export function createPlaybackSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `sess-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export type PlaybackEventInput = {
  name: PlaybackEventName;
  sessionId: string;
  episodeId?: string;
  properties?: Record<string, unknown>;
};

/** Fire-and-forget: a failed send is swallowed, because telemetry must never disturb playback. */
export function emitPlaybackEvent(input: PlaybackEventInput): void {
  if (typeof window === "undefined") {
    return;
  }

  const payload = JSON.stringify({
    name: input.name,
    sessionId: input.sessionId,
    ...(input.episodeId ? { episodeId: input.episodeId } : {}),
    ...(input.properties ? { properties: input.properties } : {}),
  });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const sent = navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: "application/json" }));

    if (sent) {
      return;
    }
  }

  void fetch(ENDPOINT, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    keepalive: true,
    body: payload,
  }).catch(() => undefined);
}
```

### 1.2 Turn the consumer seam into a re-export

Replace the whole body of `src/modules/experience/ui/consumer/playback-events.ts` so the player's
existing `import { createPlaybackSessionId, emitPlaybackEvent } from "./playback-events"` is
unchanged (§4.1):

```ts
/**
 * The player's telemetry seam. Now lives in `src/shared/analytics` so the identity module can emit
 * through the same client without importing from inside `experience` (`spec §4.1`); re-exported here
 * so the player's existing import path is unchanged.
 */
export * from "@/src/shared/analytics/playback-events";
```

### 1.3 Add the two names to the server taxonomy

In `src/modules/analytics/domain/analytics-types.ts`, append to `ANALYTICS_EVENT_NAMES` (after
`"brand_endcard_auto_advance"`):

```ts
  "sonic_brand_sound_played",
  "sonic_brand_sound_suppressed",
```

### 1.4 Create the shared primitive

Create `src/shared/audio/sonic-brand-sound.ts`:

```ts
import { createPlaybackSessionId, emitPlaybackEvent } from "@/src/shared/analytics/playback-events";

/** The persisted key the global "Brand sound" preference lives under (`§4.6`, `S7`). */
export const BRAND_SOUND_STORAGE_KEY = "okkhor.brand-sound";

/** The in-app sting asset (`S5`) — `micro` (0.80 s), shipped as-is. */
const SONIC_ASSET_SRC = "/audio/okkhor-sonic-logo-micro.wav";

/** The rapid-replay guard (`S10`); a second start within this window is ignored. */
const REPLAY_COOLDOWN_MS = 2000;

/** Where the sting fired (`§4.7`). */
export type SonicSurface = "player" | "login";

/** The caller-supplied, surface-specific facts the primitive needs (`S6`, §4.1). */
export type SonicBrandSoundContext = {
  /** Which surface fired the sting; carried in telemetry (`§4.7`). */
  surface: SonicSurface;
  /** The player's live mute state; suppresses the play-start sting (`S6`). */
  muted?: boolean;
  /** The settled `prefers-reduced-motion` value; suppresses every sting (`S6`). */
  reducedMotion?: boolean;
  /** The episode the player sting belongs to; omitted for the login sting (`§4.7`). */
  episodeId?: string;
};

/** The reasons a sting was suppressed; the value carried in `sonic_brand_sound_suppressed`. */
type SuppressionReason = "muted" | "reduced_motion" | "preference_off";

let audio: HTMLAudioElement | null = null;
let lastPlayedAt = 0;

/**
 * Whether the global "Brand sound" preference is on (`S7`). Absent or unreadable storage reads as
 * on, so the sting is on by default and a restricted browsing context degrades to "sound", not to a
 * crash.
 */
export function canPlaySonicBrandSound(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(BRAND_SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** The first suppression that applies, in `S6` order; `null` when the sting may play. */
function suppressionReason(context: SonicBrandSoundContext): SuppressionReason | null {
  if (context.muted) {
    return "muted";
  }

  if (context.reducedMotion) {
    return "reduced_motion";
  }

  if (!canPlaySonicBrandSound()) {
    return "preference_off";
  }

  return null;
}

function emitTelemetry(
  name: "sonic_brand_sound_played" | "sonic_brand_sound_suppressed",
  context: SonicBrandSoundContext,
  properties: Record<string, unknown>,
): void {
  emitPlaybackEvent({
    name,
    sessionId: createPlaybackSessionId(),
    ...(context.episodeId ? { episodeId: context.episodeId } : {}),
    properties,
  });
}

/**
 * Plays the Okkhor soundmark once, inside a caller's real user-gesture handler (`S1`, `S4`). Every
 * failure mode — an absent `Audio` constructor (SSR/test), a blocked `play()` (autoplay policy), a
 * decode error, a missing asset — is swallowed, because sound is never load-bearing (`S9`). A
 * suppression (`S6`) reports telemetry and returns without touching the element.
 *
 * `prefers-reduced-motion` and player-mute are *surface* concerns the callers pass in, not global
 * state the primitive guesses (§4.1).
 */
export function playSonicBrandSound(
  variant: "micro" | "master" = "micro",
  context: SonicBrandSoundContext,
): void {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return;
  }

  const reason = suppressionReason(context);

  if (reason) {
    emitTelemetry("sonic_brand_sound_suppressed", context, { reason });
    return;
  }

  const now = Date.now();
  if (now - lastPlayedAt < REPLAY_COOLDOWN_MS) {
    return;
  }

  lastPlayedAt = now;

  emitTelemetry("sonic_brand_sound_played", context, {
    variant,
    surface: context.surface,
    muted: Boolean(context.muted),
    reducedMotion: Boolean(context.reducedMotion),
  });

  try {
    if (!audio) {
      // One element, reused across calls (`§4.1`); preloaded so a one-shot is not a first-latency
      // miss (`§4.4`).
      audio = new Audio(SONIC_ASSET_SRC);
      audio.preload = "auto";
    }

    audio.currentTime = 0;
    void audio.play().catch(() => undefined);
  } catch {
    // Autoplay block, decode error, or a missing asset — a silent no-op (`S9`).
  }
}
```

### 1.5 Extend the taxonomy unit test

In `tests/unit/analytics-service.test.ts`, replace the final taxonomy test (the `toHaveLength(13)`
one) with a length assertion and a subset contract:

```ts
  it("covers the full fifteen-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(15);
  });

  it("accepts every event the player client can emit", () => {
    for (const name of PLAYBACK_EVENT_NAMES) {
      expect(ANALYTICS_EVENT_NAMES).toContain(name);
    }
  });
```

Add the import at the top of the same file:

```ts
import { PLAYBACK_EVENT_NAMES } from "@/src/shared/analytics/playback-events";
```

### 1.6 Write the primitive's unit test

Create `tests/unit/sonic-brand-sound.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BRAND_SOUND_STORAGE_KEY,
  canPlaySonicBrandSound,
  playSonicBrandSound,
} from "@/src/shared/audio/sonic-brand-sound";

const emitSpy = vi.hoisted(() =>
  vi.fn<(input: { name: string; properties?: Record<string, unknown> }) => void>(),
);

vi.mock("@/src/shared/analytics/playback-events", () => ({
  createPlaybackSessionId: () => "sess-test",
  emitPlaybackEvent: emitSpy,
}));

const playSpy = vi.fn(() => Promise.resolve());

class FakeAudio {
  static constructed = 0;
  preload = "";
  currentTime = 0;
  constructor(public src: string) {
    FakeAudio.constructed += 1;
  }
  play() {
    return playSpy();
  }
}

function playedNames() {
  return emitSpy.mock.calls.map(([input]) => input.name);
}

describe("sonic brand sound primitive", () => {
  beforeEach(() => {
    window.localStorage.clear();
    emitSpy.mockClear();
    playSpy.mockClear();
    FakeAudio.constructed = 0;
    vi.stubGlobal("Audio", FakeAudio);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("plays the micro sting once on a gesture and reports it", () => {
    playSonicBrandSound("micro", { surface: "player", episodeId: "ep-1" });

    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(playedNames()).toContain("sonic_brand_sound_played");
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "sonic_brand_sound_played",
        episodeId: "ep-1",
        properties: expect.objectContaining({ variant: "micro", surface: "player" }),
      }),
    );
  });

  it("reuses one element and honours the replay cooldown", () => {
    playSonicBrandSound("micro", { surface: "player" });
    playSonicBrandSound("micro", { surface: "player" });

    // The second call is inside the ~2s cooldown, so it neither plays again nor rebuilds.
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(FakeAudio.constructed).toBe(1);

    vi.advanceTimersByTime(3000);
    playSonicBrandSound("micro", { surface: "player" });

    expect(playSpy).toHaveBeenCalledTimes(2);
    expect(FakeAudio.constructed).toBe(1);
  });

  it("is silent and reports the reason when the preference is off", () => {
    window.localStorage.setItem(BRAND_SOUND_STORAGE_KEY, "off");

    playSonicBrandSound("micro", { surface: "player" });

    expect(canPlaySonicBrandSound()).toBe(false);
    expect(playSpy).not.toHaveBeenCalled();
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "sonic_brand_sound_suppressed",
        properties: { reason: "preference_off" },
      }),
    );
  });

  it("suppresses the play-start sting while the player is muted", () => {
    playSonicBrandSound("micro", { surface: "player", muted: true });

    expect(playSpy).not.toHaveBeenCalled();
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "sonic_brand_sound_suppressed",
        properties: { reason: "muted" },
      }),
    );
  });

  it("suppresses under prefers-reduced-motion", () => {
    playSonicBrandSound("micro", { surface: "login", reducedMotion: true });

    expect(playSpy).not.toHaveBeenCalled();
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "sonic_brand_sound_suppressed",
        properties: { reason: "reduced_motion" },
      }),
    );
  });

  it("swallows a rejected play()", () => {
    playSpy.mockImplementationOnce(() => Promise.reject(new Error("NotAllowedError")));

    expect(() => playSonicBrandSound("micro", { surface: "player" })).not.toThrow();
  });

  it("is a no-op where the Audio constructor is absent", () => {
    vi.stubGlobal("Audio", undefined);

    expect(() => playSonicBrandSound("micro", { surface: "login" })).not.toThrow();
    expect(playSpy).not.toHaveBeenCalled();
    expect(emitSpy).not.toHaveBeenCalled();
  });
});
```

### 1.7 Verify

```bash
npx vitest run tests/unit/sonic-brand-sound.test.ts tests/unit/analytics-service.test.ts
npx tsc --noEmit
```

---

## Increment 2 — Player play-start sting

**Goal.** The player's real Play gesture plays the sting, timed to the `BrandIntro` beat, gated by the
settled `muted`/`reducedMotion` values (`S2`, `S4`, `S6`, `S10`). Not on load, not on resume.

### 2.1 Extend the player integration test

In `tests/integration/watch-player.test.tsx`, add a module-level spy and mock so the real primitive
(which would `new Audio`) is never constructed:

```ts
const playStingSpy = vi.fn();

vi.mock("@/src/shared/audio/sonic-brand-sound", () => ({
  playSonicBrandSound: (...args: unknown[]) => playStingSpy(...args),
  canPlaySonicBrandSound: () => true,
  BRAND_SOUND_STORAGE_KEY: "okkhor.brand-sound",
}));
```

Append a suite at the end of the file:

```ts
describe("watch player sonic brand sound", () => {
  beforeEach(() => {
    window.localStorage.clear();
    playStingSpy.mockClear();
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  it("stings once on the first play, not on mount", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    expect(playStingSpy).not.toHaveBeenCalled();

    fireEvent.play(video);

    expect(playStingSpy).toHaveBeenCalledTimes(1);
    expect(playStingSpy).toHaveBeenCalledWith(
      "micro",
      expect.objectContaining({ surface: "player" }),
    );
  });

  it("does not sting again on pause then resume", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.play(video);
    fireEvent.pause(video);
    fireEvent.play(video);

    expect(playStingSpy).toHaveBeenCalledTimes(1);
  });

  it("passes the live mute state so the primitive can suppress", () => {
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.keyDown(container.firstElementChild as Element, { key: "m" });
    fireEvent.play(video);

    expect(playStingSpy).toHaveBeenCalledWith(
      "micro",
      expect.objectContaining({ surface: "player", muted: true }),
    );
  });

  it("renders the hero variant without a sting", () => {
    const { container } = renderPlayer({ compact: true });
    const video = container.querySelector("video") as HTMLVideoElement;

    fireEvent.play(video);

    expect(playStingSpy).not.toHaveBeenCalled();
  });
});
```

### 2.2 Import the primitive

In `src/modules/experience/ui/consumer/watch-player.tsx`, add to the import block (after the
`playback-events` import on line 18):

```ts
import { playSonicBrandSound } from "@/src/shared/audio/sonic-brand-sound";
```

### 2.3 Fire the sting from the Play gesture

Replace the `onPlay` handler (`watch-player.tsx` lines 967–984) with:

```tsx
        onPlay={() => {
          setPlaying(true);

          if (startedRef.current) {
            return;
          }

          startedRef.current = true;
          emitPlaybackEvent({
            name: isSample ? "sample_start" : "playback_start",
            sessionId,
            episodeId,
          });

          // The play-start brand sting (`S2`), fired from the real Play gesture (`S4`) and timed to
          // the `BrandIntro` beat so it lands in the intro slot, not over the episode audio (`§4.2`).
          // The hero `compact` variant autoplays muted with no gesture, so it never stings. The
          // settled `reducedMotionRef`/`muted` are read, never the first-render values (`§4.5`).
          if (!compact) {
            playSonicBrandSound("micro", {
              surface: "player",
              muted,
              reducedMotion: reducedMotionRef.current,
              episodeId,
            });
          }

          if ((videoRef.current?.currentTime ?? 0) > 0) {
            emitPlaybackEvent({ name: "resume_success", sessionId, episodeId });
          }
        }}
```

### 2.4 Verify

```bash
npx vitest run tests/integration/watch-player.test.tsx
npx tsc --noEmit
```

---

## Increment 3 — Sign-in sting

**Goal.** A successful credential login, registration, or phone OTP verification plays the sting; a
failed attempt plays nothing (`S2`).

### 3.1 Extend the auth-page test

In `tests/integration/auth-page.test.tsx`, add a module-level spy and mock:

```ts
const stingSpy = vi.fn();

vi.mock("@/src/shared/audio/sonic-brand-sound", () => ({
  playSonicBrandSound: (...args: unknown[]) => stingSpy(...args),
  canPlaySonicBrandSound: () => true,
  BRAND_SOUND_STORAGE_KEY: "okkhor.brand-sound",
}));
```

Clear it in `beforeEach` (add `stingSpy.mockReset();`), and append two tests:

```ts
  it("plays the sonic sting on a successful sign-in", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("No active session"));
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    fireEvent.change(screen.getAllByLabelText(/Phone number/i)[0], {
      target: { value: "01712345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send OTP/i }));
    fireEvent.change(screen.getByLabelText(/One-time password/i), {
      target: { value: "246810" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify and Continue/i }));

    expect(stingSpy).toHaveBeenCalledWith("micro", { surface: "login" });
  });

  it("stays silent when the OTP does not match", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("No active session"));
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    fireEvent.change(screen.getAllByLabelText(/Phone number/i)[0], {
      target: { value: "01712345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send OTP/i }));
    fireEvent.change(screen.getByLabelText(/One-time password/i), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify and Continue/i }));

    expect(stingSpy).not.toHaveBeenCalled();
  });
```

### 3.2 Fire on credential login success

In `src/modules/identity/ui/credential-auth-panel.tsx`, add the import next to the existing imports:

```ts
import { playSonicBrandSound } from "@/src/shared/audio/sonic-brand-sound";
```

In `handleLogin` (lines 164–179), insert the sting into the success branch:

```ts
      await postJson("/api/auth/login", { phoneNumber, password }, labels.requestFailed);
      playSonicBrandSound("micro", { surface: "login" });
      setStatusTone("success");
      setStatusMessage(labels.loginSuccess);
      router.replace(nextPath);
      router.refresh();
```

In `handleRegister` (lines 181–207), insert the sting into the success branch:

```ts
      setStatusTone("success");
      playSonicBrandSound("micro", { surface: "login" });
      setStatusMessage(labels.registerSuccess);
      router.replace(nextPath);
      router.refresh();
```

### 3.3 Fire on phone OTP success

In `src/modules/identity/ui/phone-auth-flow.tsx`, add the import next to the existing imports:

```ts
import { playSonicBrandSound } from "@/src/shared/audio/sonic-brand-sound";
```

In `handleVerifyOtp` (lines 147–164), insert the sting into the success branch:

```ts
    setFlowState("success");
    setStatusTone("success");
    setErrorMessage("");
    playSonicBrandSound("micro", { surface: "login" });
    onOtpVerified?.(normalizedPhone);
```

### 3.4 Verify

```bash
npx vitest run tests/integration/auth-page.test.tsx
npx tsc --noEmit
```

---

## Increment 4 — Server preference + migration

**Goal.** The preference is a real member setting: the entity, the input, the zod schema, the
defaults, and the postgres driver gain `brandSound`, and a migration adds the column (`S7`, §4.6).

### 4.1 Extend the settings unit test

In `tests/unit/settings.test.ts`, add an assertion to the defaults test (after line 64) and a new
round-trip test:

```ts
    expect(preferences.autoReconcilePayments).toBe(false);
    expect(preferences.brandSound).toBe(true);
```

```ts
  it("keeps brand sound on by default and round-trips the opt-out", async () => {
    expect((await getPreferences(member)).brandSound).toBe(true);

    const updated = await updatePreferences(member, { brandSound: false });

    expect(updated.brandSound).toBe(false);
    expect((await getPreferences(member)).brandSound).toBe(false);
  });
```

### 4.2 Extend the entity and the input

In `src/modules/settings/domain/settings-types.ts`, add the field to `MemberPreferences` (after
`autoReconcilePayments`, line 25):

```ts
  /**
   * Whether the in-app sonic brand sound plays on a play start or a successful sign-in (`§4.6`).
   * On by default; the browser `localStorage` copy is authoritative at fire time, and this mirrors
   * it for the signed-in member, exactly as `theme` does.
   */
  brandSound: boolean;
```

And to `UpdatePreferencesInput` (after line 46):

```ts
  brandSound?: boolean;
```

### 4.3 Accept it in the zod schema

In `src/modules/settings/domain/settings-schemas.ts`, add to the object (after `autoReconcilePayments`):

```ts
    brandSound: z.boolean().optional(),
```

### 4.4 Add the default

In `src/modules/settings/domain/settings-config.ts`, add the constant after
`DEFAULT_AUTO_RECONCILE_PAYMENTS` (line 17):

```ts
/** The in-app sonic brand sound is on unless the member turns it off (`§4.6`). */
export const DEFAULT_BRAND_SOUND = true;
```

And the field in `createDefaultPreferences` (after `autoReconcilePayments`):

```ts
    brandSound: DEFAULT_BRAND_SOUND,
```

### 4.5 Persist the column

In `src/modules/settings/infrastructure/postgres-settings-repository.ts`:

Add to `PostgresMemberPreferencesRow` (after `auto_reconcile_payments`):

```ts
  brand_sound: boolean;
```

Add to `mapPreferencesRow` (after `autoReconcilePayments`):

```ts
    brandSound: row.brand_sound,
```

Add to the `SELECT` column list (line 64–65):

```sql
          SELECT user_id, theme, font_scale, email_dispatch, system_push,
                 weekly_roundups, screen_reader_optimized, auto_reconcile_payments, brand_sound,
                 updated_at
```

Add to the `INSERT` column list and `VALUES`/`ON CONFLICT`/`RETURNING` (lines 78–105):

```sql
          INSERT INTO member_preferences (
            user_id, theme, font_scale, email_dispatch, system_push,
            weekly_roundups, screen_reader_optimized, auto_reconcile_payments, brand_sound, updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (user_id) DO UPDATE SET
            theme = EXCLUDED.theme,
            font_scale = EXCLUDED.font_scale,
            email_dispatch = EXCLUDED.email_dispatch,
            system_push = EXCLUDED.system_push,
            weekly_roundups = EXCLUDED.weekly_roundups,
            screen_reader_optimized = EXCLUDED.screen_reader_optimized,
            auto_reconcile_payments = EXCLUDED.auto_reconcile_payments,
            brand_sound = EXCLUDED.brand_sound,
            updated_at = EXCLUDED.updated_at
          RETURNING user_id, theme, font_scale, email_dispatch, system_push,
                    weekly_roundups, screen_reader_optimized, auto_reconcile_payments, brand_sound,
                    updated_at
```

And the params array (after `preferences.autoReconcilePayments`):

```ts
          preferences.brandSound,
```

### 4.6 Add the migration

Create `migrations/20261203140000_add_member_brand_sound.cjs`, modelled on
`20261203130000_add_member_auto_reconcile.cjs`:

```js
exports.shorthands = undefined;

/**
 * Adds the member's in-app "Brand sound" preference (`spec §4.6`). Defaults to `true`, matching
 * `DEFAULT_BRAND_SOUND`: the sonic sting is on unless the member turns it off.
 */
exports.up = (pgm) => {
  pgm.addColumns("member_preferences", {
    brand_sound: { type: "boolean", notNull: true, default: true },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("member_preferences", ["brand_sound"]);
};
```

### 4.7 Lock the migration shape

Create `tests/unit/settings-brand-sound-migration.test.ts`:

```ts
import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationPgm = {
  addColumns: (table: string, columns: Record<string, unknown>) => void;
  dropColumns: (table: string, columns: string[]) => void;
};

const migration = requireFromHere(
  "../../migrations/20261203140000_add_member_brand_sound.cjs",
) as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("member brand-sound migration", () => {
  it("adds brand_sound on up and drops it on down", () => {
    const events: string[] = [];
    const pgm: MigrationPgm = {
      addColumns: (table, columns) =>
        events.push(`addColumns:${table}:${Object.keys(columns).join(",")}`),
      dropColumns: (table, columns) => events.push(`dropColumns:${table}:${columns.join(",")}`),
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "addColumns:member_preferences:brand_sound",
      "dropColumns:member_preferences:brand_sound",
    ]);
  });
});
```

### 4.8 Cover the route round-trip

In `tests/integration/settings-routes.test.ts`, add a test inside `describe("settings routes")`:

```ts
  it("persists and reads back the brand-sound preference", async () => {
    const member = await persona("01712345678");

    const off = await patchSettingsRoute(jsonRequest("PATCH", { brandSound: false }, member.token));
    const offBody = (await off.json()) as { preferences: { brandSound: boolean } };

    expect(off.status).toBe(200);
    expect(offBody.preferences.brandSound).toBe(false);

    const read = await getSettingsRoute(jsonRequest("GET", undefined, member.token));
    const readBody = (await read.json()) as { preferences: { brandSound: boolean } };

    expect(readBody.preferences.brandSound).toBe(false);
  });
```

### 4.9 Verify

```bash
npx vitest run tests/unit/settings.test.ts tests/unit/settings-brand-sound-migration.test.ts tests/integration/settings-routes.test.ts
npx tsc --noEmit
```

---

## Increment 5 — Settings control + bilingual copy

**Goal.** A labelled `role="switch"` in the Account **Appearance** section, saved through
`PATCH /api/settings`, with `localStorage` dual-written at the toggle so the value takes effect
immediately and pre-auth (`S7`, §4.6).

### 5.1 Extend the settings-page test

In `tests/integration/settings-pages.test.tsx`, add an assertion to the "renders the sections with
the member's current values" test:

```ts
    expect(screen.getByRole("switch", { name: "Brand sound" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
```

### 5.2 Add the copy keys to both catalogs

In `src/modules/experience/i18n/messages/en/settings.ts`, add after the `settings.workbench.save`
key (line 72):

```ts
  "settings.workbench.brandSoundLabel": "Brand sound",
  "settings.workbench.brandSoundDescription":
    "Play the Okkhor soundmark when you start an episode or sign in.",
```

In `src/modules/experience/i18n/messages/bn/settings.ts`, add after the `settings.workbench.save`
key (line 73):

```ts
  "settings.workbench.brandSoundLabel": "ব্র্যান্ড সাউন্ড",
  "settings.workbench.brandSoundDescription":
    "কোনো এপিসোড শুরু করা বা সাইন ইন করার সময় Okkhor সাউন্ডমার্ক বাজান।",
```

(`settingsMessagesBn` is typed `Record<SettingsKey, string>` over the English keys, so both files
must gain the keys or the type check fails; `tests/unit/i18n.test.ts` then locks the parity.)

### 5.3 Thread the labels through the page

In `app/settings/page.tsx`, add to the `SettingsWorkbench` `labels` object (after `save`, line 88):

```tsx
          brandSoundLabel: t(locale, "settings.workbench.brandSoundLabel"),
          brandSoundDescription: t(locale, "settings.workbench.brandSoundDescription"),
```

### 5.4 Add the label fields to the workbench

In `src/modules/settings/ui/settings-workbench.tsx`, import the storage key (after the
`settings-types` import, line 5):

```ts
import { BRAND_SOUND_STORAGE_KEY } from "@/src/shared/audio/sonic-brand-sound";
```

Add to `SettingsWorkbenchLabels` (after `autoReconcileDescription`, line 42):

```ts
  brandSoundLabel: string;
  brandSoundDescription: string;
```

Add to `DEFAULT_LABELS` (after `autoReconcileDescription`, line 84):

```ts
  brandSoundLabel: "Brand sound",
  brandSoundDescription: "Play the Okkhor soundmark when you start an episode or sign in.",
```

### 5.5 Add the toggle state, dual-write, save, and discard

Add the state beside the other preference state (after line 153):

```ts
  const [brandSound, setBrandSound] = useState(initialPreferences.brandSound);
```

Add the dual-write handler after `handleDiscard` (line 170):

```ts
  function toggleBrandSound(next: boolean) {
    setBrandSound(next);

    // Dual-scope, like the theme (§4.6): `localStorage` is authoritative at fire time (the login
    // sting fires pre-auth), and `handleSave` mirrors the value onto the member record.
    try {
      window.localStorage.setItem(BRAND_SOUND_STORAGE_KEY, next ? "on" : "off");
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }
```

Add the reset to `handleDiscard` (after line 167):

```ts
    setBrandSound(initialPreferences.brandSound);
```

Add the field to the `PATCH /api/settings` body in `handleSave` (after line 194):

```ts
            brandSound,
```

### 5.6 Render the switch

In the Appearance section, add the toggle after the font-scale `</label>` (line 293, before the
closing `</div>` of the appearance card at line 294):

```tsx
            <ToggleRow
              checked={brandSound}
              description={labels.brandSoundDescription}
              label={labels.brandSoundLabel}
              onChange={toggleBrandSound}
            />
```

> **Resolves open question §7.1:** the spec §4.6 prose says "Appearance section … beside the existing
> `emailDispatch` / `systemPush` toggles", but those toggles live in the Notifications section and
> §4.6's own heading names Appearance. Sound is a presentation/brand preference, so it is placed in
> **Appearance**, rendering through the same `ToggleRow`.

### 5.7 Verify

```bash
npx vitest run tests/integration/settings-pages.test.tsx tests/unit/i18n.test.ts
npx tsc --noEmit
```

---

## Increment 6 — Shell read-path seed

**Goal.** A signed-in member's stored `brandSound` is seeded into `localStorage` on shell mount, so
the pre-auth (login) and post-auth (player) reads agree (`§4.6`), mirroring the guest-theme restore.

### 6.1 Extend the consumer-navigation test

In `tests/integration/consumer-navigation.test.tsx`, append a test inside
`describe("consumer navigation")`:

```tsx
  it("seeds a signed-in member's brand-sound preference into storage", () => {
    window.localStorage.clear();

    render(
      <OkkhorConsumerShell
        viewer={{ id: "u-1", name: "Samira Karim", initials: "SK", roles: ["member"] }}
        unreadCount={0}
        theme="dark"
        initialBrandSound={false}
      >
        <p>body</p>
      </OkkhorConsumerShell>,
    );

    expect(window.localStorage.getItem("okkhor.brand-sound")).toBe("off");
  });
```

### 6.2 Seed the value on mount

In `src/modules/experience/ui/consumer/consumer-shell.tsx`, add the import (after line 17):

```ts
import { BRAND_SOUND_STORAGE_KEY } from "@/src/shared/audio/sonic-brand-sound";
```

Add the prop to the component signature and its type (lines 104–116):

```tsx
export function OkkhorConsumerShell({
  viewer,
  unreadCount,
  theme: initialTheme,
  initialBrandSound,
  labels: labelOverrides,
  children,
}: {
  viewer?: ConsumerShellViewer;
  unreadCount: number;
  theme: "dark" | "light";
  /** The signed-in member's stored brand-sound preference; seeded into `localStorage` on mount. */
  initialBrandSound?: boolean;
  labels?: Partial<ConsumerShellLabels>;
  children: ReactNode;
}) {
```

Add the seed effect after the guest-theme restore effect (after line 161):

```tsx
  // `§4.6` — mirror the member's stored brand-sound preference into `localStorage` so the pre-auth
  // (login) and post-auth (player) reads agree. The theme restore above is the guest-path sibling.
  useEffect(() => {
    if (initialBrandSound === undefined) {
      return;
    }

    try {
      window.localStorage.setItem(BRAND_SOUND_STORAGE_KEY, initialBrandSound ? "on" : "off");
    } catch {
      // Ignore storage access errors in restricted browsing contexts.
    }
  }, [initialBrandSound]);
```

### 6.3 Feed the value from the composition root

In `app/(okhor)/consumer-shell-server.tsx`, derive the value and pass it (lines 24–46):

```tsx
  let unreadCount = 0;
  let theme: "dark" | "light" = "dark";
  let brandSound: boolean | undefined;
  let shellViewer: ConsumerShellViewer | undefined;

  if (viewer) {
    const [preferences, unread] = await Promise.all([
      getPreferences(viewer.actor),
      countUnreadNotifications({ id: viewer.user.id }),
    ]);

    unreadCount = unread;
    theme = preferences.theme === "light" ? "light" : "dark";
    brandSound = preferences.brandSound;
    shellViewer = {
      id: viewer.user.id,
      name: viewer.user.displayName,
      initials: initialsOf(viewer.user.displayName),
      roles: viewer.user.roles,
    };
  }

  return (
    <OkkhorConsumerShell
      theme={theme}
      unreadCount={unreadCount}
      initialBrandSound={brandSound}
      viewer={shellViewer}
    >
      {children}
    </OkkhorConsumerShell>
  );
```

### 6.4 Verify

```bash
npx vitest run tests/integration/consumer-navigation.test.tsx
npx tsc --noEmit
```

---

## Acceptance-criteria → proof

| Spec clause | Proof |
|---|---|
| `S1` — one shared client primitive, never a page-load script | `src/shared/audio/sonic-brand-sound.ts` is the only audio entry point; no `<audio>`/autoplay exists (grep) |
| `S2` — fire on play start + successful sign-in only | inc 2 `onPlay` test; inc 3 auth-page tests (success stings, failure silent) |
| `S4` — gesture-gated | both fire sites are event handlers (Play control; submit button) — inc 2/3 tests drive them via `fireEvent` |
| `S5` — ship `micro.wav` | `SONIC_ASSET_SRC` = `/audio/okkhor-sonic-logo-micro.wav`; no new export in the plan |
| `S6` — suppression (muted / reduced-motion / preference off) | `sonic-brand-sound.test.ts` asserts all three reasons; inc 2 passes `muted`/`reducedMotionRef` |
| `S7` — global preference, dual-scoped | inc 4 (server schema + route round-trip) + inc 5 (toggle dual-writes `localStorage`) + inc 6 (seed) |
| `S8` — telemetry in both registries | inc 1: length 15 + player-subset contract test; primitive emits `…_played`/`…_suppressed` |
| `S9` — sound never load-bearing | primitive swallows rejected `play()` and absent `Audio`; asserts no throw |
| `S10` — first play per mount, after `ended`, ~2 s cooldown | inc 2 pause→resume test; unit cooldown test |
| §4.8 unit — plays once; silent when off; swallows rejection; SSR no-op | `tests/unit/sonic-brand-sound.test.ts` (7 tests) |
| §4.8 integration — player | `tests/integration/watch-player.test.tsx` "sonic brand sound" suite (4 tests) |
| §4.8 integration — login | `tests/integration/auth-page.test.tsx` (2 tests) |
| §4.8 contract — tuples compatible | `tests/unit/analytics-service.test.ts` subset test |

## Open questions

1. **§7.1 — settings control placement.** Resolved to the **Appearance** section (§5.6), since §4.6's
   own heading names Appearance and `emailDispatch`/`systemPush` are Notifications toggles. If the
   Stitch layout later places it under Notifications, only §5.6 moves.
2. **§7.2 — warm-on-idle vs first-gesture.** Not taken this pass: the primitive sets `preload="auto"`
   and warms on the first gesture (§4.4). A payload/latency trade-off, not a behaviour change;
   revisit only if measured first-sting latency is a problem.

## Out of scope

- No page-load autoplay; no detached script; no `<audio autoplay>` (spec §5).
- No new composition or export; no `micro.m4a` twin this pass (spec §5).
- No per-episode "media already has the mark" flag — channel `C*` for episodes is future work (§4.3).
- No cross-device guarantee beyond the theme pattern (§5).
- No sound on any surface other than play-start and sign-in — no matches, toasts, or notifications
  (§5).
