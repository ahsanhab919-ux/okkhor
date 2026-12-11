# ADR-010: Adopt Tailwind 4 as a Scoped Design Foundation for the okhor-new Shell

- Status: `Accepted`
- Date: `2026-11-30`
- Owners: `Engineering Lead`
- Deciders: `Engineering Lead`, `Founding Product Team`
- Related Tickets: `okhor-new frontend adoption, design foundation`
- Supersedes:
- Superseded By:

## Context

The product experience for `Journal Club Asia / Okkhor` is being re-cut against a new, approved design language delivered as the `okhor-new` frontend. That reference is built on `Vite + React 19 + Tailwind 4`, ships dark by default, and expresses its entire visual system through a Material-derived token set prefixed `--okkhor-*` (surface, primary, tertiary, outline, error, and their `on-*` pairs), a Manrope / Inter / Hind Siliguri type scale, and the Material Symbols icon font.

The production application is a different stack: `Next.js 15` App Router with 46 existing routes, a single hand-authored stylesheet (`app/globals.css`, ~4,700 lines), and a CSS pipeline that Next.js configures implicitly. The two systems cannot simply be merged, for three concrete reasons:

- **Cascade conflict.** Tailwind 4 emits its reset and utilities inside `@layer base` / `@layer utilities`. CSS cascade layers are ordered so that **unlayered CSS always outranks layered CSS**. The legacy sheet is unlayered, so its element rules (`h1…h3`, `a`, `button`, `body`) would beat every Tailwind utility inside the new design. A naive import order would silently break the new design while leaving the old routes looking correct — the most expensive class of failure to notice.
- **Preflight blast radius.** `@import "tailwindcss"` includes preflight, a global reset that re-styles `h1…h6`, `ol`/`ul`/`menu`, `*` box-sizing, `img`/`svg`/`video` display, and form control fonts. Loading it globally would change the rendering of all 46 existing routes.
- **Build pipeline coupling.** Next.js applies its own PostCSS defaults (`postcss-flexbugs-fixes` + `postcss-preset-env` with autoprefixer) **only when no PostCSS config file exists** (`next/dist/build/webpack/config/blocks/css/plugins.js`). `@tailwindcss/vite` — the plugin the reference uses — is Vite-only and cannot run inside Next.js, so Tailwind 4 must be consumed through `@tailwindcss/postcss`, which requires declaring a config file. Declaring one would therefore silently drop the existing prefixing and flexbox fixes for every current route.

The team needs a decision that adopts the new design language without regressing the shipped application.

## Decision

Adopt **Tailwind 4 as a scoped design foundation**, loaded only inside a new `app/(site)/[locale]` route group, with the legacy stylesheet wrapped in a single named cascade layer so the two systems can coexist deterministically.

This means:

- Tailwind 4 is consumed through `@tailwindcss/postcss` via a new root `postcss.config.mjs`, alongside re-declared copies of Next.js's own defaults (`postcss-flexbugs-fixes`, `postcss-preset-env` with autoprefixer) pinned to the exact browser target Next.js uses when no `browserslist` config is present.
- The ported token set lives in `app/theme.css` as `@theme inline` mappings of the `--okkhor-*` variables, and is imported **only** by `app/(site)/[locale]/layout.tsx`.
- All 46 existing routes continue to load `app/globals.css` alone and are byte-for-byte unchanged.
- The legacy sheet is wrapped in one `@layer okkhor-legacy` block so Tailwind's layers win inside the shell while a single-layer document still cascades exactly as before for legacy routes.
- Screens are ported from `okhor-new` into the shell **one at a time**, and each is re-split per `ADR-002` (server-first rendering) rather than carried over as a client-rendered SPA screen.

This decision applies to:

- the `app/(site)/[locale]` route group and every screen migrated into it
- shared design assets (tokens, typography, icon font, motion keyframes) used by that shell

This decision does not apply to:

- the 46 existing routes, which keep `app/globals.css` and their current rendering
- the mobile-first identity and NBU UX baseline defined by `ADR-009`, which remains in force
- any server-side rendering or data-fetching contract, which remains governed by `ADR-002`

This decision is expected to be **temporary in one respect only**: the `@layer okkhor-legacy` wrapper and the duplicated PostCSS defaults exist to protect the legacy surface during migration and are to be removed when the last legacy route is retired.

## Decision Drivers

