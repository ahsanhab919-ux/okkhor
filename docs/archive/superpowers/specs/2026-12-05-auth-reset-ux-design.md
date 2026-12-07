# Auth Reset UX + Brand Sign-In Sting — Design

**Date:** 2026-12-05
**Status:** Approved (design) — pending implementation plan
**Branch:** `development`
**Guiding skill:** `brainstorming` (design approved before implementation — no code written yet)
**Scope update (2026-12-05):** this reset UX is now the **Security & Password** section of `docs/superpowers/specs/2026-12-05-account-identity-hub-design.md` (Work Package 1). The reset wizard, `CodeInput`, and the brand sign-in sting described here are implemented within the Account & Identity Hub; this document remains the detailed reference for those parts.
**Evidence trail**
- Reset UI defects: paste of the live Bangla `/auth` reset tab (all three steps rendered at once).
- Netflix guideline reference (one decision per screen; one primary CTA; never dead-end).
- Brand-asset gap: `gh release view brand-v1.0` — *"`audio/` — the synthesised sonic logo (micro / logo / ident / trailer) with silent variants and AAC exports"* — yet **no `src/` or `app/` file references `public/audio/`** (grep-confirmed).

---

## 1. Context

Two problems are addressed together because they meet on one screen — the moment a member finishes
authentication.

**(a) The reset tab is not production-grade.** The reset view in
[credential-auth-panel.tsx](../../../src/modules/identity/ui/credential-auth-panel.tsx) renders *every*
step at once (email + “Send Reset Code” + code field + new-password + confirm) as a single form with a
single shared status line, dev-mode prefill, a manufactured `resetTokenPreview` echoed into the code
field, and a confirm button that is disabled with no explanation. No professional team ships this.

**(b) The brand identity is half-implemented.** Brand kit v1.0 shipped a full sonic-logo family and
four extra SVG masters. The web product uses none of the audio and only four of the eight brand SVGs.
`brand-intro.tsx` renders only an image — the sting is mute. `docs/plans/2026-12-01-brand-asset-ecosystem.md`
§1.1 names the sonic logo's third use as **“app sound”**; §11 open question 5 asks for a
**“once per session, plus a per-session ‘always’ preference”** — neither exists.

The user's instruction: redesign the reset UX professionally (Netflix guidelines), add a
**Netflix-style logo animation immediately after sign-in completes**, and implement the **sonic logo**
(and recheck for the other shipped-but-unreferenced brand assets).

---

## 2. Findings

### 2.1 Reset flow defects (all confirmed in source)

