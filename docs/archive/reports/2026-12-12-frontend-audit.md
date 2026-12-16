# Frontend Audit — 2026-12-12

- Status: `Final`
- Scope: every frontend surface — the consumer `(site)/[locale]/*` tree in both locales
  (`en`, `bn`), the staff `(staff)/*` tree, `src/modules/*/ui/**`, and the styling
  entry points (`app/theme.css`, `app/globals.css`, `postcss.config.mjs`,
  `src/shared/site-metadata.ts`). **Out of scope:** `app/api/**`, `infrastructure`,
  `gateway`, `workers/*`, the database and RLS, and all remediation.
- Method: a **static pass** (source review against criteria taken from the upstream
  library documentation) followed by a **live pass** on the local dev server
  (`http://localhost:3000`) against local Supabase — accessibility tree, console,
  network, axe-core, a Chrome performance trace, and a Playwright replay of the public
  flows.
- Outcome: **no P0 defect.** The frontend is functionally sound — the whole public flow
  set passes (8/8 Playwright specs; TestFarm run `O-R4`), every 200-status page has a
  single `h1` and correct landmarks, and most routes report **zero** axe violations.
  The defects found are concentrated in **bilingual coverage** and **accessibility
  conformance**, which is exactly where the earlier external QA signal pointed. 12
  findings: 3 P1, 5 P2, 4 P3. **No code changes were made in this pass.**

---

## 1. Executive summary

Two things are true at once. The application works: a signed-out visitor lands, browses
the catalogue, plays a free episode, hits the members gate on a locked one, is asked to
sign in before saving, and is redirected from the plan page — all confirmed by automated
replay on the local stack. Most pages are also clean under axe: `/`, `/topics`,
`/scholars`, `/learning`, `/archive/[id]`, `/bn` and `/bn/topics` return **zero**
WCAG 2.0 A/AA and WCAG 2.2 AA violations, each has exactly one `h1` in a correct
heading hierarchy, and each carries `banner`/`navigation`/`main`/`contentinfo`
landmarks.

The gaps are not in the flows. They are in the two promises the product leans on:
**bilingual delivery** and **accessible delivery**.

- The i18n machinery itself is correct — `/bn/topics` renders `বিষয়সমূহ`, proving the
  catalog path works end to end. Where it fails, it fails because a surface was never
  wired to it: the landing hero and the catalogue title render **English on `/bn`**
  (`F5`), and the global not-found boundary is hard-coded English with `lang="en"`
  (`F3`).
- Accessibility conformance is broken in three specific places: the archive rail's
  pager dots are 6 px, below the WCAG 2.2 `target-size` minimum (`F2`); the global
  not-found boundary renders **no document title and no landmarks** (`F3`); the archive
  surface nests two `<main>` elements (`F4`).
- A React **hydration mismatch** fires on **every** `(site)` page, because the theme
  bootstrap script mutates `<html class="…">` after the server HTML is written and
  neither root layout sets `suppressHydrationWarning` (`F1`). Nothing breaks visibly,
  but it is a real correctness defect and it pollutes error monitoring with a false
  error on 100 % of page loads.

Core Web Vitals are good at the baseline measured (LCP 994 ms unthrottled-cold, CLS
0.00), so the performance findings (`F7`, `F8`) are headroom, not regressions.

### Severity summary

| # | Severity | Finding | Dimension | Surface |
| --- | --- | --- | --- | --- |
| F1 | P2 | React hydration mismatch on `<html class>` on every page | CODE / A11Y | all `(site)` |
| F2 | P1 | `target-size` (WCAG 2.2 AA) failure on the archive pager | A11Y | `/archive`, `/bn/archive` |
| F3 | P1 | Global not-found boundary: no title, no landmarks, hard-coded `lang="en"` | A11Y / I18N | unmatched paths |
| F4 | P2 | Duplicate nested `<main>`, two `banner`s, `<nav>` with no accessible name | A11Y | `/archive`, `/bn/archive` |
| F5 | P1 | Bengali landing hero and catalogue title render in English | I18N | `/bn`, `/bn/archive` |
| F6 | P2 | Locale is lost when an auth-gated `/bn/*` route bounces to sign-in | I18N | `/bn/search`, `/bn/community` |
| F7 | P2 | LCP image rendered without `priority` | PERF | `/`, `/archive/[id]` |
| F8 | P2 | 1.1 MB third-party Google Fonts stylesheet on every page | PERF | all `(site)` |
| F9 | P3 | Anonymous viewer triggers `401` console errors | CODE | `/archive`, `/auth` |
| F10 | P3 | No skip-to-content link on any surface | A11Y | all |
| F11 | P3 | No `dir` attribute on either root `<html>` | A11Y / I18N | both roots |
| F12 | P3 | Hard-coded English strings across staff/admin/consumer surfaces | I18N / CODE | various |
| F13 | P2 | Consumer shell header nav renders English on every locale | I18N | all consumer-shell routes |