- visual parity with the approved `okhor-new` design
- zero regression risk for the 46 shipped routes
- deterministic CSS cascade between two styling systems
- minimal build-pipeline divergence from Next.js defaults
- incremental migration, one screen at a time
- developer experience: tokens and utilities authored the way the design was authored
- avoiding a big-bang rewrite of a working stylesheet
- performance on the existing low-end device target

## Options Considered

### Option A

- Description: Adopt Tailwind 4 globally, replacing `app/globals.css` and re-styling all routes at once
- Pros:
  - single styling system, no layers, no coexistence rules
  - smallest eventual configuration surface
  - no transitional duplication
- Cons:
  - preflight changes every existing route immediately
  - requires re-verifying all 46 routes in one change
  - large, hard-to-review diff with high rollback cost
  - blocks design work behind a full-stylesheet migration

### Option B

- Description: Adopt Tailwind 4 scoped to a new `app/(site)/[locale]` route group, wrap the legacy sheet in `@layer okkhor-legacy`, and re-declare Next.js's PostCSS defaults with its exact browser target
- Pros:
  - the 46 existing routes stay byte-for-byte identical (verified by diffing the emitted legacy CSS chunk)
  - preflight is contained to the shell subtree
  - the cascade is deterministic and explained by one documented layer boundary
  - screens migrate independently, in parallel with ongoing product work
  - the design foundation is available for the first ported screen immediately
- Cons:
  - two styling systems coexist during migration
  - the PostCSS defaults are duplicated in-repo and must track Next.js updates
  - the legacy layer and its wrapper must be removed at migration end
  - one extra documented consequence: Vitest/Vite must be told to ignore the Next-specific PostCSS config

### Option C

- Description: Do not adopt Tailwind 4; hand-port the `okhor-new` visuals into `app/globals.css` and its existing conventions
- Pros:
  - no new build dependency, no cascade boundary
  - single stylesheet remains the only styling surface
  - no PostCSS configuration risk
- Cons:
  - discards the design's authoring model, so ported screens drift from the reference
  - manual token/utility translation for every screen
  - large ongoing maintenance cost and no parity guarantee
  - effectively re-implements a utility framework by hand

## Why This Decision Was Chosen

Option B is the only option that satisfies both hard constraints at once: **visual parity with `okhor-new`** and **no regression on 46 shipped routes**. Option A couples a design-system adoption to a full-application restyle, turning a reversible foundation change into an irreversible one. Option C preserves stability but abandons the design's authoring model, guaranteeing drift from the approved reference.

Option B's cost is bounded and explicit: one named CSS layer, two re-declared PostCSS plugins, and a test-runner override. Each has a documented removal or update path. The safety property is not asserted, it is **measured** — the emitted legacy CSS chunk was diffed against a pristine baseline and found to contain identical selectors and properties, with the only difference being the 22-byte `@layer okkhor-legacy{}` wrapper itself.

## Consequences

### Positive

- The 46 existing routes are provably unchanged: identical selector set (671/671), identical property counts, identical autoprefixer output (`grid-gap` 93/93, `font-feature-settings` 2/2, `-webkit-` 13/13, `-moz-` 1/1).
- Tailwind 4 preflight and utilities are contained to `app/(site)/[locale]`, so the new design cannot leak into legacy pages.
- The `--okkhor-*` token set has a single source of truth (`theme.css`), so design changes are one edit.
- Screens can be ported and shipped one at a time, each behind its own review.
- The legacy stylesheet is not edited structurally — only wrapped — so its maintenance continues unchanged during migration.

### Negative

- Two styling systems coexist until the last legacy route is retired.
- Next.js's PostCSS defaults are duplicated in `postcss.config.mjs`; if Next.js changes those defaults or its browser target, this file must be updated to preserve parity.
- The browser target is pinned to Next.js's `MODERN_BROWSERSLIST_TARGET` (`chrome 64`, `edge 79`, `firefox 67`, `opera 51`, `safari 12`) rather than `defaults`; using `defaults` measurably drops autoprefixer output (−1,458 B on the legacy chunk), so this value is load-bearing and must not be "simplified".
- `vitest.config.ts` carries a `css.postcss.plugins: []` override, because Vite also discovers the root PostCSS config and cannot resolve `next/dist/compiled/*` specifiers. Tests never assert on CSS, so this is safe, but it is a coupling that must be remembered when the config changes.
- The `@layer okkhor-legacy` wrapper raises the legacy chunk size by 22 bytes; this is intentional and is the only byte-level difference from baseline.

## Operational Impact

