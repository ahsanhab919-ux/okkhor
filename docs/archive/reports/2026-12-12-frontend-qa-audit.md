# Frontend QA Audit — qa.okkhor.io — 2026-12-12

- **Status:** `Final`
- **Environment:** `https://qa.okkhor.io` (QA), deployed build **`97209791b070bf867c0c2afb79a136e1db6565ff`**
  (`development`, QA server env, Supabase `okkhor-qa`). Deploy run `48931512521` = success;
  `/api/health/ready` = 200.
- **Method:** four independent gates run against the live QA build — functional E2E (Playwright),
  accessibility (axe-core 4.10.2, WCAG 2.2 AA), bilingual parity (en/bn), and performance
  (Core Web Vitals + payload). This is a **fresh audit**; severity numbers are independent of the
  earlier local-env report.
- **Outcome:** **no P0 defect; functionally green.** All 12 replayed flows pass on the new build
  (public 8/8, member 4/4). axe reports **0 errors** across 31 routes. The remaining defects are
  concentrated in **bilingual metadata/`lang` parity**, the **not-found document title**, one
  **WCAG 2.2 target-size** miss, and a **desktop CLS** regression. 7 findings: 2 P1, 4 P2, 1 P3.
  **No code changes were made in this pass.**

---

## 1. Executive summary

The application works end to end on the fresh QA build. A signed-out visitor lands, browses the
catalogue, opens a free episode (player unlocked), hits the members gate on a locked episode, is
asked to sign in before saving, is redirected from the plan page to `/auth?next=…`, and rejects a
wrong password. A signed-in member can sign in, search the corpus, open their Library, and
save/remove an episode. Every one of these was replayed against `9720979` and passed.

axe-core found **zero errors** on 31 audited routes. Two serious-rule instances remain: **7 nav
links** in the consumer shell fail WCAG 2.2 `target-size` on `/en/topics`, and the **not-found
document has no `<title>`** in either locale.

The material regressions vs. the previous deployed build (`4d6d959`) are in **bilingual delivery**
and **performance headroom**:

- `/en/learning` no longer fails `target-size` — **fixed** on this build.
- The not-found boundary still renders **no `<title>`** and `lang="en"` in both locales (`Q2`).
- Auth-gated `/bn/*` routes still bounce to the **locale-less** `/auth`, losing the locale (`Q3`).
- Several `/bn` routes serve **English `<title>`/description** (`Q4`) and locale metadata
  (`canonical`/`og:url`/`hreflang`) is **asymmetric** between en and bn (`Q5`).
- Desktop **CLS 0.16 on `/en`** and **0.14 on `/bn`** exceed the 0.1 "good" Core Web Vitals
  threshold, even though LCP is good everywhere (`Q6`).

> **Deliberately not a finding.** The EN pages contain Bengali copy (e.g. `/en` 2,502 Bengali
> chars, `/en/archive` 7,562). Inspection shows these are the **intended bilingual episode notes and
> a pull-quote** rendered alongside the English titles ("bilingual Bangla notes" is a stated product
> feature) — not an inadvertent UI-chrome locale leak. An early heuristic flagged it; it is
> discarded.

### Severity summary

| # | Severity | Finding | Dimension | Surface |
| --- | --- | --- | --- | --- |
| Q1 | P2 | Consumer-shell nav links are 17px tall — WCAG 2.2 `target-size` (< 24px) | A11Y | `/en/topics` (desktop) |
| Q2 | P1 | Not-found boundary: no document `<title>`; `lang="en"` in both locales | A11Y / I18N | unmatched paths |
| Q3 | P1 | Auth-gated `/bn/*` bounce to locale-less `/auth`; locale lost, `lang="en"` | I18N | `/bn/community`, `/bn/feedback` |
| Q4 | P2 | `/bn/topics`, `/bn/scholars`, `/bn/learning` `<title>`/description not localized | I18N | those routes |
| Q5 | P2 | Locale metadata asymmetry — missing `canonical`/`og:url`/`hreflang` | I18N | `/bn` (landing), `/en/topics` |
| Q6 | P2 | Desktop CLS 0.16 (`/en`) / 0.14 (`/bn`) exceeds 0.1 CWV "good" | PERF | `/en`, `/bn` |
| Q7 | P3 | Bare `/` returns 200 EN content without a locale redirect | I18N | `/` |

### Gate results

| Gate | Tool | Result |
| --- | --- | --- |
| 3a Functional | Playwright (`tests/e2e`) | **12/12 pass** — public 8/8, member 4/4 (ephemeral device minted + revoked) |
| 3b Accessibility | axe-core 4.10.2, WCAG 2.2 AA | 31 routes, **0 errors**, 9 serious instances (2 rules) |
| 3c Bilingual parity | read-only HTTP | 16 heuristic findings → **6 real** after false-positive triage |
| 3d Performance | Playwright trace / PerformanceObserver | LCP good everywhere; **CLS fails on desktop** |