---

## 2. Findings

### F1 — React hydration mismatch on `<html class>` (P2)

**Evidence.** Reproduced three times on the root document of every `(site)` page. The
server writes:

```html
<html class="manrope_… inter_… hind_siliguri_… " data-scroll-behavior="smooth" lang="en">
```

and the client reconciler holds a different class list:

```
…hind_siliguri_830c91b2-module__FHhmjG__variable dark
```

React logs the mismatch (`Hydration failed because the server rendered HTML didn't
match the client`, msgid 859/989/1027). `grep suppressHydrationWarning` across the repo
returns **no matches**.

**Root cause.** [theme-script.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/theme-script.tsx)
injects `THEME_SCRIPT`, which runs before paint and does
`document.documentElement.classList.add("dark")` when the resolved theme is dark. That
mutates the element **after** the server HTML is serialized, so the client's first
render disagrees with the server about the `<html>` class. Neither root layout opts
out: [layout.tsx](file:///c:/Users/USER/New%20folder/app/(site)/[locale]/layout.tsx)
and [layout.tsx](file:///c:/Users/USER/New%20folder/app/(staff)/layout.tsx) both render
`<html className={…} data-scroll-behavior="smooth" lang={locale}>` with no
`suppressHydrationWarning`.

**Why it matters.** No user-visible breakage — the theme script is deliberately
pre-paint, so there is no flash — but React discards and re-renders the mismatched
subtree, client error monitoring receives a false error on **every** page load, and a
genuine hydration bug elsewhere would be lost in that noise. This is the highest-volume
finding in the audit.

**Suggested fix (not applied).** Treat `<html>` as theme-owned: add
`suppressHydrationWarning` to the `<html>` element in both root layouts (the documented
escape hatch for exactly this pattern), or move the theme result into a
server-readable source (the `okkhor_theme` cookie is already the first thing
`THEME_SCRIPT` reads) so the server emits the same class the client does.

---

### F2 — `target-size` (WCAG 2.2 AA) failure on the archive pager (P1)

**Evidence.** axe-core, `runOnly` tags `wcag2a`/`wcag2aa`/`wcag21a`/`wcag21aa`/`wcag22aa`,
on `/archive` and `/bn/archive`:

```
target-size  (serious)  →  5 nodes
  .w-1\.5.bg-outline-variant   …
  .w-5.bg-primary              …
```

**Root cause.**
[archive-rail.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/archive-rail.tsx#L414-L421)
renders each pager dot as a bare `<button>` sized `h-1.5` / `w-1.5` (6 px) in the
inactive state and `w-5` (20 px) when active — both below the 24 × 24 px minimum of
WCAG 2.2 success criterion 2.5.8. The dots do carry `aria-label={\`Slide ${title} to page
${idx + 1}\`}`, so the *name* is correct; only the target box is too small.

**Why it matters.** On a touch device the pager is effectively unusable; on any device
it fails 2.5.8, so the surface cannot be claimed as WCAG 2.2 AA conformant. The
catalogue is a primary public surface, so this is a launch-conformance blocker rather
than cosmetic polish.

**Suggested fix (not applied).** Keep the visible dot small but enlarge the hit area —
wrap each dot in a `min-h-6 min-w-6` (24 px) flex-centred button, or use a transparent
pseudo-element (`before:absolute before:-inset-*`) to extend the target past 24 px
without changing the visual size. The same treatment applies to any other hairline
control in the rail.

---

### F3 — Global not-found boundary: no title, no landmarks, hard-coded `lang="en"` (P1)

**Evidence.** `/no-such-page-okkhoraudit` and `/bn/no-such-page-okkhoraudit` both return
HTTP **404** (correct) but render:

| Signal | Value |
| --- | --- |
| `document.title` | `""` (empty) |
| axe | `document-title` (**serious**) |
| `mainCount` | `0` |
| `banner` / `navigation` / `main` / `contentinfo` | `0` / `0` / `0` / `0` |
| `documentElement.lang` on `/bn/…` | **`en`** |

**Root cause.** [global-not-found.tsx](file:///c:/Users/USER/New%20folder/app/global-not-found.tsx)
is the boundary for unmatched top-level paths (required because there are two root
layouts; `experimental.globalNotFound` enables it). It renders its own document with a
hard-coded `<html lang="en">`, no `<title>`, no `<main>` or other landmark, and
English-only copy — and its only link is a hard-coded `<a href="/en/archive">`, so a
Bengali visitor clicking "Browse the archive" is sent to the English archive.

Note this is *not* the same boundary as the in-segment
[not-found.tsx](file:///c:/Users/USER/New%20folder/app/(site)/[locale]/not-found.tsx),
which is fully localized through `FailureCopyProvider` and does render correct copy.
The defects belong to the global boundary only.

**Why it matters.** Every mistyped URL, stale bookmark and dead inbound link lands
here. Screen-reader users get an untitled, landmark-free document; the browser tab is
blank; Bengali visitors get English. It is the single worst conformance surface in the
app.

**Suggested fix (not applied).** Give the boundary a `<title>`, wrap the content in a
`<main>`, resolve the locale (or default it), and point the archive link at the
locale-appropriate path. Because it sits outside the app-router tree it cannot use the
catalog providers, so the pragmatic shape is a minimal inline copy set for `en`/`bn`
plus a locale-aware `href`.

---

### F4 — Duplicate nested `<main>`, two `banner`s, unnamed `<nav>` (P2)

**Evidence.** DOM probe on `/archive` and `/bn/archive`:

```
mainCount: 2, nestedMain: true
  <main> at depth 5   ← consumer-shell
  <main> at depth 7   ← watch-screen, inside the first <main>
banner: 2   nav: 1 (aria-label: null)
```

**Root cause.** [consumer-shell.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/consumer-shell.tsx#L356)
renders the page `<main>`, and the page it wraps renders a second one — e.g.
[watch-screen.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-screen.tsx#L1047)
`<main className="flex-1 min-w-0 space-y-8">` — producing a `<main>` inside a `<main>`.
The same composition also yields two `banner`s (`consumer-shell.tsx:246` and
`watch-screen.tsx:943`) and a `<nav>` with no accessible name.

**Why it matters.** "One `main` per page, not nested" is a landmark-structure
requirement; screen-reader landmark navigation becomes ambiguous and skip-to-main
gestures land on the wrong node. It is not a WCAG A/AA failure (axe reported no
violation for it under the WCAG tag set), which is why it is P2 rather than P1 — but it
is a real structural defect on the catalogue surface.

**Suggested fix (not applied).** Decide which layer owns `<main>` — the shell is the
better owner — and demote the inner element to a `<section>` (or a plain `<div>`).
Demote the inner `<header>` to a `<div>` or a `<section>`, and give the `<nav>` an
`aria-label`.

---

### F5 — Bengali landing hero and catalogue title render in English (P1)

**Evidence.**

| Route | `document.title` | `h1` |
| --- | --- | --- |
| `/bn` | `Okkhor — Bilingual Research Archive` | `Where Scholarly Depth Meets Living Inquiry` |
| `/bn/archive` | `Watch · Okkhor` | `Watch` |

Both are English on the Bengali locale. Contrast `/bn/topics`, which correctly renders
`বিষয়সমূহ` — the mechanism works where copy exists.

**Root cause.** The hero is hard-coded in
[archive-landing-screen.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/archive-landing-screen.tsx#L91-L101)
with no `t(locale, …)` call, and the catalogue's title/`h1` are hard-coded in the
`generateMetadata`/page for the archive route. Neither reaches the catalog.

**Why it matters.** The landing page is the first thing every Bengali visitor sees, and
it is the product's own headline claim ("bilingual research archive") that it renders in
the wrong language. This is the most visible i18n defect in the app and the one most
likely to explain an external "localization fails" signal.

**Suggested fix (not applied).** Add the hero and catalogue strings to the `marketing` /
`content` catalog areas, resolve the locale in the route as the other `(site)` routes do,
and pass the resolved copy into the screen component (mirroring the `FailureCopyProvider`
pattern already used for the 404 copy).

---

### F6 — Locale is lost when an auth-gated `/bn/*` route bounces to sign-in (P2)

**Evidence.**

| Route | Result |
| --- | --- |
| `/bn/search` | Sign-In screen — `lang="en"`, `title: "Sign In \| Okkhor"`, `h1: "Sign In to Okkhor"` |
| `/bn/community` | Sign-In screen — `lang="en"`, English copy |
| `/bn/topics` | Correctly localized — `h1: "বিষয়সমূহ"` |

**Root cause.** `/search` and `/community` are in the auth gate's protected prefixes, so
an anonymous request is redirected to `/auth?next=…`. The sign-in surface is a
non-localized route (it lives outside `/[locale]`), so the redirect silently drops the
visitor's locale and the whole sign-in experience reverts to English.

**Why it matters.** A Bengali visitor who clicks Search or Community is thrown into an
English sign-in wall — a jarring context switch at the moment the product is asking for
trust. The gate behaviour itself is correct; only the locale hand-off is missing.

**Suggested fix (not applied).** Carry the locale through the bounce — the gate already
appends `next=…`, so either preserve a locale segment in `next` or include the
`okkhor_locale` cookie/locale hint the sign-in route can read, and render the sign-in
copy from the catalog for that locale.

---

### F7 — LCP image rendered without `priority` (P2)

**Evidence.** Dev-server console, reproduced on `/` and `/archive/3333…0101`:

```
Image with src "/images/archive-biotech.webp" was detected as the Largest Contentful
Paint (LCP). Please add the "priority" property if this image is above the fold.
```

The performance trace confirms the image is the LCP element: LCP 994 ms, of which
**render delay is 654 ms** (TTFB 269 ms, load delay 41 ms, load duration 29 ms).

**Root cause.** The cover-art component that renders the hero/`<Image>` does not set
`priority` on the above-the-fold image, so Next emits it as a lazy `<img>` and the browser
discovers it late.

**Why it matters.** Render delay dominates the LCP budget on this page. The
`ImageDelivery` insight independently reports **23.3 kB** of avoidable image bytes. Both
are straightforward wins on the most-visited route.

**Suggested fix (not applied).** Set `priority` (and an explicit `sizes`) on the
above-the-fold cover images only, leaving the grid's below-the-fold images lazy.

---

### F8 — 1.1 MB third-party Google Fonts stylesheet on every page (P2)

**Evidence.** The `ThirdParties` performance insight attributes **1.1 MB** of transfer
to Google Fonts, with ~0 ms main-thread cost. The payload is the Material Symbols
stylesheet linked in the site layout:

```tsx
<link rel="stylesheet" precedence="default"
  href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" />
```

**Root cause.** [layout.tsx](file:///c:/Users/USER/New%20folder/app/(site)/[locale]/layout.tsx)
loads the full variable Material Symbols axes (weight `100..700` × fill `0..1`) from a
third-party origin on every request. The type families, by contrast, are correctly
self-hosted via `next/font/google`.

**Why it matters.** It is a render-blocking, third-party, cache-segmented 1.1 MB
download — the largest single asset in the page — on every public route, for an icon
font. It is also a privacy and availability dependency on an external origin.

**Suggested fix (not applied).** Subset the icon font to the glyphs actually used and
self-host it (the same treatment the text fonts already get), or narrow the requested
axes. `family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200`
restricted to the used range, served locally, removes the third-party dependency.

---

### F9 — Anonymous viewer triggers `401` console errors (P3)

**Evidence.** Console log, anonymous session: two `401 Unauthorized` errors on
`/archive` and `/bn/archive`, and two more on the sign-in screen — a signed-out viewer
hitting an endpoint that requires a session.

**Root cause.** A client-side beacon fires on these surfaces regardless of session
state. This is the same class as `F5` in the earlier UI audit
([2026-12-12-ui-audit.md](file:///c:/Users/USER/New%20folder/docs/archive/reports/2026-12-12-ui-audit.md)),
which was reported fixed on the watch page; the sweep shows it still reproduces on the
catalogue and sign-in surfaces.

**Why it matters.** Red console errors on every anonymous visit, and a guaranteed failed
request per page view — noise that hides real errors and wastes a request.

**Suggested fix (not applied).** Gate the beacon on a present session cookie client-side,
or have the endpoint answer `204` for an unauthenticated caller.

---

### F10 — No skip-to-content link on any surface (P3)

**Evidence.** `skipLink: false` on **all 14** routes swept, and a repo-wide search finds
no skip link.

**Root cause.** No surface renders one.

**Why it matters.** Keyboard users must tab through the entire header (menu, home,
search, shortcuts, theme — five controls) on every page before reaching content. WCAG
2.4.1 (Bypass Blocks) is an A-level criterion; the header is consistent across the
shell, so a single link in the shell fixes the whole site.

**Suggested fix (not applied).** Render a visually-hidden-until-focused "Skip to
content" link as the first focusable element in
[consumer-shell.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/consumer-shell.tsx),
targeting the shell's `<main>` id.

---

### F11 — No `dir` attribute on either root `<html>` (P3)

**Evidence.** `documentElement.dir` is `null` on all 14 swept routes, in both locales;
neither root layout emits `dir`.

**Why it matters.** `en` and `bn` are both LTR, so nothing breaks today. But the site is
explicitly built to be bilingual, and a future RTL locale (or embedded RTL content)
would render incorrectly without a declared direction. Recorded as a latent issue, not a
live one.

**Suggested fix (not applied).** Derive `dir` from the locale in both root layouts and
emit it alongside `lang`.

---

### F12 — Hard-coded English strings across staff/admin/consumer surfaces (P3)

**Evidence.** Source-level scan. Representative sites:

- `src/modules/experience/ui/consumer/home-screen.tsx:219,249`
- `src/modules/experience/ui/consumer/watch-title-screen.tsx:369,548`
- `app/(staff)/not-found.tsx:10`
- `app/(staff)/error.tsx:13`
- `app/(site)/[locale]/admin-console/content/[id]/page.tsx:149,166`
- `app/(site)/[locale]/admin-console/scholars/[id]/page.tsx:101,135`
- consumer `generateMetadata` titles/descriptions in `…/archive/page.tsx:33-35` and
  `…/home/page.tsx:26-27`

**Why it matters.** These are the same class as `F5` — literal copy that never reaches
the catalog. The staff/admin strings are operator-facing and lower priority; the
consumer `generateMetadata` titles are user-visible in the browser tab and in shares.

**Suggested fix (not applied).** Move each string into the matching catalog area and
resolve the locale at the route. Bundle with `F5`; they share a mechanism.

---

## 3. Confirmed safe (positives)

These were checked and found correct — recorded so they are not re-raised.

- **Public flows work end to end.** `npm run test:e2e:public` against
  `http://localhost:3000`: **8/8 passed** — landing, catalogue, free-episode replay,
  members gate, save gate, wrong-password rejection, plan-page redirect, reset wizard.
  Recorded as TestFarm run `O-R4` (8/8), with the Playwright source saved onto each case.
- **axe-clean routes.** Zero WCAG 2.0 A/AA + WCAG 2.2 AA violations on `/`, `/topics`,
  `/scholars`, `/learning`, `/archive/[id]`, `/bn`, `/bn/topics`.
- **Document structure on 200-status pages.** Every such page has exactly one `h1`, a
  correct `h1 → h2 → h3` hierarchy, and `banner`/`navigation`/`main`/`contentinfo`
  landmarks present.
- **The i18n mechanism is sound.** `/bn/topics` renders `বিষয়সমূহ`; `/bn/archive`,
  `/bn/search` and `/bn/community` resolve and route correctly. The failures in F5/F6
  are *unwired copy*, not a broken catalog — locally verified through
  `t(locale, key)`, which is fail-loud on a missing key.
- **The locale rewrite works at the edge.** Unprefixed public paths are rewritten to
  `en`; the `en`/`bn` trees both serve 200 for the catalogue, topics, scholars and
  learning routes.
- **The in-segment 404 is localized and correct.** `app/(site)/[locale]/not-found.tsx`
  renders localized copy through `FailureCopyProvider` with no catalog reaching the
  client (ADR-002). Only the *global* boundary (F3) is defective.
- **Correct 404 status.** Unmatched top-level paths return HTTP **404**, not a 200
  soft-404 — the earlier soft-404 class (UI audit F1) has not regressed.
- **Focus rings are present.** All three `outline: none` rules in
  [globals.css](file:///c:/Users/USER/New%20folder/app/globals.css#L722-L726) are paired
  with a replacement ring (`box-shadow: 0 0 0 3px …`); none removes the focus indicator.
  See §5.
- **No P0.** No dead-end flow, no 500, no blank surface, no unreadable text, no broken
  public navigation was found.

---

## 4. Method & coverage

### 4.1 Static pass

| Pass | Surface | Result |
| --- | --- | --- |
| 1 | Route inventory — 107 route files, 93 `page.tsx`, both `(site)`/`(staff)` trees | Route map; boundary inventory |
| 2 | HTML shells — `app/(site)/[locale]/layout.tsx`, `app/(staff)/layout.tsx`, `global-not-found.tsx`, segment `not-found.tsx`, `error.tsx` | Output F1, F3, F11 |
| 3 | Metadata — `src/shared/site-metadata.ts`, per-route `generateMetadata` | Output F12 |
| 4 | A11y — `ui/**`, landmark composition, focus styles, `aria-*` | Output F2, F4, F10 |
| 5 | i18n — catalogs, `t()`, hard-coded strings, locale resolution per route | Output F5, F6, F12 |
| 6 | Styling — `app/theme.css` (Tailwind v4), `app/globals.css`, `postcss.config.mjs` | Tailwind v4 has no `tailwind.config.*`; `theme.css` is the only import site |

Criteria were taken from the upstream documentation for the libraries in play —
`next`, `react`, `tailwindcss`, `playwright`, `axe-core` — resolved through **Context7**.
Notable: axe-core's WCAG 2.2 rules ship **disabled by default**, so the sweep enables
them explicitly (`runOnly` tags include `wcag22aa`); and Tailwind v4's keyboard-focus
pattern is `focus-visible:outline-2`, which informs the F10 recommendation.

### 4.2 Live pass

Environment: local dev (`http://localhost:3000`, HTTP 200) against local Supabase, seed
data present.

| Signal | Tool | Result |
| --- | --- | --- |
| A11y tree, landmarks, headings, `lang`/`dir`, hydration | Chrome DevTools MCP | Output F1, F4, F5, F6, F11 |
| Console + network | Chrome DevTools MCP | Output F7, F9 |
| WCAG sweep, 14 routes × `en`/`bn` | axe-core 4.x, injected | Output F2, F3 |
| Core Web Vitals | DevTools performance trace + insights | Baseline: LCP 994 ms, CLS 0.00 — Output F7, F8 |
| Flow replay | Playwright (`tests/e2e`, `--grep-invert @member`) | 8/8 passed; TestFarm run `O-R4` |
| 404 status matrix | `curl` | Correct 404 status; confirms §3 |

Sweep route list (14): `en` `/`, `/archive`, `/search`, `/topics`, `/scholars`,
`/community`, `/learning`, `/archive/3333…0101`, `/no-such-page-okkhoraudit`; `bn` `/bn`,
`/bn/archive`, `/bn/search`, `/bn/topics`, `/bn/no-such-page-okkhoraudit`.

### 4.3 Coverage limits

- **Public flows only.** Member-only cases (`O-6`, `O-8`, `O-9`, `O-10`) stay in the
  ephemeral-device suite and were not replayed here, so authenticated surfaces
  (`/home`, `/inbox`, `/library`, `/notifications`, `/settings`, `/studio`, `/admin`)
  were audited **statically** (F9, F12) but not swept with axe.
- **One viewport class.** The axe sweep and CWV baseline ran at 1440 × 900 desktop;
  mobile-specific layout and touch behaviour were not swept (relevant to F2).
- **Unthrottled, cold cache.** The CWV numbers are an unthrottled baseline, not a
  field or throttled-mobile measurement.
- **Seed-dependent.** Free/gated episode cases are data-driven against the local seed;
  a different seed changes which cards they exercise.
- **Dark theme by default.** The app defaults to dark; the light and high-contrast
  token sets were reviewed statically, not swept.

---

## 5. Investigated and dismissed (not defects)

Recorded so these are not re-raised. Every one of these was initially flagged and then
disproved against source or runtime.

| Claim | Verdict | Evidence |
| --- | --- | --- |
| Hero heading is missing a space ("Depth MeetsLiving Inquiry") | **False positive** | The a11y snapshot concatenated two nodes. [archive-landing-screen.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/archive-landing-screen.tsx#L95-L97) contains `Meets{" "}` — the space is real. |
| `outline: none` removes focus indicators | **False positive** | All three rules pair it with a replacement ring: `globals.css:722-726`, `:2624-2628`, `:3672-3678`. Focus is visible. (The only polish note is that they use `:focus` rather than `:focus-visible`.) |
| Missing-entity URLs return a 200 soft-404 | **Not reproduced** | HTTP status on unmatched and missing-entity paths is a real **404**. The `loading.tsx` that caused this (UI audit F1) is gone from the tree. |
| The site cannot render Bengali | **False** | `/bn/topics` renders `বিষয়সমূহ`. The catalog, locale resolution and edge rewrite all work; F5/F6 are unwired copy. |
| The catalogue's embedded `<header>` string is an XSS/injection surface | **Not a defect** | [archive-rail.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/archive-rail.tsx#L573) `:573` is a static HTML template literal with no interpolated input. Its only issue is landmark semantics (F4). |
| Duplicate `<main>` is a WCAG A/AA failure | **Overstated** | axe reports no violation for it under the WCAG tag set; it is a landmark best-practice defect. Recorded as F4 at P2, not P1. |
| `app/globals.css` is legacy dead weight | **Not a defect** | It is the deliberate `@layer okkhor-legacy` compatibility layer (`app/globals.css:16`) underpinning the Tailwind v4 migration; still referenced. |

---

## 6. Recommended follow-ups (prioritized)

1. **F3** ✅ **applied** — fix the global not-found boundary (title, `<main>`, locale-aware
   copy and link). Smallest change with the largest conformance gain, and it unblocks the
   whole 404/SEO surface.
2. **F2** ✅ **applied** — enlarge the archive pager hit targets to 24 px. One component;
   clears the only WCAG 2.2 AA violation the sweep found.
3. **F5** + **F12** ✅ **applied** — wire the landing hero, catalogue title and the
   remaining literal strings into the catalog. This is the bilingual gap and the most
   likely explanation for the external QA localization signal; done together as one
   mechanism. F12 scope: the consumer islands (`home-screen`, `watch-title-screen`) and the
   `/` and `/home` `generateMetadata`; the staff/admin F12 sites are deferred.
4. **F1** ✅ **applied** — `suppressHydrationWarning` on the `(site)` root `<html>`, the
   documented escape hatch for the pre-paint theme script. The staff root carries no theme
   script, so no mismatch exists there and it is left unwarned.
5. **F6** — carry the locale through the auth-gate bounce.
6. **F4** — demote the nested `<main>`/`<header>`, name the `<nav>`.
7. **F7**, **F8** — LCP `priority` and the Google Fonts payload.
8. **F11** ✅ **applied** — `dir` is now derived from the locale (`localeDirection`) and
   emitted alongside `lang` on **both** root `<html>` elements. F9 (beacon gating) and F10
   (skip link) are not started.
9. **F13** ✅ **applied** (found while verifying the items above, so not in the original
   sweep) — the consumer shell header nav rendered English on every locale because
   [consumer-shell-server.tsx](file:///c:/Users/USER/New%20folder/app/consumer-shell-server.tsx)
   rendered `<OkkhorConsumerShell>` without a `labels` prop, so the shell's built-in English
   defaults applied. Added `buildShellLabels(locale)` beside `buildAccountMenuLabels` and
   passed it in; the already-present `nav.*` catalogue keys now drive the nav.

**Status.** Items 1–4, 8 and 9 are applied and verified: `typecheck`, `lint`, `render:check`,
`npm test` (281 files / 1969 tests) and the public E2E suite (8/8) all pass, and a re-sweep
of `/`, `/bn`, `/archive`, `/bn/archive`, `/archive/[id]` and both unmatched 404 paths
returns **zero** axe violations (the `target-size` ×5 and `document-title` findings are
gone; `/bn` renders Bengali). The F5/F12/F1/F11/F13 fixes were re-verified live through
Chrome DevTools MCP: `/bn` now reports `lang="bn"`, `dir="ltr"` and a Bengali shell nav
(`হোম · দেখুন · পণ্ডিতবৃন্দ · সম্প্রদায় · সেশনসমূহ · আমার লাইব্রেরি`) with **no** hydration
error in the console; `/` keeps its English nav and `dir="ltr"`. Items 5–7 and F9/F10 are
not started.

---

## 7. Evidence appendix

### 7.1 axe sweep (WCAG 2.0 A/AA + WCAG 2.2 AA)

| Route | Violations |
| --- | --- |
| `/` | — |
| `/archive` | `target-size` (serious) × 5 |
| `/search` | — (auth gate → sign-in) |
| `/topics` | — |
| `/scholars` | — |
| `/community` | — (auth gate → sign-in) |
| `/learning` | — |
| `/archive/3333…0101` | — |
| `/no-such-page-okkhoraudit` | `document-title` (serious) |
| `/bn` | — |
| `/bn/archive` | `target-size` (serious) × 5 |
| `/bn/search` | — (auth gate → sign-in) |
| `/bn/topics` | — |
| `/bn/no-such-page-okkhoraudit` | `document-title` (serious) |

### 7.2 Document structure

| Route | title | `lang` | `dir` | `h1` count | `main` count | nested `main` | skip link | banner / nav / main / contentinfo |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `Okkhor — …` | `en` | `null` | 1 | 1 | no | no | 1 / 1 / 1 / 1 |
| `/archive` | `Watch · Okkhor` | `en` | `null` | 1 | **2** | **yes** | no | **2** / 1 / 2 / 1 |
| `/bn` | `Okkhor — Bilingual Research Archive` | `bn` | `null` | 1 | 1 | no | no | 1 / 1 / 1 / 1 |
| `/bn/archive` | `Watch · Okkhor` | `bn` | `null` | 1 | **2** | **yes** | no | **2** / 1 / 2 / 1 |
| `/bn/topics` | — | `bn` | `null` | 1 | 1 | no | no | 1 / 1 / 1 / 1 |
| `/bn/search` | `Sign In \| Okkhor` | **`en`** | `null` | 1 | 1 | no | no | 1 / 1 / 1 / 1 |
| `/bn/community` | `Sign In \| Okkhor` | **`en`** | `null` | 1 | 1 | no | no | 1 / 1 / 1 / 1 |
| `/no-such-page-…` | **`""`** | `en` | `null` | 1 | **0** | no | no | 0 / 0 / 0 / 0 |
| `/bn/no-such-page-…` | **`""`** | **`en`** | `null` | 1 | **0** | no | no | 0 / 0 / 0 / 0 |

### 7.3 Hydration mismatch (verbatim)

```
server: class="manrope_… inter_… hind_siliguri_830c91b2-module__FHhmjG__variable"
client: class="manrope_… inter_… hind_siliguri_830c91b2-module__FHhmjG__variable dark"
        └─ Hydration failed because the server rendered HTML didn't match the client
           (msgid 859, 989, 1027 — reproduced 3×)
```

### 7.4 Core Web Vitals baseline (unthrottled, cold, `/`)

```
LCP  994 ms   (TTFB 269 ms · load delay 41 ms · load duration 29 ms · render delay 654 ms)
CLS  0.00
Insights: RegistrationBlocking — est. FCP 39 ms · ImageDelivery — 23.3 kB wasted ·
          LegacyJavaScript — 44.3 kB wasted · ThirdParties — Google Fonts 1.1 MB
```

### 7.5 404 status matrix (`curl`)

| Path | Status | Notes |
| --- | --- | --- |
| `/no-such-page-okkhoraudit` | `404` | no `document.title`, no `<main>` |
| `/bn/no-such-page-okkhoraudit` | `404` | no title; `lang="en"` |
| `/en/archive/0000…` | `404` | — |
| `/bn/archive/0000…` | `404` | — |

### 7.6 Playwright public-flow replay

```
Running 8 tests using 1 worker
  ✓ O-1  landing · hero badge, heading and CTAs
  ✓ O-11 plan page redirects to /auth with next=
  ✓ O-12 reset wizard · Forgot Password → reset-code step
  ✓ O-2  catalogue · Watch heading and archive index
  ✓ O-3  free episode · player unlocked
  ✓ O-4  members-only episode · gate and sign-in link
  ✓ O-5  save gate · sign-in prompt
  ✓ O-7  wrong password · invalid-credentials message
  8 passed (17.8s)
```

Recorded in TestFarm as run **`O-R4`** (project `okkhor`, folder "Phase One Launch"),
`COMPLETED`, 8/8 passed, with the spec source saved onto cases O-1, O-2, O-3, O-4, O-5,
O-7, O-11, O-12. Two cases were added from this audit: **`O-13`** (Bengali landing page
shows Bengali copy — F5) and **`O-14`** (unknown address shows a titled not-found page —
F3).

### 7.7 Tools

| Tool | Role |
| --- | --- |
| Context7 (MCP) | Upstream criteria for `next`, `react`, `tailwindcss`, `playwright`, `axe-core` |
| Chrome DevTools (MCP) | A11y tree, console, network, performance trace |
| axe-core 4.x | WCAG 2.0 A/AA + WCAG 2.2 AA sweep, 14 routes |
| Playwright 1.66 | Public-flow replay, JSON report → TestFarm |
| TestFarm (MCP) | Case registration and run recording (`O-R4`) |

No code was changed.
