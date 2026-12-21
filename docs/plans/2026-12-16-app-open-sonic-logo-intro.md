# Plan: App-Open Sonic-Logo Intro

**Source:** docs/superpowers/specs/2026-12-05-auth-reset-ux-design.md §7 (the post-sign-in brand
sting, D8–D13), extended here with a second trigger.
**Created:** 2026-12-16
**Status:** draft

## Summary

The sonic-logo intro the brand asked for **already ships**. `BrandSignInSting`
(`src/modules/experience/ui/consumer/brand-sign-in-sting.tsx`) is a full-viewport overlay —
mark → wordmark → tagline over the 1.60 s sonic-logo master, styled by `.okkhor-brand-sting*` in
`app/theme.css` — mounted **once** in `app/(site)/[locale]/layout.tsx`. Today its only trigger is a
completed sign-in: `identity` calls `markSignInSting()`, which fires the `okkhor:signin-sting`
`CustomEvent` (soft navigation) and leaves the `okkhor_signin_sting` `sessionStorage` flag (hard
navigation).

This plan adds the missing moment: **the app open** — the first page load of a browser session. The
logo intro then plays before the catalogue is used, for every visitor, and the post-sign-in sting is
unchanged.

**One design decision — a second trigger on the existing owner, not a second overlay.** The overlay
already owns the markup, the single `<audio>` element, the hold/fade timing, reduced-motion, the mute
mirror, the screen-reader-suppression CSS, and the real Skip/Esc controls. Rather than stand up a
sibling island (which would duplicate the markup, add a second `<audio>` element, and let two
overlays stack), the app-open moment is added as a **second condition inside the one overlay's mount
effect**. The two moments are mutually exclusive in practice — `/auth` is not under this layout, so a
sign-in always happens on a different layout instance — and `begin()` is already idempotent
(`showing` only from `idle`/`gone`), so a load that is *both* the first of the session *and* a
post-sign-in landing still plays exactly one sting.

**One deliberate decision — the component keeps its name.** `BrandSignInSting` and its file path are
left as-is. It is the shell's brand-sting overlay; "SignIn" is now its primary but not its only
moment. Renaming would churn `app/(site)/[locale]/layout.tsx`, the test file, and several docs for no
behavioural gain. The file's doc comment is updated to name both moments. (The app-open session key is
**private to the file** — unlike the sign-in key it is not a cross-module wire format, because no
other module writes it.)

**Ordering.** A single task. It touches one source file and one test file.

## Files (whole-plan)

- Create: none
- Modify:
  - `src/modules/experience/ui/consumer/brand-sign-in-sting.tsx`
- Test:
  - `tests/unit/brand-sign-in-sting.test.tsx`

---

## Task 1: First-visit-per-session app-open trigger on the brand-sting overlay

Owner: frontend-implementer
Estimated: ~5 min
Depends on: none

### Files

- Create: none
- Modify: `src/modules/experience/ui/consumer/brand-sign-in-sting.tsx`
- Test: `tests/unit/brand-sign-in-sting.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/brand-sign-in-sting.test.tsx`

Two changes: **isolate the existing sign-in cases from the new moment** (seed the app-open flag so
they exercise the sign-in path only), then append a new describe block for the app-open path.

In the existing `describe("BrandSignInSting")` block, add one line to its `beforeEach` — the planted
app-open flag means "this is not the session's first load", so every existing case below keeps
testing exactly what it tested before:

```ts
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    // Pretend the session has already opened once, so these cases exercise the sign-in path alone.
    window.sessionStorage.setItem("okkhor_app_open_sting", "1");
    window.localStorage.clear();
    stubMatchMedia(false);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });
```

Then append this describe block to the end of the file:

```ts
describe("BrandSignInSting app-open moment", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    window.localStorage.clear();
    stubMatchMedia(false);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("appears on the first mount of a session and claims the app-open flag", () => {
    renderSting();

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(window.sessionStorage.getItem("okkhor_app_open_sting")).toBe("1");
  });

  it("does not appear again once the app-open flag is set", () => {
    window.sessionStorage.setItem("okkhor_app_open_sting", "1");

    renderSting();

    expect(screen.queryByText("Research, in motion.")).not.toBeInTheDocument();
  });

  it("plays the sonic logo on app open when motion is allowed and sound is on", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(play).toHaveBeenCalledTimes(1);
  });

  it("stays visual-only under reduced motion on app open", () => {
    stubMatchMedia(true);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });

  it("plays exactly one sting when the session's first load is also a post-sign-in landing", () => {
    window.sessionStorage.setItem(SIGNIN_STING_FLAG, "1");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(screen.getAllByText("Research, in motion.")).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem("okkhor_app_open_sting")).toBe("1");
  });
});
```

Why: this pins the app-open contract — the sting shows on the session's first mount and records the
flag, never replays once the flag is set, honours reduced motion (visual-only) and the mute mirror
(inherited from the shared audio effect), and — the collision guard — a load that carries both the
sign-in flag and a fresh app-open flag still renders **one** overlay and plays **one** sting.

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/brand-sign-in-sting.test.tsx`

Expected output:

```
FAIL  tests/unit/brand-sign-in-sting.test.tsx > BrandSignInSting app-open moment > appears on the first mount of a session and claims the app-open flag
AssertionError: expected null to be '1'
...
FAIL  tests/unit/brand-sign-in-sting.test.tsx > BrandSignInSting app-open moment > plays the sonic logo on app open when motion is allowed and sound is on
AssertionError: expected "spy" to be called 1 times, but got 0 times
```

(The mount effect does not yet read `okkhor_app_open_sting`, so nothing fires on a plain mount: the
flag is never written and the audio never plays. The five new cases fail; the isolated sign-in cases
still pass.)

### Step 3 — Implement

Modify: `src/modules/experience/ui/consumer/brand-sign-in-sting.tsx`.

(a) Replace the header doc comment (lines 5–22) so it names both moments — the rest of its content
(the asset-deviation record) is unchanged:

```tsx
/**
 * The shell's brand sting (`2026-12-05-auth-reset-ux-design.md` §7, D8–D13): a full-viewport overlay
 * that mirrors `video/episode-intro` scene 1 — mark → wordmark → tagline — over the sonic logo. It
 * plays on one of two moments, whichever comes first in a browser session:
 *
 *   1. **Post-sign-in** — a completed authentication. The trigger is a string contract with
 *      `identity` (see `identity/ui/signin-sting.ts`): a `CustomEvent` for soft navigation and a
 *      `sessionStorage` flag for hard navigation. `identity` never imports `experience`, so this
 *      component owns the listener.
 *   2. **App open** — the first page load of the session. This component owns the moment itself: the
 *      mount effect claims a once-per-session flag and plays. There is no external dispatcher, so the
 *      flag is private to this file, not a wire format.
 *
 * One overlay, one `<audio>`, one hold/fade timeline: the app-open moment is a second condition on
 * the same owner, never a second island, so the two can never stack. `begin()` only advances from
 * `idle`/`gone`, so a load that is both moments still plays exactly once.
 *
 * Deviations from the design's asset list, with cause (the design says it "mirrors
 * `video/episode-intro` scene 1", and the master is the authority):
 *   - the stage is the brand **paper** (`#f4f6fb`), not `--okkhor-surface-lowest`: the shipped
 *     wordmark SVGs are dark ink (`#0f172a`) and only read on paper, and the offline ident scene 1
 *     is paper-backed;
 *   - the mark is `okkhor-mark.svg` (blue), not `okkhor-mark-reverse.svg`, for the same reason;
 *   - the wordmark is `okkhor-wordmark.svg` (the standalone wordmark), so the mark beat is not
 *     repeated the way the composite `okkhor-lockup-horizontal.svg` would.
 */
```

(b) Add the app-open key beside the existing constants (after `STING_FLAG_KEY`, line 27):

```ts
/**
 * The app-open moment's once-per-session dedup. Private to this file: unlike the sign-in flag, no
 * other module writes it, so it is not a wire format.
 */