---

## 2. Findings

### Q1 — Consumer-shell nav links fail WCAG 2.2 `target-size` (P2 · A11Y)

**Evidence (axe, reproduced):** on `/en/topics`, 7 `<a>` nodes in the header nav measure
**17px tall** (min 24px) with a **19px** safe clickable diameter:

```
Target has insufficient size (e.g. 39.1px by 17px, should be at least 24px by 24px)
Target has insufficient space to its closest neighbors. Safe clickable space has a diameter of 19px…
```

**Root cause:** [consumer-shell.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/consumer-shell.tsx#L268) — the nav `Link`s use `px-3 py-1.5 … text-xs` inside a
`gap-1` container. `py-1.5` (6px) + `text-xs` (12px) yields a ~17px box. The nav is `hidden lg:flex`,
so the failure only appears at desktop widths (mobile correctly reports 0).

**Remediation:** raise the vertical hit area to ≥24px (e.g. `py-2.5`, or add `min-h-6` /
`inline-flex items-center`), and give ≥24px separation (increase `gap-1` → `gap-2`). This also
addresses the WCAG 2.2 SC 2.5.8 spacing clause.

**Ruled out:** `/en/learning` flagged the same rule on the previous build (`4d6d959`); it is clean on
`9720979`.

---

### Q2 — Not-found boundary has no document title (P1 · A11Y / I18N)

**Evidence:** the served 404 document (both `/en/<unmatched>` and `/bn/<unmatched>`) has
`<meta name="robots" content="noindex"/>` but **no `<title>`**, and `lang="en"`:

```
path=/en/this-route-does-not-exist-404 titleTag=MISSING
<head><meta charSet="utf-8"/>…<meta name="robots" content="noindex"/>…</head>
```

axe `document-title`: *"Document does not have a non-empty `<title>` element"* — 2 nodes
(`/en/…404`, `/bn/…404`).

**Root cause:** [global-not-found.tsx](file:///c:/Users/USER/New%20folder/app/global-not-found.tsx)
exports `metadata = { title: "Page not found · Okkhor" }` and its doc-comment states *"the document
title comes from the exported metadata rather than from markup"* — but the served document emits no
title, so the `metadata` export is not being applied to this boundary. The file renders its own
full `<html>`/`<body>` (inline styles, no Tailwind), which is consistent with Next bypassing the
normal route-metadata pipeline for the global not-found document.

**Remediation:** emit the title from markup — add an explicit `<head><title>Page not found ·
Okkhor</title></head>` inside this component's `<html>`, or promote a locale-aware not-found
boundary under `app/(site)/[locale]/` (`not-found.tsx` is currently a `"use client"` component with
no title export, so it cannot supply one). Also set `lang` appropriately; the boundary sits outside
`[locale]`, so per-locale `lang` needs the locale resolved at the boundary.

---

### Q3 — Auth-gated `/bn/*` routes lose the locale (P1 · I18N)

**Evidence:** `/bn/community` and `/bn/feedback` final-URL to the **locale-less** `/auth`:

```
GET /bn/community → 302 → /auth?next=%2Fbn%2Fcommunity   (html lang="en", title "Sign In | Okkhor")
```

The redirect target drops the `bn` prefix, so the sign-in surface is English-only and `lang="en"`.
`/bn/<unmatched>` 404 is likewise `lang="en"` (same boundary as `Q2`).

**Root cause:** the auth-gate redirect targets a fixed `/auth` (the `(staff)/auth` tree is outside
`[locale]`) without carrying the locale. The earlier `F6` fix preserved the `next` destination but
not the locale.

**Remediation:** preserve the locale on the way to sign-in (either a localized `/bn/auth` surface,
or pass and restore locale via `next`/a cookie so the post-auth and sign-in chrome render in `bn`).

---

### Q4 — `/bn` routes serve English title/description (P2 · I18N)

**Evidence:** for `/bn/topics`, `/bn/scholars`, `/bn/learning` the `<title>` is byte-identical to
the EN variant:

| Route | `<title>` (en = bn) |
| --- | --- |
| `/topics` | `Topics \| Okkhor` |
| `/scholars` | `Scholars & Experts Directory · Okkhor` |
| `/learning` | `Learning Path · Okkhor` |

`/bn/archive` is correctly localized (`দেখুন · অক্ষর`), so the catalog path works — these three
routes' `metadata` were simply never wired to the catalog.

**Remediation:** route the `metadata` title/description for these routes through the same
localization used by `/archive` (see the i18n catalog under `src/modules/experience/`).

---

### Q5 — Locale metadata asymmetry (P2 · I18N)

**Evidence (from raw `<head>`):**

| Route | `canonical` | `og:url` | `hreflang` alternates |
| --- | --- | --- | --- |
| `/en` (landing) | ✅ | ✅ | ✅ en/bn/x-default |
| `/bn` (landing) | ❌ | ❌ | ❌ none |
| `/en/topics` | ❌ | ❌ | ❌ none |
| `/bn/topics` | ✅ | ✅ | ✅ en/bn/x-default |

So the landing is well-formed for EN but not for BN, and `/topics` is well-formed for BN but not
EN — i.e. the metadata is applied per-route rather than uniformly.

**Remediation:** centralize `canonical`, `og:url`, and `hreflang` alternates in the root/locale
layout so every localized route emits a consistent set.

---

### Q6 — Desktop CLS exceeds the "good" threshold (P2 · PERF)

**Evidence (Playwright, PerformanceObserver; `/en` desktop 1440×900):**

| Target | TTFB | FCP | LCP | CLS | transfer | JS |
| --- | --- | --- | --- | --- | --- | --- |
| `/en` desktop | 54.7ms | 628ms | 628ms | **0.16** | 443KB | 170KB |
| `/en` mobile (Pixel 5) | 41.1ms | 392ms | 392ms | 0.00 | 557KB | 170KB |
| `/en/archive` desktop | 461ms | 1084ms | 1528ms | 0.00 | 468KB | 170KB |
| `/bn` desktop | 83.3ms | 540ms | 540ms | **0.14** | 344KB | 112KB |
| `/auth` desktop | 147ms | 524ms | 524ms | 0.00 | 394KB | 177KB |

LCP is **good** everywhere (≤2.5s) and TTFB is **good** (≤800ms). Only CLS fails, and only on the
**desktop** landing in both locales — mobile `/en` is 0.00, so the shift is viewport-dependent
(likely the desktop-only hero/nav layout or a font/image swap). Google Fonts transfer is ~712B
(self-hosted), so it is not a webfont-flash issue.

**Remediation:** reserve space for the shifting desktop element (explicit width/height or aspect-box
on the hero imagery), and re-measure after the `Q1` nav-padding change.

---

### Q7 — Bare `/` serves EN without a locale redirect (P3 · I18N)

**Evidence:** `GET /` returns **200** with EN content and `canonical = https://qa.okkhor.io/en`
(no 3xx). There is no locale negotiation or redirect to `/en`.

**Remediation:** either redirect `/` → `/en` (or a negotiated locale) with a 3xx, or document that
`/` intentionally serves the default locale. Low impact, but it is an SEO/consistency gap.

---

## 3. Verified green (regression evidence)

- **Functional:** Playwright public suite **8/8**, member suite **4/4** on `9720979`. Member flows
  ran behind an **ephemeral trusted device** (minted → used → revoked), so the device cap is not
  polluted.
- **Accessibility:** 0 axe errors on 31 routes; `/en/learning` `target-size` previously flagged is
  now clean.
- **i18n:** `/bn/archive` fully localized; `hreflang`/`canonical` correct on `/`, `/en/archive`,
  `/bn/topics`, `/en/scholars`, `/en/learning`.

---

## 4. Evidence appendix

| Artifact | Contents |
| --- | --- |
| `test-results/audit/a11y-results.json` | axe run: 31 routes, rules, per-route nodes |
| `test-results/audit/i18n-results.json` | en/bn per-route lang/title/canonical/hreflang/bengali |
| `test-results/audit/perf-results.json` | CWV + payload breakdown per target |
| `test-results/results.json` | Playwright JSON report (member run) |
| `test-results/gate3a-public-9720979.txt` | public E2E console (8/8) |
| `test-results/gate3a-member-9720979.txt` | member E2E console (4/4) |
| `test-results/audit/a11y-console-9720979.txt` | axe console summary |
| `test-results/audit/i18n-console-9720979.txt` | i18n console summary |
| `test-results/audit/perf-console-9720979.txt` | perf console summary |

Method note: the audit tooling lives under `test-results/audit/` (git-ignored scratch). Playwright's
`outputDir` clears `test-results/` at the start of each run, so the audit scripts are only run after
the E2E suites.

---

## 5. TestFarm

The audited **public** flows (O-1, O-2, O-3, O-4, O-5, O-7, O-11, O-12) are mirrored to a
TestFarm-importable manifest at `testsprite_tests/testfarm-run-2026-12-12.json`, each carrying its
Playwright spec path and the recorded run result. **Cloud registration could not be performed from
this environment** — the TestSprite MCP endpoint is not reachable here (`api.testsprite.com/mcp` →
404, `mcp.testsprite.com/mcp` → 405); the manifest is ready to import from the TestFarm console
(project `okkhor`, folder "Phase One Launch").
