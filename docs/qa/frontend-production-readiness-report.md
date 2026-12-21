# Frontend Production Readiness & Cross-Platform Report

**Date:** 2026-12-19  
**Branch:** `development`  
**Framework:** Next.js `15.5.29` (App Router, React 19, Tailwind CSS v4)

## 1. Executive Summary

This report documents the frontend responsive, accessibility, streaming-player, and cross-browser Playwright verification pass on `development`.

- **Cross-browser E2E (`o-55` + `o-56`):** **118 passed, 1 flaky (passed on retry), 6 skipped (desktop keyboard-only test skipped on mobile), 0 failed** across Chromium, Firefox, WebKit, Mobile Chrome (Pixel 5), and Mobile Safari (iPhone 13).
- **Core Web Vitals (`o-57`, Desktop Chromium, warmed local server):** All 3 public routes passed with **`CLS = 0`** and **`LCP < 1.5s`** (under the `2.5s` / `0.1` targets).
- **Unit / Integration / Build / Static Gates:** Verified via `npm run ci` (`lint`, `typecheck`, `test:ci`, `build`, `render:check`, `docs:check`, `spec:check`, `api:tree:check`).

## 2. Core Web Vitals Baseline (`o-57-perf-cwv.spec.ts`)

| Route | TTFB | FCP | LCP | Client Render (`LCP - TTFB`) | CLS | DOM Interactive |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 282 ms | 984 ms | 984 ms | 702 ms | 0 | 784 ms |
| `/bn` | 358 ms | 1228 ms | 1228 ms | 870 ms | 0 | 1170 ms |
| `/archive` | 258 ms | 1368 ms | 1432 ms | 1174 ms | 0 | 1245 ms |

## 3. Device & Browser Compatibility Matrix

| Project / Target | Viewport / Device | Engine | `o-55` Responsive & EN/BN | `o-56` WCAG Baseline | Notes |
| --- | --- | --- | --- | --- | --- |
| `chromium` | Desktop Chrome | Chromium | Passed | Passed (1 flaky Tab check passed on retry) | Full desktop & keyboard checks |
| `firefox` | Desktop Firefox | Gecko (Firefox 162.0) | Passed | Passed | Full desktop & keyboard checks |
| `webkit` | Desktop Safari | WebKit (27.2) | Passed | Passed | Full desktop & keyboard checks |
| `Mobile Chrome` | Pixel 5 (`hasTouch: true`) | Chromium | Passed | Passed (3 keyboard tests skipped) | Mobile viewport + touch targets |
| `Mobile Safari` | iPhone 13 (`hasTouch: true`) | WebKit | Passed | Passed (3 keyboard tests skipped) | Mobile viewport + Safari fallback |

> Note: All mobile results above are from Playwright browser emulation (`Pixel 5`, `iPhone 13`), not physical Android/iOS hardware.

## 3. Issue Inventory & Implemented Fixes

### P1 (High)
- **Missing skip link & `main#main-content` target** (`src/modules/experience/ui/consumer/consumer-shell.tsx`): Added skip-to-main link targeting `#main-content` (`tabIndex={-1}`).
- **Nested `<main>` landmark on `/archive`** (`src/modules/experience/ui/consumer/watch-screen.tsx`): Replaced the inner `<main>` inside `WatchScreen` with `<div>` so `ConsumerShell`'s `<main id="main-content">` is the single document `main` landmark.
- **Mobile touch targets `< 44px`**:
  - `src/modules/experience/ui/consumer/consumer-shell.tsx`: Header menu/search/shortcuts/theme/drawer/mobile-tab-bar controls updated to `min-h-11` / `min-w-11` (`44px`).
  - `src/modules/experience/ui/consumer/viewer-chrome.tsx`: Bell, avatar, Sign In, Premium, and Scholar OS controls updated to `>= 44px`.
  - `src/modules/experience/ui/consumer/archive-rail.tsx`: Pager buttons, dot indicators, and card overlay action buttons updated to `>= 44px`.
  - `src/modules/experience/ui/consumer/archive-landing-screen.tsx`: Modal navigation and close controls updated to `>= 44px`.
  - `src/modules/experience/ui/consumer/watch-screen.tsx`: Mobile "Index & Disciplines" filter toggle updated with `min-h-11`.
  - `src/modules/experience/ui/consumer/watch-player.tsx`: Player controls and hero mute button updated from `h-9` (`36px`) to `h-11` (`44px`).
- **iPhone Safari fullscreen no-op** (`src/modules/experience/ui/consumer/watch-player.tsx`): Added fallback to `video.webkitEnterFullscreen()` when `container.requestFullscreen` is unavailable.

### P2 (Medium)
- **Dynamic viewport & safe-area support** (`src/modules/experience/ui/consumer/consumer-shell.tsx`, `archive-landing-screen.tsx`): Added `min-h-dvh`, `max-h-dvh`, `max-w-[85vw]` on mobile drawer, `90dvh` modal cap, and `env(safe-area-inset-*)` padding on the mobile bottom bar and main content area.
- **Picture-in-Picture feature detection** (`src/modules/experience/ui/consumer/watch-player.tsx`): Gated PiP button visibility and `togglePip()` on `document.pictureInPictureEnabled`.
- **Cross-browser Playwright coverage** (`playwright.config.ts`, `tests/e2e/o-55-responsive-cross-browser.spec.ts`, `tests/e2e/o-56-a11y-wcag.spec.ts`): Added `firefox`, `webkit`, `Mobile Chrome`, and `Mobile Safari` projects, responsive overflow checks (`320px`–`1920px`, EN + BN), and WCAG baseline landmark/keyboard/naming/console-error checks.

### P3 (Low)
- **Mobile tab label legibility** (`src/modules/experience/ui/consumer/consumer-shell.tsx`): Raised mobile bottom-nav labels from `10px` to `11px`.

## 4. Modified & Added Files

- `src/modules/experience/ui/consumer/consumer-shell.tsx`
- `src/modules/experience/ui/consumer/viewer-chrome.tsx`
- `src/modules/experience/ui/consumer/archive-rail.tsx`
- `src/modules/experience/ui/consumer/archive-landing-screen.tsx`
- `src/modules/experience/ui/consumer/watch-player.tsx`
- `src/modules/experience/ui/consumer/watch-screen.tsx`
- `playwright.config.ts`
- `tests/e2e/o-55-responsive-cross-browser.spec.ts`
- `tests/e2e/o-56-a11y-wcag.spec.ts`
- `tests/e2e/o-57-perf-cwv.spec.ts`
- `docs/qa/frontend-production-readiness-report.md`
- `docs/README.md`

## 6. Remaining Gaps & Risks

- **INP / Lighthouse CI / Visual Regression:** Lab `INP`, Lighthouse CI scoring, `@axe-core/playwright` full rule scans, and visual screenshot diffs were not executed in this pass.
- **Scope not deeply audited:** `player-menus.tsx`, `playback-events.ts`, `watch-title-screen.tsx`, `home-screen.tsx`, authenticated `@member` cross-browser flows, and physical Android/iOS devices were not tested.
- **Legacy `app/globals.css`:** Confirmed unimported under `app/` and left untouched.
