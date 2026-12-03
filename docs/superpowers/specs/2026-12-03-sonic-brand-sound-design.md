# Spec: Sonic Brand Sound — In-App Use of the Okkhor Soundmark

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Source of intent:** Brainstorming session — "the professional fix" for the sonic logo shipping as a delivery asset that no app code plays. Scope decisions taken during the dialogue: **in-app sonic sting**; mechanism **A + C combined**; fire moments **every play start and successful login**; suppression **player muted + `prefers-reduced-motion` + a global sound toggle**; asset **ship the existing `micro.wav`**; echo rule **split channels**.
- **Extends:** [2026-12-03-player-brand-experience-design.md](2026-12-03-player-brand-experience-design.md) — whose §8 explicitly deferred *"No audio branding / sound."* This spec is the deliberate follow-up, not a correction.
- **Related docs:** [BRAND_GUIDE.md](../../brand/BRAND_GUIDE.md) §5 (sonic logo), [2026-12-01-brand-asset-ecosystem.md](../../plans/2026-12-01-brand-asset-ecosystem.md) (`M4`), [2026-12-01-watch-video-player-design.md](2026-12-01-watch-video-player-design.md) (the player this attaches to), [2026-12-02-phase-one-launch-design.md](2026-12-02-phase-one-launch-design.md) §4.8 (playback events), §4.10 (localization).
- **Supersedes:** none.

## 1. Purpose

The brand kit ships a finished sonic logo in four lengths — master (1.60 s), micro (0.80 s), ident (4.00 s), trailer (12.00 s) — each with a silent export and the master/ident also as `.m4a` ([BRAND_GUIDE.md](../../brand/BRAND_GUIDE.md) §5). But **no app code references any of it**: a full grep of `src/` and `app/` for `okkhor-sonic-logo | new Audio | HTMLAudioElement | <audio | audio.play` returns nothing. The soundmark exists purely as a delivery asset for external video and idents.

This spec makes the soundmark a **real, first-class in-app brand moment** on two surfaces — the player's play start and a successful sign-in — while keeping the platform's founding rule intact: **sound is never load-bearing.** A sting never blocks playback, never delays a frame, and a failure to play is silently swallowed.

It also resolves a collision the two chosen mechanisms (in-app sting **and** media-baked soundmark) would otherwise create, and adds the user-facing **global sound toggle** that the suppression decision requires.

## 2. Current state (evidence-backed)

- `public/audio/` — the ten assets exist and serve `200` (verified in the prior session): `okkhor-sonic-logo{,‑micro,‑ident,‑trailer}.wav` + their `‑silent` twins, plus `okkhor-sonic-logo.m4a` and `okkhor-sonic-logo-ident.m4a`. **Only `master` and `ident` have `.m4a` twins**; `micro` ships as `.wav` only (211,724 B).
- `src/modules/experience/ui/consumer/watch-player.tsx` — the player island (`ADR-002`, plain-data contract). `BrandIntro` is mounted at ~line 1044 and holds a **deliberate ~1.2 s beat** (`INTRO_MIN_BEAT_MS`) before `canplay` dismisses it. `startedRef` (line 199), `togglePlay` (line 677), `onPlay` (967–974), `onEnded` auto-advance (1019–1027). `prefersReducedMotion()` is already in-island and now settles **after mount** (the hydration fix from this branch), so any new audio effect must read the settled value, not the first render.
- `src/modules/identity/ui/credential-auth-panel.tsx` — login success at lines 169–172 (`setStatusTone("success")` → `router.replace(nextPath)` → `router.refresh()`); register success at 197–200; phone-auth success in `phone-auth-flow.tsx`. These are the only "signed-in" transitions.
- `src/modules/experience/ui/consumer/playback-events.ts` — the client telemetry seam. `emitPlaybackEvent` (line 41) sends via `navigator.sendBeacon` → `fetch(..., { keepalive: true })`, fire-and-forget, and **`episodeId` is optional** (line 36) — so a login event can reuse it with no episode.
- `src/modules/analytics/domain/analytics-types.ts` — `ANALYTICS_EVENT_NAMES` (line 5) is the server's validating tuple; the player's `PLAYBACK_EVENT_NAMES` (line 8) must stay identical or `POST /api/analytics/events` returns `ANALYTICS_VALIDATION_FAILED`.
- `src/modules/experience/ui/consumer/consumer-shell.tsx` — the house **client-preference** pattern: `window.localStorage.getItem/setItem(GUEST_THEME_KEY)` (lines 154 / 245). A sound preference follows the same pattern.
- `src/shared/` — already exists (holds `site-url.ts`), so a cross-module client primitive has a home that neither the experience nor the identity module has to own.

**The three seams this design rides:** the `BrandIntro` beat (a natural, collision-free home for the play-start sting), the `prefersReducedMotion()` helper (already the motion contract), and `emitPlaybackEvent` (the telemetry).

## 3. Decisions