| # | Defect | Location |
|---|---|---|
| R1 | All three steps shown at once — no single decision per screen | [L539–L604](../../../src/modules/identity/ui/credential-auth-panel.tsx#L539-L604) |
| R2 | Dev-mode prefill of every field (email, name, phone, password, new password) | [L117–L123](../../../src/modules/identity/ui/credential-auth-panel.tsx#L117-L123) |
| R3 | `resetTokenPreview` auto-filled into the code input (dev shortcut echoed to the user) | [L244](../../../src/modules/identity/ui/credential-auth-panel.tsx#L244), [L575–L577](../../../src/modules/identity/ui/credential-auth-panel.tsx#L575-L577) |
| R4 | On success, silently flips to `login` and stuffs the new password into the login field | [L269–L270](../../../src/modules/identity/ui/credential-auth-panel.tsx#L269-L270) |
| R5 | One shared status line; no per-field inline errors | [L329–L331](../../../src/modules/identity/ui/credential-auth-panel.tsx#L329-L331) |
| R6 | Confirm button `disabled` with no explanation | [L597](../../../src/modules/identity/ui/credential-auth-panel.tsx#L597) |
| R7 | No show/hide, no strength meter, no resend/cooldown, no “different email”, no back | whole reset form |
| R8 | `rememberSession` state never passed to `login()` — dead control | [L121](../../../src/modules/identity/ui/credential-auth-panel.tsx#L121), [L174](../../../src/modules/identity/ui/credential-auth-panel.tsx#L174) |
| R9 | Dev-only copy `resetIssued` (“Reset code issued for this development environment…”) | [identity.ts en L43–L44 / bn L44–L45](../../../src/modules/experience/i18n/messages/en/identity.ts#L43-L44) |

Three separate 6-digit-code implementations exist (reset, [email-verification-panel.tsx](../../../src/modules/identity/ui/email-verification-panel.tsx),
[step-up-panel.tsx](../../../src/modules/identity/ui/step-up-panel.tsx)) with duplicated cooldown/focus/paste logic.

### 2.2 Brand-asset inventory — shipped vs. referenced

| Asset | Shipped | Referenced by `app/` or `src/`? |
|---|---|---|
| `brand/okkhor-lockup-horizontal.svg` | ✅ | ✅ inlined [consumer-shell.tsx](../../../src/modules/experience/ui/consumer/consumer-shell.tsx), [brand-intro](../../../src/modules/experience/ui/consumer/brand-intro.tsx), [watch-player](../../../src/modules/experience/ui/consumer/watch-player.tsx) |
| `brand/okkhor-lockup-stacked.svg` | ✅ | ✅ [brand-endcard.tsx](../../../src/modules/experience/ui/consumer/brand-endcard.tsx) |
| `brand/okkhor-mark-reverse.svg` | ✅ | ✅ [brand-watermark.tsx](../../../src/modules/experience/ui/consumer/brand-watermark.tsx) |
| `brand/okkhor-loader.svg` / `-static.svg` | ✅ | ✅ watch-player, brand-intro, manifest of buffering ring |
| `brand/app-icon-*.png`, `og-default.png` | ✅ | ✅ [manifest.ts](../../../app/manifest.ts), [layout.tsx](../../../app/layout.tsx) |
| `brand/okkhor-mark.svg` | ✅ | ⚠️ only inlined in `video/*` masters (path data re-inlined in consumer-shell) |
| **`brand/okkhor-wordmark.svg`** | ✅ | ❌ **unreferenced** |
| **`brand/okkhor-wordmark-bilingual.svg`** | ✅ | ❌ **unreferenced** |
| **`brand/okkhor-mark-ink.svg`** | ✅ | ❌ **unreferenced** |
| **`brand/okkhor-mark-mono.svg`** | ✅ | ❌ **unreferenced** |
| **`audio/okkhor-sonic-logo.wav` / `.m4a`** | ✅ | ❌ **unreferenced** |
| **`audio/okkhor-sonic-logo-micro.wav`** | ✅ | ❌ **unreferenced** |
| **`audio/okkhor-sonic-logo-ident.wav` / `.m4a`** | ✅ | ❌ **unreferenced** |
| **`audio/okkhor-sonic-logo-trailer.wav`** | ✅ | ❌ **unreferenced** |
| **`audio/*-silent.wav` (×4)** | ✅ | ❌ **unreferenced** |

**The ten `public/audio/` files are used only by the offline `video/*/index.html` masters — never by the
web product.** There is also **no sound/motion preference** anywhere in `src/modules/settings`
(grep-confirmed), so nothing can gate a sting today.

From [BRAND_GUIDE.md §5](../../brand/BRAND_GUIDE.md) and §1.1: the sonic logo is *three ascending
strikes in G*, normalised to −1.0 dBTP; durations **micro 0.80 s · logo 1.60 s · ident 4.00 s ·
trailer 12.00 s**, each with a **silent** variant and an **AAC** export. Sound is explicitly
**“never load-bearing”** with a muted-playback and a reduced-motion path (§7).

---

## 3. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Reset becomes an in-place 3-screen wizard inside `/auth`** (email → code → new password), reusing the existing shell and the existing `/api/auth/password-reset/*` endpoints. One decision per screen. | Netflix rule: one primary action per screen; no new route, no backend change. |
| D2 | **One `CodeInput` component** replaces the three hand-rolled 6-digit inputs (reset, verify-email, step-up): segmented boxes, paste-aware, `inputMode="numeric"`, `autocomplete="one-time-code"`, focus-on-mount, ARIA `group` + per-box labels. | Removes triplicated cooldown/focus/paste code; one a11y surface. |
| D3 | **Dev prefill removed.** No field is seeded from `NODE_ENV !== "production"`; the `resetTokenPreview` is never placed in an input. | Dev-speak must never reach a user; a preview echo is a UX defect, not a convenience. |
| D4 | **Success is a terminal state, not a silent mode-flip.** Reset success shows a “Password updated” panel with a single “Back to sign in” CTA. The new password is **never** pre-filled into the login form. | Netflix rule: never dead-end; confirm the outcome. |
| D5 | **Per-field inline errors + one `role="alert"` summary.** Field errors render under the field; the summary stays for form-level failures. | Accessible, and stops the “can’t tell which field is wrong” problem. |
| D6 | **The dead `rememberSession` control is removed.** The login route has **no** `remember` parameter today and the refresh cookie is already a fixed 7 d, so the “Remember my session for 30 days” checkbox is false twice over. Removing it is the minimal correct fix; wiring it (extending the refresh-cookie lifetime) is deferred pending OD4. | A visible control that does nothing — and misstates a duration — is a trust defect. |
| D7 | **Registration routes to `/auth/verify`** instead of silently landing on a gated page. | A newly registered member must be told to verify; today they hit a 403 gate. |
| D8 | **A Netflix-style brand sign-in sting** plays once immediately after authentication completes (login-authenticated, step-up-confirmed, or registration), as a full-viewport overlay on the destination page. | Matches the user's ask and the offline `video/` identity grammar (mark → wordmark → settle). |
| D9 | **The sting is silent by default gate: `prefers-reduced-motion` ⇒ visual-only (no audio)**, and it is gated by a new persisted `brandSound` preference (default **on**, see OD1). Audio failure is silent — never blocks, never retries loudly. | Brand guide §7: sound is never load-bearing; reduced-motion ⇒ muted playback. |
| D10 | **New `brandSound` member preference** on `member_preferences` (+ migration), threaded through settings schema/service/repository and a Settings toggle; mirrored to `localStorage['okkhor_brand_sound']` so the sting can decide with no fetch. | The settings module is the established preference home; the mirror avoids a network round-trip at the exact sign-in moment. |
| D11 | **Sting is triggered by a client event + sessionStorage fallback**, not by a server cookie. | Non-sensitive, survives the client-side `router.replace`, works for soft-nav and hard-load. |
| D12 | **Journey-audit items are catalogued here, built later.** This pass ships the auth + brand work only; the wider audit is a prioritised backlog (§7). | Keeps the change reviewable. |

---

## 4. Part A — Reset flow (3-screen wizard)

### 4.1 Flow

```
┌─ Screen 1 · Identify ──────────────┐   ┌─ Screen 2 · Verify ───────────────┐   ┌─ Screen 3 · Renew ─────────────┐
│  Reset your password               │   │  Enter the 6-digit code           │   │  Choose a new password         │
│  We'll email you a 6-digit code.   │   │  Sent to a•••@x.com               │   │  ●●●●●●●●  [Show]  ▓▓▓░ Strong │
│  ┌──────────────────────────────┐  │   │  ┌─┐┌─┐┌─┐┌─┐┌─┐┌─┐               │   │  ┌──────────────────────────┐  │
│  │ email@example.com            │  │ → │  ││ ││ ││ ││ ││ │               │ → │  │ New password             │  │
│  └──────────────────────────────┘  │   │  └─┘└─┘└─┘└─┘└─┘└─┘               │   │  └──────────────────────────┘  │
│  [ Send code ]        (primary)    │   │  [ Verify + continue ] (primary)  │   │  match ✓                      │
│                                    │   │  Resend in 47s · Use other email  │   │  [ Update password ] (primary) │
└────────────────────────────────────┘   └───────────────────────────────────┘   └────────────────────────────────┘
                                                                                  ↓ success
                                                       ┌─ Done ────────────────────────────────┐
                                                       │  Password updated                     │
                                                       │  Sign in with your new password.      │
                                                       │  [ Back to sign in ]   (primary)      │
                                                       └───────────────────────────────────────┘
```

* One primary CTA per screen. Secondary actions are text links.
* `Back` is present on screens 2 and 3 (returns to the previous screen, preserving entered values).
* The tab strip (লগইন / নিবন্ধন / রিসেট) remains; selecting a tab resets the wizard to its first screen.
* Endpoints unchanged: `POST /api/auth/password-reset/request` `{email}` → `{sent|resetTokenPreview?}`;
  `POST /api/auth/password-reset/confirm` `{token, newPassword}`.
* **Account-enumeration safe:** screen 1 always advances to screen 2 with the neutral copy
  `resetSent` (“If the account exists…”) — it never reveals whether the email exists. The dev
  `resetTokenPreview` is ignored in the UI (D3); when present it is logged to the console only in a
  non-production build, never rendered.

### 4.2 Screen states

| Screen | Primary | Disabled-when (with reason text) | Inline validation |
|---|---|---|---|
| 1 Identify | Send code | invalid/empty email | “Enter a valid email address.” |
| 2 Verify | Verify + continue | code length ≠ 6 | “That code is incorrect or has expired.” (server) |
| 3 Renew | Update password | password fails policy **or** confirm ≠ password | strength hint + “Passwords don't match.” |
| Done | Back to sign in | — | — |

Screen 2 carries a live **resend cooldown** (a new `PASSWORD_RESET_RESEND_COOLDOWN_SECONDS = 60` in
[auth-config.ts](../../../src/modules/identity/domain/auth-config.ts), matching the existing
`EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` / `LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS` = 60) and a
**“Use a different email”** link.

### 4.3 New copy (added to `identity` messages, bn + en)

`identity.reset.title`, `.step1Lead`, `.sendCode`, `.sending`, `.step2Title`, `.step2Lead`,
`.fieldCode`, `.resend`, `.resendIn`, `.resent`, `.changeEmail`, `.back`, `.step3Title`, `.step3Lead`,
`.fieldNewPassword`, `.fieldConfirmPassword`, `.show`, `.hide`, `.strengthWeak`, `.strengthFair`,
`.strengthStrong`, `.mismatch`, `.strengthHint`, `.submit`, `.updating`, `.doneTitle`, `.doneLead`,
`.doneCta`, `.invalidEmail`.

The dev-only `identity.credential.resetIssued` string is **deleted** (D3).

---

## 5. Part B — `CodeInput`

A single client component in `src/modules/identity/ui/code-input.tsx`:

```
<CodeInput value={code} onChange={setCode} length={6} disabled={loading}
           ariaLabel={labels.fieldCode} onComplete?={…} />   // onComplete NOT auto-submitting
```

* Six `inputMode="numeric"` boxes; typing advances, Backspace retreats, paste distributes, arrow keys
  move; `autoComplete="one-time-code"` on box 1.
* **Never auto-submits on the sixth digit** (preserves the existing explicit-submit contract in
  verify/step-up).
* Adopted by reset (screen 2), [email-verification-panel.tsx](../../../src/modules/identity/ui/email-verification-panel.tsx),
  and [step-up-panel.tsx](../../../src/modules/identity/ui/step-up-panel.tsx).

---

## 6. Part C — Auth journey fixes

* **Login `remember`** (D6): **remove** the `rememberSession` checkbox and its state. It is not sent to
  `login()` today (the login route accepts only `{email, password}`), and the label “for 30 days” does
  not match the fixed 7 d refresh cookie. Wiring a real remember-me (an explicit `remember` flag that
  lengthens the refresh cookie) is deferred to OD4.
* **Register → verify** (D7): on registration success, `router.replace('/auth/verify?next=' + nextPath)`
  rather than `nextPath`.
* **Reset success → login** (D4): the Done panel's CTA returns to the login tab with a neutral status;
  no password pre-fill.

---

## 7. Part D — Brand sign-in sting (logo animation + sonic logo)

### 7.1 Sequence (mirrors `video/episode-intro` scene 1 — entrances land on the sonic strikes)

| t (ms) | Visual | Audio (three ascending strikes in G) |
|---|---|---|
| 0 | Overlay on `--okkhor-surface-lowest` (terminal black) | `<audio>` starts (if allowed) |
| 450 | Mark (`okkhor-mark-reverse.svg`) scales + fades in | **strike 1** |
| 850 | Wordmark (`okkhor-lockup-horizontal.svg`) reveals | **strike 2** |
| 1250 | Tagline “Research, in motion.” settles | **strike 3** |
| 1600 → 1920 | Overlay fades out (`INTRO_FADE_MS`) | (tail) |

Total ≈ 1.6 s, matching the **sonic-logo master** (`okkhor-sonic-logo.wav`, 1.60 s). The `-ident`
(4.00 s) and `-trailer` (12.00 s) remain available if a longer register is ever wanted.

> The strike timing (450 ms for strike 1) is taken from the existing offline comment in
> `video/episode-intro/index.html`; the guide documents only the three-note motif, so the visual
> keyframes are aligned to the shipped audio, not re-authored.

### 7.2 Trigger

* `markSignInSting()` is called on every **successful authentication**:
  * credential panel `handleLogin` (the `authenticated` branch, not `step_up_required`),
  * credential panel `handleRegister` (success),
  * [step-up-panel.tsx](../../../src/modules/identity/ui/step-up-panel.tsx) after `confirmLoginStepUp` succeeds.
* It (a) dispatches `window.dispatchEvent(new CustomEvent("okkhor:signin-sting"))` and (b) sets
  `sessionStorage["okkhor_signin_sting"] = "1"`.
* `BrandSignInSting` (new client component) is mounted once in
  [app/(okhor)/layout.tsx](../../../app/(okhor)/layout.tsx). It plays when it receives the event **or**
  finds the flag on mount (hard-navigation fallback), then clears the flag. Because `/home`, `/archive`,
  `/admin-console`, and `scholar-os` are all inside `(okhor)`, the sting covers the normal post-sign-in
  destination. (Legacy Stitch routes outside `(okhor)` — e.g. `/profile` — do not show it; logged as
  journey item J4.)

### 7.3 Gating & safety (contract)

```
reduced-motion ..................  static lockup only, NO audio, short auto-dismiss
brandSound === false ............  animated visuals, NO audio
audio.play() rejected ...........  visuals continue; failure swallowed (never load-bearing)
click / Esc / "Skip" ............  dismiss immediately
always ..........................  aria-hidden decorative layer; pointer-events only on the mute/Skip control
                                  never blocks navigation; plays at most once per authentication
```

The mute/Skip control is a real, labelled `<button>` (`turnstile`-style a11y): it is **not** inside the
`aria-hidden` layer.

### 7.4 The `brandSound` preference (D10)

* Migration `migrations/20261205140000_add_member_brand_sound.cjs`: `member_preferences.brand_sound
  boolean not null default true`.
* Threaded through [settings-types.ts](../../../src/modules/settings/domain/settings-types.ts)
  (`MemberPreferences`, `UpdatePreferencesInput`), [settings-schemas.ts](../../../src/modules/settings/domain/settings-schemas.ts)
  (`brandSound: z.boolean().optional()`), the postgres repository row mapper, and a new `ToggleRow` in
  [settings-workbench.tsx](../../../src/modules/settings/ui/settings-workbench.tsx)
  (“Play brand sound on sign-in”).
* On save, the workbench mirrors the value to `localStorage['okkhor_brand_sound']`; the sting reads
  the mirror (absent ⇒ `true`). The DB row is the source of truth; the mirror is a decorative-cue cache
  (same pattern as the existing `okkhor_guest_theme` key).

### 7.5 Assets consumed by this work

* `public/audio/okkhor-sonic-logo.wav` **and** `.m4a` (AAC first for web; WAV fallback) via two
  `<source>` elements.
* `public/brand/okkhor-mark-reverse.svg`, `public/brand/okkhor-lockup-horizontal.svg`,
  `public/brand/okkhor-loader-static.svg` (reduced-motion).

---

## 8. Part E — Journey audit (catalogued, built later)

Prioritised backlog from the whole-app surface audit. Not built in this pass (D12).

| # | Priority | Finding | Proposed direction |
|---|---|---|---|
| J1 | P1 | **Two parallel design systems** — legacy “Stitch” (`app/globals.css`, dark-only) on ~30 routes and `okhor-new` (`app/(okhor)/theme.css`) on the rest. | Migrate legacy routes into `(okhor)` group-by-group; freeze new Stitch work. |
| J2 | P1 | **Nav-label collision** — `/archive` is **“Watch”** in the new shell but **“Research”** in legacy `PublicTopNav`. | One canonical label per destination. |
| J3 | P2 | **Inconsistent error / not-found surfaces** across the two systems. | A single `ErrorBoundary` + `not-found` visual language. |
| J4 | P2 | **Post-sign-in sting only covers `(okhor)` routes** (§7.2). | Either migrate the remaining auth-adjacent destinations or mount the sting at the root layout. |
| J5 | P2 | Unreferenced brand SVGs (`wordmark`, `wordmark-bilingual`, `mark-ink`, `mark-mono`) — the guide assigns them surfaces that the app does not yet render (e.g. bilingual wordmark). | Wire each to its documented surface or record why it is export-only. |
| J6 | P2 | Splash/onboarding (`F5`) exists as a plate, not a live screen. | Render the brand splash on first paint (PWA) from the stacked lockup. |

---

## 9. Non-goals

* No backend auth change (endpoints, cookies, rate limits stay as-is). `brandSound` is the only new
  persistence, and it is a settings preference.
* No change to the two motion-layout masters in `video/`.
* No migration of legacy Stitch routes (J1) in this pass.
* No sonic logo on the landing page, in the player, or at end-card time — this pass wires the
  **post-sign-in** moment only (the other surfaces are J4/J5/J6).

---

## 10. Test plan

| Area | Test |
|---|---|
| Reset wizard | New `tests/integration/auth-reset-panel.test.tsx`: screen advance gate (screen 1 → 2 on submit), neutral copy when no preview, `resetTokenPreview` never rendered into an input, confirm disabled until policy+match, success renders the Done panel and does **not** set the login password field. |
| `CodeInput` | Unit: digit entry/paste/backspace/arrows; never auto-submits; `maxLength`; rejects non-digits. |
| Login remember | The `rememberSession` checkbox is gone; no request carries a `remember` field. |
| Register→verify | Registration success redirects to `/auth/verify?...` (extend `auth-registration.test.ts` or a panel test). |
| Brand sting | Unit: `markSignInSting()` dispatches the event + sets the flag; `BrandSignInSting` renders under reduced-motion **without** audio, with `brandSound=false` **without** audio, and swallows a rejected `play()`. |
| Preference | `brandSound` round-trips through schema/service/repository (extend settings tests) and the migration applies cleanly. |
| Gates | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` green. |

---

## 11. Rollout & risks

* **Autoplay policy:** audible playback is permitted only because the sting follows the member's own
  sign-in gesture in the same tab (sticky activation). A failure is swallowed; visuals always play
  (D9). No retries, no fallback prompt.
* **Preference default (OD1):** defaulting `brandSound` to **on** matches Netflix parity and the
  member's explicit gesture; flipping to **off** is a one-line change to the migration default and the
  workbench initial state.
* **Route-group coverage (J4):** the sting is intentionally scoped to `(okhor)`; recorded as backlog.
* **Migration ordering:** the new migration timestamp must sort after
  `20261205120000_normalize_identity_timestamp_columns.cjs`.

---

## 12. Open decisions (for review)

| # | Question | Recommended |
|---|---|---|
| OD1 | Default of `brandSound` — **on** (Netflix parity; follows the member's own gesture) or **off** (silence unless opted in)? | **on**, with a prominent mute control and a Settings toggle. |
| OD2 | Sting duration/asset — **1.6 s logo** (snappy) vs **4.0 s ident** (fuller brand moment)? | **1.6 s logo** master. |
| OD3 | Should registration also trigger the sting (a new member's first branded moment), or only sign-in? | **Yes** — registration counts as a completed authentication. |
| OD4 | Remember-me: remove the dead control (minimal), or build a real one (an explicit `remember` flag that lengthens the refresh cookie beyond 7 d)? | **Remove** now; build later if wanted. |

---

<!-- END OF DOCUMENT -->