- **CI/CD:** No workflow change required. `repository-standards` validates a fixed file list that does not include CSS or PostCSS config files, and the existing `static-analysis`, `tests`, `build`, and `dependency-audit` jobs cover the new files as they already do.
- **Observability:** No change. The Material Symbols stylesheet is a shell-only head request; it does not affect legacy routes.
- **Maintenance:** Two files now encode build-pipeline assumptions and carry explanatory comments: `postcss.config.mjs` and the top of `app/globals.css`. Both must be updated in lockstep with Next.js upgrades.
- **Incident response:** A legacy-route visual regression now has one additional suspect (the PostCSS config). The baseline CSS chunk hash and the parity diff procedure are recorded in this ADR's validation section so the cause can be isolated quickly.
- **Team workflows:** Design work targets `app/theme.css` and Tailwind utilities; legacy maintenance continues in `app/globals.css`. Contributors must not import `tailwindcss` outside `app/theme.css`.

## Security and Compliance Impact

- **Data handling:** No change. The decision is presentation-only and introduces no new data flow.
- **Access control:** No change.
- **Third-party requests:** The shell loads the Material Symbols font from `fonts.googleapis.com`. This adds one external font request on shell routes only; legacy routes are unaffected. No user data is transmitted.
- **Supply chain:** Two `devDependencies` are added (`tailwindcss`, `@tailwindcss/postcss`). They are build-time only and are not shipped to the client as runtime code beyond the generated CSS. They remain subject to the existing `dependency-audit` job.

## Rollout Plan

1. Land the design foundation on a feature branch: `postcss.config.mjs`, the `vitest.config.ts` override, `app/theme.css`, `app/(site)/[locale]/layout.tsx`, the `@layer okkhor-legacy` wrapper in `app/globals.css`, and the Tailwind `devDependencies`.
2. Verify the full gate locally (`typecheck`, `lint`, `test`, `build`) and confirm the legacy CSS chunk matches the pristine baseline selector-for-selector.
3. Open the PR into `development`, let all five CI jobs pass, and merge with squash.
4. Reconcile `origin/main` into `development`, then promote `development → main` so both branches stay content-identical.
5. Port the shell (`ScholarOsShell` navigation equivalent) into `app/(site)/[locale]`, then port screens one by one.
6. When the last legacy route is retired, remove the `@layer okkhor-legacy` wrapper and move the PostCSS defaults discussion into a follow-up ADR.

No feature flag is used. The boundary is structural (route group + cascade layer) rather than behavioral, so the blast radius is defined by file location rather than a runtime toggle.

## Validation and Success Metrics

- **Legacy parity (hard gate):** the emitted legacy CSS chunk must match the pristine baseline in selector count, property counts, and vendor-prefix counts. Measured result: 671/671 selectors, 0 diffs, +22 bytes (the layer wrapper only).
- **Route count:** `npm run build` must continue to emit all existing routes; only the new shell route is added.
- **Quality gate:** `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all exit 0.
- **Isolation:** no legacy route may load Tailwind preflight. Verified by confirming `app/theme.css` is the only stylesheet that imports `tailwindcss`.
- **Adoption:** each ported screen renders in the shell with tokens from `theme.css` and no local color literals.

## Rollback or Exit Strategy

- Revert the feature branch. Because the foundation is additive and scoped to a new route group, reverting removes the shell with no effect on legacy routes.
- If parity ever regresses, the legacy cause is isolated by diffing the emitted legacy chunk against the recorded baseline; the two known causes are the `browsers` value in `postcss.config.mjs` and accidental import of `tailwindcss` outside the shell.
- If the design is abandoned, delete `app/(site)/[locale]`, `postcss.config.mjs`, the `vitest.config.ts` override, remove the `@layer okkhor-legacy` wrapper, and drop the Tailwind `devDependencies`.

## References

- `docs/adr/ADR-002-adopt-nextjs-app-router.md` — server-first rendering, which governs how ported screens are re-split
- `docs/adr/ADR-001-adopt-modular-monolith.md` — module boundaries, which the shell must respect
- `docs/adr/ADR-009-adopt-phone-first-identity-and-icon-driven-nbu-ux.md` — the NBU UX baseline the new design serves
- `postcss.config.mjs` — the Tailwind plugin and the re-declared Next.js defaults
- `app/theme.css` — the ported `--okkhor-*` token set
- `app/(site)/[locale]/layout.tsx` — the only importer of the Tailwind foundation
- `app/globals.css` — the `@layer okkhor-legacy` wrapper