- **S1 — One shared client primitive, never a page-load script.** Audio is played on demand by a single primitive that both the player and the login panels import. There is no `<audio autoplay>` and no script that fires sound during page load.
- **S2 — Fire moments.** (a) **Play start** in the player; (b) **successful sign-in** (credential login, registration, phone). Nothing else.
- **S3 — Split channels, no echo.** The app sting and the media-baked soundmark never sound at the same moment. The app sting is the player's play-start (and login) brand moment; the baked mark is reserved for trailer/ident media that rides under an episode's mix at `0.7` ([EXPORT_PRESETS.md](../../brand/EXPORT_PRESETS.md)).
- **S4 — Gesture-gated.** Every sting fires **inside a real user-gesture handler** (the Play control; the submit button). This is what keeps it legal under the browser autoplay policy, which blocks unmuted audio started before a gesture.
- **S5 — Asset.** The in-app sting is **`okkhor-sonic-logo-micro.wav` (0.80 s)**, shipped as-is and pre-decoded. Short enough not to fight the episode's own opening audio; `micro` has no `.m4a` twin and none is required for a single one-shot.
- **S6 — Suppression.** Any one of three off-switches silences the sting: **(1) the player is muted** (play-start only); **(2) `prefers-reduced-motion: reduce`** (aligns the sound with the existing `D6` motion contract — resolved during the dialogue, superseding the earlier "mute-only" answer); **(3) the global sound toggle is off** (§4.6).
- **S7 — Global sound preference, dual-scoped like the theme.** A single persisted preference ("Brand sound: on/off") written to `localStorage` (browser) **and** mirrored to the member's saved preferences when signed in — the same dual-write the theme toggle already uses. It is read by the primitive before it plays, with a control in Account settings.
- **S8 — Telemetry via the existing seam.** A new event name is added to **both** registries; the login event carries no `episodeId`.
- **S9 — Sound is never load-bearing.** A rejected `play()` (autoplay block, decode error, missing asset) is caught and ignored. Playback and navigation are never gated on, or delayed by, sound.
- **S10 — "Play start" is precise.** The sting fires on the **first play of each player mount**, and again **after `ended`** (the next episode's start). It does **not** fire on pause→resume, and a short cooldown (~2 s) guards rapid replay.

## 4. Design

### 4.1 Component & architecture

A new shared client primitive: **`src/shared/audio/sonic-brand-sound.ts`**.

- Exports `playSonicBrandSound(variant: "micro" | "master")` and a `canPlaySonicBrandSound()` predicate the UI can consult to hide a toggle state.
- Owns **one** lazily-created `HTMLAudioElement`, reused across calls (a second `play()` restarts it via `currentTime = 0`).
- Reads the global preference (§4.6) and returns early when it is off. **Note:** `prefers-reduced-motion` and player-mute are *surface* concerns the callers pass in, not global state the primitive guesses — the primitive takes a `{ muted, reducedMotion }` argument (or the caller simply does not call it).
- Wrapped so it can never throw: the `play()` promise is `.catch(() => undefined)`; a missing `Audio` constructor (SSR/test) is a no-op.

The telemetry emitter (`createPlaybackSessionId` / `emitPlaybackEvent`) is **lifted to `src/shared/analytics`** (re-exported from its current path so the player import is unchanged) so the identity module does not import from inside the experience module.

### 4.2 Trigger & gesture model

- **Play start (player):** fire from the real Play gesture — the `onPlay`/`togglePlay` path in `watch-player.tsx` — and **time it to the `BrandIntro` beat** (the ~1.2 s window before `canplay`). The sting lands in the intro slot rather than over the episode audio. Because the intro's reduced-motion path is now post-mount, the fire site uses the **settled** `reducedMotion`/`muted` values, not the first-render ones.
- **Login (identity):** fire on the success branch of credential login, registration, and phone auth — i.e. immediately before/at `setStatusTone("success")` and the `router.replace`. A failed attempt fires nothing.
- **Not on load, not on resume** (§S10): the guard is a `sonicShownRef` per mount plus the cooldown.

### 4.3 No-echo channel model (S3)

```
moment                     channel   delivered by
─────────────────────────  ────────  ────────────────────────────────────────
player play start          A         app primitive, into the BrandIntro beat
successful sign-in         A         app primitive, on submit success
trailer / ident *media*    C         baked into the video export, under the mix
episode *media* opening    C*        optional later; only if A is dropped there
```

The rule: **a given moment is served by exactly one channel.** Today the player moment is served by A; if/when an episode's media is re-authored with the baked mark, that episode moves to C and the app sting must be suppressed for it (a per-episode flag, out of scope here — recorded as a non-goal).

### 4.4 Asset choice (S5)

Use `/audio/okkhor-sonic-logo-micro.wav`. Ship as-is; preload it (the primitive creates the element with `preload="auto"` and calls `load()` on first user interaction, or simply warms it on the first idle frame after mount). No new composition, no new export. Adding a `micro.m4a` twin to the kit is a *possible* future payload optimisation, not part of this pass.

### 4.5 Suppression contract (S6)

| Condition | Play-start sting | Login sting |
|---|---|---|
| Player muted | suppressed | n/a (no player on sign-in) |
| `prefers-reduced-motion: reduce` | suppressed | suppressed |
| Global toggle off | suppressed | suppressed |
| Otherwise | plays (gesture-gated) | plays (on success only) |

Suppression is evaluated at the fire site with the **settled** values, so it is consistent with the post-mount `reducedMotion` fix.

### 4.6 Global sound preference (S7)

- **Two scopes, one value — the theme pattern.** The preference is written to `window.localStorage` **always** (key e.g. `okkhor.brand-sound`, following `GUEST_THEME_KEY`), because the login sting fires before a session exists and the primitive must read the value pre-auth. When a member is signed in, the same change is additionally mirrored to `PATCH /api/settings` (`{ brandSound }`) — exactly how `toggleTheme` dual-writes ([consumer-shell.tsx](../../../src/modules/experience/ui/consumer/consumer-shell.tsx#L232-L250): `localStorage` for guests, server for members).
- **Server schema.** `MemberPreferences` and `UpdatePreferencesInput` ([settings-types.ts](../../../src/modules/settings/domain/settings-types.ts#L11-L16)) gain `brandSound: boolean`; the Account settings Appearance section renders it as a switch beside the existing `emailDispatch` / `systemPush` toggles ([settings-workbench.tsx](../../../src/modules/settings/ui/settings-workbench.tsx) already has a `ToggleRow` for them).
- **Default:** on.
- **Surface:** a labelled on/off control (`role="switch"`, `aria-checked`) in the Account settings page, alongside the existing Appearance section. Copy is added to the bilingual message catalogs (`src/modules/experience/i18n/messages/{en,bn}/settings.ts`), so it renders in both locales; missing keys fall back to their English default.
- **Read path:** the primitive reads the `localStorage` value synchronously at fire time. A signed-in member's stored `brandSound` is seeded into `localStorage` on shell mount — mirroring the guest-theme restore ([consumer-shell.tsx](../../../src/modules/experience/ui/consumer/consumer-shell.tsx#L148-L161)) — so the pre-auth (login) and post-auth (player) reads agree. No cross-tab sync beyond `localStorage`'s own.

### 4.7 Telemetry (S8)

Add, to **both** `PLAYBACK_EVENT_NAMES` ([playback-events.ts](../../../src/modules/experience/ui/consumer/playback-events.ts)) **and** `ANALYTICS_EVENT_NAMES` ([analytics-types.ts](../../../src/modules/analytics/domain/analytics-types.ts)):

- `sonic_brand_sound_played` — `properties: { variant, surface: "player" | "login", muted?, reducedMotion? }`
- `sonic_brand_sound_suppressed` — `properties: { reason: "muted" | "reduced_motion" | "preference_off" }`

Player events carry `episodeId`; login events omit it (already optional). Mismatched tuples are the exact cause of `ANALYTICS_VALIDATION_FAILED`, so the two are edited together and a contract test locks them.

### 4.8 Testing

- **Unit** (`sonic-brand-sound`) — plays once per gesture; silent when the preference is off; swallows a rejected `play()`; a no-op under SSR/test where `Audio` is absent.
- **Integration — player** (`tests/integration/watch-player.test.tsx`) — sting fires on the Play gesture, **not** on load, **not** on resume; suppressed when muted; suppressed under `prefers-reduced-motion`; not doubled with any baked mark.
- **Integration — login** — sting on credential/register/phone success, nothing on failure.
- **Contract** — `sonic_brand_sound_played` / `…_suppressed` present in both tuples; the two tuples are equal.

## 5. Non-goals

- **No page-load autoplay.** No detached script, no `<audio autoplay>`.
- **No new composition or export.** Existing `micro.wav` only; no `micro.m4a` this pass.
- **No per-episode "media already has the mark" flag.** Channel C for *episodes* (§4.3 `C*`) is future work; today every play start uses channel A.
- **No cross-device guarantee beyond the theme pattern.** The preference mirrors to the member record exactly as the theme does; it is not a first-class synced setting with its own conflict handling.
- **No sound on any surface other than play-start and sign-in** (no matches, no toasts, no notifications).

## 6. Risks

- **Autoplay policy.** Mitigated by firing strictly inside gesture handlers (S4). A blocked play is a silent no-op (S9), so a policy change degrades to "no sound", never to "broken playback".
- **Perceived noise.** A sign-in chime diverges from Netflix (which does not chime on web sign-in). It is the chosen, deliberate behaviour; the global toggle (§4.6) is the user-facing escape hatch.
- **Reduced-motion nuance.** With the sound suppressed under `prefers-reduced-motion` (S6), the intro's static/instant path and its audio stay consistent with `D6`. If later evidence shows users want sound under reduced motion, the rule is a one-line change at the fire site.

## 7. Open questions

1. Exact settings control placement/label within the Account page (Appearance-adjacent) — resolve at implementation against the Stitch settings layout.
2. Whether the primitive should warm the asset on first idle after mount or strictly on first gesture — a payload/latency trade-off, not a behaviour change.