const APP_OPEN_FLAG_KEY = "okkhor_app_open_sting";
```

(c) Replace the mount effect (lines 82–94) with:

```tsx
  useEffect(() => {
    // Moment 1 — post-sign-in (hard navigation): `identity` left the flag on the previous page.
    try {
      if (window.sessionStorage.getItem(STING_FLAG_KEY) === "1") {
        begin();
      }
    } catch {
      // No flag available; the live event still covers in-session navigation.
    }

    // Moment 2 — app open: the first load of this browser session. `begin()` is idempotent, so a
    // first load that is also a post-sign-in landing still plays one sting. If sessionStorage is
    // unreadable, skip the moment rather than replay it on every mount.
    try {
      if (window.sessionStorage.getItem(APP_OPEN_FLAG_KEY) !== "1") {
        window.sessionStorage.setItem(APP_OPEN_FLAG_KEY, "1");
        begin();
      }
    } catch {
      // Private-mode storage: no app-open sting, by design.
    }

    window.addEventListener(STING_EVENT, begin);

    return () => window.removeEventListener(STING_EVENT, begin);
  }, [begin]);
```

No other change: `begin()` already clears the sign-in flag and only advances from `idle`/`gone`; the
audio effect, the reduced-motion hold, the mute mirror, the Esc/Skip controls, and the markup are
untouched. **No new asset, no new i18n key** (the overlay still renders the `brand.tagline` /
`brand.stingSkip` copy the layout already resolves), and `app/(site)/[locale]/layout.tsx` is not
edited — the component is already mounted there.

**Autoplay caveat (documented, not fought).** On a cold first load the browser has seen no user
gesture, so `audio.play()` is usually rejected; the effect already swallows that rejection and the
**visual** intro plays regardless. Sound is a bonus when the policy allows it. The post-sign-in sting
is unaffected — sign-in involves gestures, so its audio normally plays.

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/brand-sign-in-sting.test.tsx` (same as Step 2)

Expected output:

```
 ✓ tests/unit/brand-sign-in-sting.test.tsx (13 tests)
Test Files  1 passed (1)
     Tests  13 passed (13)
```

(The file held 8 tests (1 `markSignInSting` + 7 overlay); this task adds the 5 app-open cases above —
the sign-in cases are unchanged in intent, only isolated by the planted flag — so the post-task count
is 13.)

### Step 5 — Commit

Message:

```
feat(experience): play the brand sting on app open
```

Files staged: `src/modules/experience/ui/consumer/brand-sign-in-sting.tsx`,
`tests/unit/brand-sign-in-sting.test.tsx`

---

## Green gate

After the task, the whole-tree gate must pass — a change that leaves the tree red is not finished:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

No migration is authored. No new runtime dependency, no new asset, no new i18n key, and no new route.
The change is additive: one private constant and one `try` block inside an existing effect.

## Acceptance

- On the first load of a browser session, the brand-sting overlay plays (mark → wordmark → tagline
  over `public/audio/okkhor-sonic-logo.*`), then leaves; it does not replay on later loads of the
  same session, and a new session shows it again.
- The post-sign-in sting is unchanged: `markSignInSting()` still shows the overlay on both soft and
  hard navigation, and its existing tests pass.
- A session whose first load is also a post-sign-in landing shows one overlay and plays one sting.
- Reduced motion keeps the intro visual-only (`okkhor_brand_sound = "0"` silences it; the
  screen-reader a11y mode keeps the static lockup), exactly as before — all inherited from the shared
  overlay, not re-implemented.
- The four gate commands pass.

## Non-goals (so scope does not drift)

- No new asset, component, route, or island — the existing overlay gains a trigger.
- No change to the post-sign-in trigger or its `okkhor:signin-sting` / `okkhor_signin_sting` wire
  format.
- No auth gating of the app-open moment: it fires for every visitor of the `(site)/[locale]` surface.
  It does **not** fire on `/auth` (a different layout group, where the overlay is not mounted).
- No attempt to defeat the browser autoplay policy; a cold load may be silent, and the visuals are
  the guarantee.
- No render-blocking orchestration — the sting is an overlay that appears after hydration, as it
  already does post-sign-in. Changing *when* the shell paints is out of scope.
- No living-doc or brand-guide edit: the assets, usage ("app sound"), loudness, and reduced-motion
  rules are already documented and unchanged.
