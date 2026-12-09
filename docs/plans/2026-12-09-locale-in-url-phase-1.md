# Plan: Cacheable public surface — Phase 1, locale in the URL

Source: [cacheable-public-surface.md](../architecture/cacheable-public-surface.md) (Phase 1 of the Phase 0–6 rollout in §11; §4.1 the cache key, §7.1 the two root layouts, §7.5 locale resolution; decision record [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md))
Created: 2026-12-09
Status: draft

## Summary

Phase 1 puts the locale in the URL. Every public page moves under `app/(site)/[locale]/…`, its root
layout resolves the locale from the **path parameter** and emits `<html lang>`, and an unprefixed
public path is **rewritten** at the edge to the default locale — rewritten, not redirected, so
`/archive` and `/en/archive` normalize to one path before anything keys on it and remain one cache
entry (§4.1, §11). The staff surfaces move to `app/(staff)/…` and keep their cookie locale, which
costs nothing because they are Lane D. `app/layout.tsx` is deleted; every route belongs to exactly
one group. `hreflang`, a canonical tag, and a per-locale sitemap complete the surface, and the locale
switch stops purging the whole site.

The phase is **one release**, even though it is three commits: the edge rewrite is meaningless before
the route move, and the route move leaves unprefixed URLs resolving to nothing before the rewrite.
Between Task 2 and Task 3 the build is green and the tests pass but the app is **not deployable**.
That window is called out again in `## Execution notes` and in the release gate.

This document authorises **Phase 1 to full fidelity** and carries **Phases 2–6 as a sequenced
roadmap** (final section). The single-repository constraint that forced Phase 0's roadmap shape also
applies here: the `(site)/(staff)` split, the rewrite, and the metadata are not file-disjoint, so they
are decomposed as three commits with one shared release gate rather than as parallel tasks.

## Files (whole-plan)

- Create:
  - `src/modules/platform/domain/locale.ts`
  - `src/modules/platform/domain/locale-path.ts`
  - `src/modules/gateway/filters/locale-rewrite-filter.ts`
  - `tests/unit/gateway/locale-rewrite-filter.test.ts`
  - `app/(site)/[locale]/layout.tsx`
  - `app/(staff)/layout.tsx`
  - `app/(staff)/not-found.tsx`
  - `app/(staff)/error.tsx`
  - `app/(staff)/loading.tsx`
  - `app/global-not-found.tsx`
  - `app/theme.css` *(moved from `app/(okhor)/theme.css`)*
- Move (whole-tree, see Task 3 Step 1 for the exact commands):
  - `app/(okhor)` → `app/(site)/[locale]`
  - `app/(site)/[locale]/{auth,admin-console,scholar-os,studio}` → `app/(staff)/…`
  - `app/admin` → `app/(staff)/admin`
  - `app/content/page.tsx` → `app/(site)/[locale]/content/page.tsx`
- Modify:
  - `src/modules/experience/i18n/index.ts` (re-export the locale vocabulary from `platform`)
  - `src/modules/gateway/domain/edge-context.ts` (`pathname` becomes mutable)
  - `src/modules/gateway/infrastructure/next-edge-adapter.ts` (rewrite support)
  - `src/modules/gateway/application/edge-filters.ts` (insert `localeRewrite`)
  - `src/modules/gateway/filters/auth-gate-filter.ts` (locale-aware path test)
  - `src/modules/platform/domain/route-lane.ts` (locale-aware classification)
  - `app/i18n.ts` (`getLocaleFromParams`)
  - `app/locale-actions.ts` (drop the site-wide `revalidatePath`)
  - `app/sitemap.ts`, `app/robots.ts` (per-locale)
  - `next.config.ts` (`experimental.globalNotFound: true`)
  - 14 deep `Locale` type imports (mechanical, Task 1 Step 3)
  - 30 test files importing `@/app/(okhor)/…` (mechanical, Task 3 Step 6)
  - `docs/brand/BRAND_GUIDE.md`, `docs/architecture/watch-catalog-slice.md`,
    `docs/brand/presets.json`, `postcss.config.mjs` (path repairs — the first three are gated by
    `docs:check`)
- Delete:
  - `src/modules/experience/i18n/locale.ts`, `src/modules/experience/i18n/locale-path.ts`
    *(superseded by the `platform` copies)*
  - `app/layout.tsx`, `app/not-found.tsx`, `app/error.tsx`, `app/loading.tsx`
    *(root layout retires; the root failure boundaries are replaced by `global-not-found` + the two
    group boundaries)*
- Test:
  - `tests/unit/locale-path.test.ts` (import path only)
  - `tests/unit/platform/route-lane.test.ts` (locale-prefixed rows)
  - `tests/unit/gateway/access-log-filter.test.ts` (catalog assertion gains `localeRewrite`)
  - `tests/unit/gateway/next-edge-adapter.test.ts` (rewrite case)
  - `tests/unit/gateway/locale-rewrite-filter.test.ts` (new)
  - `tests/integration/failure-surfaces.test.tsx` (boundary import paths)

## Execution notes

- The bootstrap gate of the `write-executable-plan` skill is CLOSED for this repository (no
  `## Session Config`, no `.orchestrator/bootstrap.lock`); this plan was authored directly against the
  repository's own conventions instead of scaffolding a parallel structure.
- **Task 1 is deployable on its own.** Tasks 2 and 3 are **one release**: after Task 2 the edge
  rewrites `/archive` to `/en/archive`, but `app/(site)/[locale]/…` does not exist yet, so every
  unprefixed public URL 404s; after Task 3's move but before Task 2's rewrite, `/en/archive` works and
  `/archive` does not. Do not deploy between the two.
- PowerShell 5 throughout: no heredocs, no `&&`; chain with `;`. Quote every path containing
  parentheses or brackets (`app/(site)`, `[locale]`) — PowerShell treats `[` `]` as wildcard
  metacharacters, so use `git mv` with the quoted literal path and never a bare `Move-Item` glob.
- `docs:check` is a **hard gate on link integrity** (`scripts/check-docs.mjs:100` pushes broken links
  to `errors`; lines 160–163 `process.exit(1)`). The move breaks three living-doc links and one
  non-gated JSON path; Task 3 Step 7 repairs them. A plan that moves files without repairing these
  fails `npm run ci`.
- Every page already declares `export const dynamic = "force-dynamic"` and no `generateStaticParams`
  exists anywhere, so Phase 1 stays fully dynamic (§11) and no static-param work is required.
- The edge filter catalog is pinned by exactly one assertion,
  `tests/unit/gateway/access-log-filter.test.ts` (the `it("exports the filters in catalog order…")`
  body). Task 2 owns that file; no other task may touch it.
- Step-2/Step-4 commands use `npm test -- <path>`, which is `vitest run <path>`; coverage is not
  collected there (`test:ci` owns coverage), so no threshold is at risk. The one place coverage
  matters is the whole-repo `npm run ci` in the release gate.

---

## Task 1: Move the locale vocabulary into `platform/domain`

Owner: code-implementer
Estimated: 12 min

The edge (`gateway`) needs `DEFAULT_LOCALE`, `parseLocaleFromPath`, `localizePath` and `isLocale`.
Today those live in `experience/i18n`, and `gateway` importing a presentation module would be the
first `gateway → experience` edge in the repository — against
[module-boundaries.md](../architecture/module-boundaries.md) §5.2, which defines `platform` as
exactly "cross-cutting concerns that are not owned by a single product domain", and §5.4, which has
`gateway` depending only on `platform/domain` and `identity/domain` (grep: 5 import lines, all to
those two). So the locale vocabulary moves to `platform/domain`; `experience/i18n` keeps the catalog
and `t()` and re-exports the vocabulary unchanged, so the ~40 files that import from the barrel are
untouched.

### Files

- Create: `src/modules/platform/domain/locale.ts`, `src/modules/platform/domain/locale-path.ts`
- Delete: `src/modules/experience/i18n/locale.ts`, `src/modules/experience/i18n/locale-path.ts`
- Modify: `src/modules/experience/i18n/index.ts`, 14 deep `Locale` imports (Step 3)
- Test: `tests/unit/locale-path.test.ts` (import path only)

### Step 1: Move the two pure files

Command:

```
git mv "src/modules/experience/i18n/locale.ts" "src/modules/platform/domain/locale.ts"
git mv "src/modules/experience/i18n/locale-path.ts" "src/modules/platform/domain/locale-path.ts"
```

Both files are framework-free — no `next/*`, no React — so they move verbatim. The only edit is the
header docblock of `locale.ts`, which gains the ownership rationale:

File: `src/modules/platform/domain/locale.ts`

```ts
/**
 * The supported locales for the member-facing UI (`bangla-localization-slice.md` §5, §13.3). The
 * set is deliberately closed at two — Bangla and English — and the default is `en` so a first-time
 * visitor sees the existing copy unchanged (`bangla-localization-slice.md` §13.4 O4).
 *
 * Owned by `platform`, not `experience` (`module-boundaries.md` §5.2): the locale vocabulary is a
 * cross-cutting concern that the edge (`gateway`), the composition root (`app/**`) and the feature
 * UI all need, and `platform` is the module that exists for exactly that. `experience/i18n`
 * re-exports it so its own consumers keep one import site.
 */
export const LOCALES = ["en", "bn"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/**
 * The request-scoped cookie that carries the active locale (O1 — a cookie, not a member
 * preference, so no migration is needed). It is read at the composition root (`app/**`) and passed
 * down as plain data. Phase 1 keeps it for the `(staff)` group only (`cacheable-public-surface.md`
 * §7.5); the public surface takes its locale from the path.
 */
export const LOCALE_COOKIE = "okkhor_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Coerces an arbitrary cookie value to a supported locale, falling back to the default. */
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
```

`locale-path.ts` keeps its existing content verbatim; only its own relative import is unchanged
(`import { isLocale, type Locale } from "./locale";` still resolves, since both files land in the same
directory).

### Step 2: Re-export from the i18n barrel

File: `src/modules/experience/i18n/index.ts`

Replace the first three lines and the vocabulary re-export block:

```ts
import { bnMessages } from "./messages/bn";
import { enMessages, type MessageKey } from "./messages/en";
import { DEFAULT_LOCALE, type Locale } from "@/src/modules/platform/domain/locale";

export {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALES,
  isLocale,
  normalizeLocale,
} from "@/src/modules/platform/domain/locale";
export type { Locale } from "@/src/modules/platform/domain/locale";
export { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
export type { MessageKey } from "./messages/en";
```

Everything below that (`TranslateParams`, `catalogs`, `t`, `tDefault`) is unchanged.

### Step 3: Repoint the 14 deep `Locale` imports

Grep `@/src/modules/experience/i18n/locale` (no barrel) and replace every hit with
`@/src/modules/platform/domain/locale`. The 14 files are:

- `src/modules/communications/ui/broadcast-center-console.tsx`
- `src/modules/communications/ui/announcement-format.ts`
- `src/modules/curriculum/ui/curriculum-console.tsx`
- `src/modules/curriculum/domain/curriculum-labels.ts`
- `src/modules/content/ui/item-editor-form.tsx`
- `src/modules/content/ui/content-views.tsx`
- `src/modules/content/ui/content-status-labels.ts`
- `src/modules/media/ui/media-status-labels.ts`
- `src/modules/media/ui/bulk-upload-workbench.tsx`
- `src/modules/video/ui/video-studio-console.tsx`
- `src/modules/video/ui/video-format.ts`
- `src/modules/payments/ui/payments-console.tsx`
- `src/modules/payments/ui/payment-format.ts`
- `src/modules/experience/ui/locale-switch.tsx`

Each is a single-line change of the `import type { Locale } from …` specifier. No import is left
pointing at a deleted file — `tsc --noEmit` is the check.

### Step 4: Run to verify pass

Command:

```
npm run typecheck
npm test -- tests/unit/locale-path.test.ts
```

Expected output: no `tsc` errors, then the existing 20 assertions pass unchanged —
`Test Files  1 passed (1)`, `Tests  20 passed (20)`. If `tests/unit/locale-path.test.ts` imports from
the barrel (`@/src/modules/experience/i18n`), it needs no edit at all; if it imports
`…/i18n/locale-path` directly, repoint that one line to `@/src/modules/platform/domain/locale-path`.

### Step 5: Commit

Message:

```
refactor(i18n): move the locale vocabulary into platform/domain

The edge needs the locale path helpers, and gateway importing experience
would be the first gateway -> experience edge in the repo. locale and
locale-path are framework-free and cross-cutting, so they belong in
platform/domain; experience/i18n re-exports them unchanged (W1.2 prep).
```

Files staged: the two moved files, `src/modules/experience/i18n/index.ts`, the 14 repointed imports,
and `tests/unit/locale-path.test.ts` if its specifier changed.

---

## Task 2: Rewrite-aware edge

Owner: code-implementer
Estimated: 25 min

**Not deployable without Task 3.** The filter below makes every unprefixed public path resolve to
`/en/…`; until Task 3 creates `app/(site)/[locale]/…`, that target does not exist.

The rewrite must run **after** `authGate` (order 30) and **before** the post filters, so it cannot
change the path the gate decides on, and must normalize the path the lane classifier and the
`x-ok-cache` header key on. Because `authGateFilter`'s `PROTECTED_PATH_PREFIXES` are unrepfixed, the
gate is additionally taught to look past a locale prefix — otherwise `/en/home` would slip through it
unprotected. `classifyLane` is taught the same thing, or `/en/archive` would classify as Lane D.

### Files

- Create: `src/modules/gateway/filters/locale-rewrite-filter.ts`,
  `tests/unit/gateway/locale-rewrite-filter.test.ts`
- Modify: `src/modules/gateway/domain/edge-context.ts`,
  `src/modules/gateway/infrastructure/next-edge-adapter.ts`,
  `src/modules/gateway/application/edge-filters.ts`,
  `src/modules/gateway/filters/auth-gate-filter.ts`,
  `src/modules/platform/domain/route-lane.ts`,
  `tests/unit/gateway/access-log-filter.test.ts`,
  `tests/unit/gateway/next-edge-adapter.test.ts`,
  `tests/unit/platform/route-lane.test.ts`

### Step 1: Write the failing tests

File: `tests/unit/gateway/locale-rewrite-filter.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { localeRewriteFilter } from "@/src/modules/gateway/filters/locale-rewrite-filter";

function makeContext(pathname: string, overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname,
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-42",
    ...overrides,
  };
}

describe("localeRewriteFilter", () => {
  it("is a pre filter ordered between authGate and the post filters", () => {
    expect(localeRewriteFilter.phase).toBe("pre");
    expect(localeRewriteFilter.order).toBe(40);
    expect(localeRewriteFilter.name).toBe("localeRewrite");
  });

  it.each([
    ["/archive", "/en/archive"],
    ["/", "/en"],
    ["/topics", "/en/topics"],
    ["/u/scholar-1", "/en/u/scholar-1"],
    ["/learning", "/en/learning"],
    ["/search", "/en/search"],
  ])("rewrites the unprefixed public path %s to %s", (pathname, expected) => {
    const ctx = makeContext(pathname);
    localeRewriteFilter.run(ctx);
    expect(ctx.pathname).toBe(expected);
  });

  it.each([["/" + "en/archive"], ["/bn/topics"], ["/en"]])(
    "leaves the already-prefixed path %s untouched",
    (pathname) => {
      const ctx = makeContext(pathname);
      localeRewriteFilter.run(ctx);
      expect(ctx.pathname).toBe(pathname);
    },
  );

  it.each([
    ["/api/health"],
    ["/admin-console/scholars"],
    ["/auth/signin"],
    ["/scholar-os/analytics"],
    ["/studio/new"],
    ["/admin/content"],
  ])("leaves the non-localized path %s untouched", (pathname) => {
    const ctx = makeContext(pathname);
    localeRewriteFilter.run(ctx);
    expect(ctx.pathname).toBe(pathname);
  });
});
```

File: `tests/unit/platform/route-lane.test.ts` — replace the existing `it.each` table with a
locale-aware one (the unprefixed rows stay; the last two groups are new):

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { classifyLane } from "@/src/modules/platform/domain/route-lane";

describe("classifyLane", () => {
  it.each([
    ["/", "B"],
    ["/content/abc", "B"],
    ["/topics", "B"],
    ["/u/scholar-1", "B"],
    ["/scholars", "A"],
    ["/tags/lothal", "A"],
    ["/categories/archaeology", "A"],
    ["/archive", "C"],
    ["/learning", "C"],
    ["/archive/xyz", "D"],
    ["/search", "D"],
    ["/community", "D"],
    ["/account/preferences", "D"],
    ["/api/metrics", "D"],
    ["/something-new", "D"],
  ])("classifies %s as lane %s", (pathname, lane) => {
    expect(classifyLane(pathname)).toBe(lane);
  });

  it.each([
    ["/en", "B"],
    ["/bn", "B"],
    ["/en/topics", "B"],
    ["/bn/u/scholar-1", "B"],
    ["/en/scholars", "A"],
    ["/bn/tags/lothal", "A"],
    ["/en/archive", "C"],
    ["/bn/learning", "C"],
    ["/en/archive/xyz", "D"],
    ["/bn/search", "D"],
    ["/en/admin-console", "D"],
  ])("classifies the locale-prefixed path %s as lane %s", (pathname, lane) => {
    expect(classifyLane(pathname)).toBe(lane);
  });
});
```

File: `tests/unit/gateway/next-edge-adapter.test.ts` — append one case:

```ts
it("rewrites the downstream path when a filter normalized it", async () => {
  const request = new NextRequest("https://okkhor.io/archive?tag=lothal");
  const ctx = toEdgeContext(request);
  ctx.pathname = "/en/archive";

  const response = toNextResponse(ctx, { kind: "continue" });

  expect(response.headers.get("x-middleware-rewrite")).toBe("https://okkhor.io/en/archive?tag=lothal");
  expect(response.headers.get("x-middleware-next")).toBeNull();
});
```

File: `tests/unit/gateway/access-log-filter.test.ts` — in the catalog-order assertion, insert the
`localeRewrite` row between `authGate` and `securityHeaders`:

```ts
    expect(EDGE_FILTERS.map((f) => ({ name: f.name, phase: f.phase, order: f.order }))).toEqual([
      { name: "requestContext", phase: "pre", order: 0 },
      { name: "trustedEdge", phase: "pre", order: 10 },
      { name: "csrf", phase: "pre", order: 20 },
      { name: "authGate", phase: "pre", order: 30 },
      { name: "localeRewrite", phase: "pre", order: 40 },
      { name: "securityHeaders", phase: "post", order: 100 },
      { name: "cacheStatus", phase: "post", order: 150 },
      { name: "accessLog", phase: "post", order: 200 },
    ]);
```

### Step 2: Run to confirm failure

Command:

```
npm test -- tests/unit/gateway/locale-rewrite-filter.test.ts
```

Expected output: a resolution error, because the filter does not exist yet —

```
Error: Failed to resolve import "@/src/modules/gateway/filters/locale-rewrite-filter" from "tests/unit/gateway/locale-rewrite-filter.test.ts". Does the file exist?
```

### Step 3: Implement

File: `src/modules/gateway/filters/locale-rewrite-filter.ts`

```ts
// src/modules/gateway/filters/locale-rewrite-filter.ts
import { DEFAULT_LOCALE } from "@/src/modules/platform/domain/locale";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import type { EdgeContext } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * Paths that are not localized: the API surface, Next's own asset prefix, and every `(staff)` route
 * group subtree. §7.1 splits the app so that only the `(site)` group is locale-prefixed; this list
 * mirrors that boundary from the edge's side. It is a denylist rather than an allowlist because an
 * unknown public path must still be localized (fail toward the prefixed surface), and it collapses
 * into the lane manifest in Phase 2.
 */
const NON_LOCALIZED_PREFIXES = [
  "/api",
  "/_next",
  "/auth",
  "/admin",
  "/admin-console",
  "/scholar-os",
  "/studio",
];

function isNonLocalizedPath(pathname: string): boolean {
  return NON_LOCALIZED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Normalizes an unprefixed public path to the default locale (`cacheable-public-surface.md` §4.1,
 * §7.1). It **rewrites** rather than redirects, so the browser URL is unchanged and `/archive` and
 * `/en/archive` normalize to one path before the lane classifier, the cache key or the `x-ok-cache`
 * header ever see them — one resource, one cache entry, one render.
 *
 * It runs at order 40: after `authGate` (30), so it never changes the path the gate decides on, and
 * before the post filters, so everything downstream keys on the normalized path.
 */
export const localeRewriteFilter: EdgeFilter = {
  name: "localeRewrite",
  phase: "pre",
  order: 40,
  match: (ctx: EdgeContext) => {
    if (parseLocaleFromPath(ctx.pathname) !== null) return false;
    return !isNonLocalizedPath(ctx.pathname);
  },
  run(ctx: EdgeContext) {
    ctx.pathname = localizePath(DEFAULT_LOCALE, ctx.pathname);
  },
};
```

File: `src/modules/gateway/domain/edge-context.ts` — make `pathname` mutable, and document why:

```ts
  readonly method: string;
  /**
   * The request path. Mutable because the locale rewrite (`localeRewrite`, order 40) normalizes an
   * unprefixed public path to its locale-prefixed form before anything keys on it. Every filter
   * after it — the lane classifier, the cache status header, the access log — sees the normalized
   * value; the pre filters ordered before it see the requested value.
   */
  pathname: string;
```

File: `src/modules/gateway/infrastructure/next-edge-adapter.ts` — record the requested path and honor a
rewrite. In `toEdgeContext`, after `const { pathname, search, host, origin } = request.nextUrl;`, set
`meta.originalPathname`:

```ts
  return {
    method: request.method,
    pathname,
    search,
    host,
    origin,
    headers,
    clientIp: edgeClientIp(request),
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: { originalPathname: pathname },
    requestId: crypto.randomUUID(),
  };
```

and in `toNextResponse`, replace the `else` branch:

```ts
  } else {
    const requestHeaders = new Headers();
    for (const [key, value] of ctx.headers) requestHeaders.set(key, value);
    for (const [key, value] of Object.entries(ctx.forwardedRequestHeaders)) {
      requestHeaders.set(key, value);
    }

    response =
      ctx.pathname === ctx.meta.originalPathname
        ? NextResponse.next({ request: { headers: requestHeaders } })
        : NextResponse.rewrite(new URL(`${ctx.pathname}${ctx.search}`, ctx.origin), {
            request: { headers: requestHeaders },
          });
  }
```

File: `src/modules/gateway/application/edge-filters.ts` — import and insert the filter:

```ts
import { localeRewriteFilter } from "../filters/locale-rewrite-filter";
```

```ts
export const EDGE_FILTERS: readonly EdgeFilter[] = [
  requestContextFilter,
  trustedEdgeFilter,
  csrfFilter,
  authGateFilter,
  localeRewriteFilter,
  securityHeadersFilter,
  cacheStatusFilter,
  accessLogFilter,
];
```

File: `src/modules/gateway/filters/auth-gate-filter.ts` — teach `isProtectedPath` to look past the
locale prefix, so `/en/home` is gated exactly like `/home`:

```ts
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

/** Drops a leading locale segment, so `/en/home` and `/home` gate identically. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

function isProtectedPath(pathname: string): boolean {
  const path = stripLocale(pathname);

  if (path === "/auth/verify" || path.startsWith("/auth/verify/")) {
    return true;
  }

  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
```

The admin check inside `run` reads `ctx.pathname` directly; wrap it the same way:

```ts
    const path = stripLocale(ctx.pathname);
    const isAdmin =
      path === "/admin" ||
      path.startsWith("/admin/") ||
      path === "/admin-console" ||
      path.startsWith("/admin-console/");
```

File: `src/modules/platform/domain/route-lane.ts` — classify the locale-stripped path:

```ts
import type { CacheLane } from "./cache-status";
import { parseLocaleFromPath } from "./locale-path";

function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

function isAtOrUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function classifyLane(pathname: string): CacheLane {
  const path = stripLocale(pathname);

  if (path === "/") {
    return "B";
  }

  if (path === "/topics" || isAtOrUnder(path, "/content") || isAtOrUnder(path, "/u")) {
    return "B";
  }

  if (path === "/scholars" || isAtOrUnder(path, "/tags") || isAtOrUnder(path, "/categories")) {
    return "A";
  }

  if (path === "/archive" || path === "/learning") {
    return "C";
  }

  return "D";
}
```

### Step 4: Run to verify pass

Command:

```
npm test -- tests/unit/gateway tests/unit/platform
```

Expected output: the four gateway suites and the platform suites all pass —
`✓ tests/unit/gateway/locale-rewrite-filter.test.ts (14 tests)`, the extended
`next-edge-adapter.test.ts` (5 tests), the updated catalog assertion, and the extended
`route-lane.test.ts` (26 tests). `Test Files` reports every file passing.

### Step 5: Commit

Message:

```
feat(gateway): rewrite unprefixed public paths to the default locale (W1.2)

The edge normalizes /archive to /en/archive before anything keys on it, so
the path the lane classifier, the cache key and x-ok-cache see is already
locale-prefixed. authGate and classifyLane now look past a locale prefix so
/en/home gates and /en/archive classifies like their unprefixed forms.
```

Files staged: the two new filter/test files, `edge-context.ts`, `next-edge-adapter.ts`,
`edge-filters.ts`, `auth-gate-filter.ts`, `route-lane.ts`, and the three updated test files.

---

## Task 3: The atomic route move

Owner: code-implementer
Estimated: 90 min

**One atomic change.** Every public page moves under `app/(site)/[locale]/…`, the two root layouts
replace `app/layout.tsx`, and every import, link and redirect that named the old tree is rewritten in
the same commit. There is no split at which the build is both green and correct.

### Files

- Create: `app/(site)/[locale]/layout.tsx`, `app/(staff)/layout.tsx`, `app/(staff)/not-found.tsx`,
  `app/(staff)/error.tsx`, `app/(staff)/loading.tsx`, `app/global-not-found.tsx`, `app/theme.css`
- Move: the four whole-tree moves in Step 1
- Delete: `app/layout.tsx`, `app/not-found.tsx`, `app/error.tsx`, `app/loading.tsx`
- Modify: `app/i18n.ts`, `app/locale-actions.ts`, `app/sitemap.ts`, `app/robots.ts`,
  `next.config.ts`, the 31 public + 36 staff page files (params), the 30 test files,
  `docs/brand/BRAND_GUIDE.md`, `docs/architecture/watch-catalog-slice.md`, `docs/brand/presets.json`,
  `postcss.config.mjs`

### Step 1: Move the trees

Command (PowerShell; quote every bracketed or parenthesised path):

```
New-Item -ItemType Directory -Force -Path "app/(site)", "app/(staff)" | Out-Null
git mv "app/(okhor)" "app/(site)/[locale]"
git mv "app/(site)/[locale]/theme.css" "app/theme.css"
git mv "app/(site)/[locale]/auth" "app/(staff)/auth"
git mv "app/(site)/[locale]/admin-console" "app/(staff)/admin-console"
git mv "app/(site)/[locale]/scholar-os" "app/(staff)/scholar-os"
git mv "app/(site)/[locale]/studio" "app/(staff)/studio"
git mv "app/admin" "app/(staff)/admin"
git mv "app/content/page.tsx" "app/(site)/[locale]/content/page.tsx"
```

After this, `app/(site)/[locale]/` holds the 31 public page files, the five `(okhor)` boundaries
(`layout.tsx`, `not-found.tsx`, `error.tsx`, `loading.tsx`, `template.tsx`), the public helper files
(`consumer-shell-server.tsx`, `settings-session.ts`), and the five nested layouts that stayed with
their subtree (`account/layout.tsx`, `feedback/layout.tsx`). `app/(staff)/` holds the 36 staff page
files plus the nested `admin-console/layout.tsx`, `scholar-os/layout.tsx`, `studio/layout.tsx`, and
the legacy `app/(staff)/admin/**` shims with their `_redirect-to-console.ts`.

### Step 2: The two root layouts

File: `app/(site)/[locale]/layout.tsx` — the old `app/layout.tsx` `<html>`/fonts/metadata merged with
the old `app/(okhor)/layout.tsx` chrome. It replaces the moved `(okhor)/layout.tsx` body.

```tsx
import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { BrandSignInSting } from "@/src/modules/experience/ui/consumer/brand-sign-in-sting";
import { FailureCopyProvider } from "@/src/modules/experience/ui/consumer/failure-copy";
import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";
import { resolveCdnAssetUrl } from "@/src/modules/experience/ui/consumer/cover-art";

import { getLocaleFromParams } from "../../i18n";

import "../../theme.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali"],
  weight: ["300", "400", "600"],
  variable: "--font-bangla-family",
  display: "swap",
});

const siteDescription =
  "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.";

const ogImageUrl = resolveCdnAssetUrl("/brand/og-default.png");

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Okkhor | Learn Create Impact",
  description: siteDescription,
  applicationName: "Okkhor",
  openGraph: {
    type: "website",
    siteName: "Okkhor",
    title: "Okkhor | Learn Create Impact",
    description: siteDescription,
    images: [{ url: ogImageUrl, width: 1200, height: 630, alt: "Okkhor — Learn Create Impact" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Okkhor | Learn Create Impact",
    description: siteDescription,
    images: [ogImageUrl],
  },
};

/**
 * The public root layout (`cacheable-public-surface.md` §7.1). `<html>` is only valid in a root
 * layout and the root must know the locale, so the locale comes from the path parameter — never a
 * cookie — which is what makes every public response byte-identical per (path, locale) pair.
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  const failureCopy = {
    notFoundEyebrow: t(locale, "failure.notFound.eyebrow"),
    notFoundTitle: t(locale, "failure.notFound.title"),
    notFoundLead: t(locale, "failure.notFound.lead"),
    notFoundWatch: t(locale, "failure.notFound.watch"),
    notFoundHome: t(locale, "failure.notFound.home"),
    errorEyebrow: t(locale, "failure.error.eyebrow"),
    errorTitle: t(locale, "failure.error.title"),
    errorLead: t(locale, "failure.error.lead"),
    errorRetry: t(locale, "failure.error.retry"),
    errorWatch: t(locale, "failure.error.watch"),
  };

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${manrope.variable} ${inter.variable} ${hindSiliguri.variable}`}
    >
      <body>
        {/* Material Symbols Outlined — the icon font every okhor-new screen relies on. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- next/font has no Material Symbols entry, so the stylesheet is linked directly; that rule only targets a Pages Router _document.js. */}
        <link
          rel="stylesheet"
          precedence="default"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
        />
        <FailureCopyProvider copy={failureCopy}>
          <div className="okhor-shell-root min-h-screen font-body antialiased">
            <ServiceWorkerRegistrar />
            {children}
            <BrandSignInSting
              skipLabel={t(locale, "brand.stingSkip")}
              tagline={t(locale, "brand.tagline")}
            />
          </div>
        </FailureCopyProvider>
      </body>
    </html>
  );
}
```

File: `app/(staff)/layout.tsx` — the staff root keeps the cookie locale (§7.1: "They are Lane D, so
the cookie costs nothing there") and drops the consumer chrome.

```tsx
import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { getLocale } from "../i18n";

import "../theme.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali"],
  weight: ["300", "400", "600"],
  variable: "--font-bangla-family",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Okkhor Staff",
  robots: { index: false, follow: false },
};

/**
 * The staff root layout (`cacheable-public-surface.md` §7.1). Staff surfaces are Lane D and carry no
 * locale in their path, so they keep the request cookie as their locale source — the composition
 * root (`app/**`) is the only place that reads it (`ADR-001`).
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${manrope.variable} ${inter.variable} ${hindSiliguri.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
```

### Step 3: The root failure boundaries

File: `app/global-not-found.tsx` — the full-document 404 for a path that matches no route. It renders
its own `<html>`/`<body>` and resolves no request locale (it is outside `[locale]`), so it is
`lang="en"` and styles inline to stay independent of the Tailwind pipeline.

```tsx
/**
 * The global 404 (`cacheable-public-surface.md` §7.1). With two root layouts there is no single
 * `app/not-found.tsx` boundary above every route, so the unmatched-path case is handled here.
 * Enabling `experimental.globalNotFound` in `next.config.ts` is what makes this file the boundary;
 * without it the build has no root layout for `/_not-found` and fails.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f172a",
          color: "#e2e8f0",
          fontFamily: "system-ui, sans-serif",
          padding: "1.5rem",
        }}
      >
        <div style={{ textAlign: "center", maxWidth: 420 }}>
          <p style={{ letterSpacing: "0.2em", fontSize: 12, textTransform: "uppercase", color: "#94a3b8" }}>
            Okkhor
          </p>
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: "0.5rem 0" }}>Page not found</h1>
          <p style={{ color: "#cbd5e1", marginBottom: "1.5rem" }}>
            The page you are looking for does not exist or has moved.
          </p>
          <a href="/en/archive" style={{ color: "#93c5fd", fontWeight: 700 }}>
            Browse the archive
          </a>
        </div>
      </body>
    </html>
  );
}
```

File: `app/(staff)/not-found.tsx` — a new staff 404 in the modern styling (the deleted
`app/not-found.tsx` used the legacy `page-shell` classes, which the staff root no longer loads).

```tsx
import Link from "next/link";

export default function StaffNotFound() {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">search_off</span>
        </div>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">Page not found</h1>
        <p className="text-sm text-on-surface-variant">
          That staff page does not exist. Return to the console to continue.
        </p>
        <Link
          href="/admin-console"
          className="inline-block px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
        >
          Back to the console
        </Link>
      </div>
    </div>
  );
}
```

File: `app/(staff)/error.tsx`

```tsx
"use client";

export default function StaffError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-outline">Staff</p>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">Something went wrong</h1>
        <p className="text-sm text-on-surface-variant">
          This admin screen failed to load. Retrying usually clears it.
        </p>
        <button
          type="button"
          onClick={reset}
          className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
```

File: `app/(staff)/loading.tsx`

```tsx
export default function StaffLoading() {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/20 p-6 space-y-4">
        <div className="h-3 w-28 rounded-full bg-primary/25 animate-pulse" />
        <div className="h-7 w-3/4 rounded-lg bg-surface-container-high animate-pulse" />
        <div className="space-y-2">
          <div className="h-3 w-full rounded bg-surface-container-high animate-pulse" />
          <div className="h-3 w-5/6 rounded bg-surface-container-high animate-pulse" />
        </div>
      </div>
    </div>
  );
}
```

Delete `app/layout.tsx`, `app/not-found.tsx`, `app/error.tsx`, `app/loading.tsx`. Add the flag:

File: `next.config.ts`

```ts
const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Two root layouts (app/(site)/[locale] and app/(staff)) mean there is no single app/not-found.tsx
  // above every route; the unmatched-path case is app/global-not-found.tsx (§7.1). Without this flag
  // the build has no root layout for /_not-found and fails in next-app-loader.
  experimental: { globalNotFound: true },
  images: {
    // …unchanged…
  },
  async headers() {
    // …unchanged…
  },
  async redirects() {
    // …unchanged…
  },
};
```

### Step 4: `theme.css` `@source` and the locale-aware `getLocale`

File: `app/theme.css` — the moved file. Two edits: re-deepen the `@source` (the file is now one level
higher), and update the docblock. `@source "./"` still scans the whole `app/` tree, which now
includes both groups — that is what the staff screens need.

```css
/*
 * okhor-new design foundation — Tailwind 4 + the `--okkhor-*` Material token set.
 * …
 * This file is imported by both root layouts — `app/(site)/[locale]/layout.tsx` and
 * `app/(staff)/layout.tsx`. No legacy route renders any more (the retired WP-E shell is a set of
 * redirect shims), so `app/globals.css` is no longer imported by a root layout.
 */
@import "tailwindcss" source(none);
@source "./";
@source "../src/modules/experience/ui";
```

File: `app/i18n.ts` — add the parameter-taking form (§7.5) and keep the cookie form for `(staff)`:

```ts
/**
 * Composition-root helper: resolves the active locale from the path parameter (`cacheable-public-
 * surface.md` §7.5). The `(site)` group uses this form; the cookie form below is retained only for
 * `(staff)`, which carries no locale in its path.
 */
export async function getLocaleFromParams(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;

  return normalizeLocale(locale);
}

/**
 * Composition-root helper: resolves the active locale from the request cookie (`ADR-001` — the
 * `app/**` layer is the only composition root).
 */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();

  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
}
```

### Step 5: Teach the moved pages their locale source

Mechanical, applied to every file under `app/(site)/[locale]/` — 31 pages, the five nested layouts,
and the public server helpers:

- Every `export default async function X()` that calls `await getLocale()` gains a `params` prop and
  switches to the path form:
  - `({ params }: { params: Promise<{ locale: string }> })`
  - `const locale = await getLocaleFromParams(params);`
  - the import becomes `import { getLocaleFromParams } from "../../i18n";` (depth depends on the
    page's own depth: `../../i18n` from a first-level page, `../../../i18n` from a second-level one).
- `app/(site)/[locale]/consumer-shell-server.tsx` and `app/(site)/[locale]/settings-session.ts` are
  rendered from 21 call sites; they take `locale`/`params` as a prop rather than reading the cookie,
  so their relative `../i18n` import disappears. Update all 21 call sites.
- The five nested layouts (`account`, `feedback`, and the three staff ones) use the same `params`
  form.
- Every relative import that was `../i18n`, `../../i18n`, `../../../i18n`, `../../../../i18n`,
  `../settings-session`, `./consumer-shell-server`, `../consumer-shell-server`,
  `../../consumer-shell-server` is re-deepened by one level (the whole tree moved one directory
  deeper). `tsc --noEmit` finds every miss.

### Step 6: Rewrite the redirects, the sitemap, the robots file and the locale switch

- `app/(site)/[locale]/content/page.tsx` (moved legacy shim) becomes param-aware and redirects to the
  localized archive:

```tsx
import { permanentRedirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

export const dynamic = "force-dynamic";

export default async function LegacyContentRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocaleFromParams(params);
  const sp = await searchParams;
  const qs = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) =>
      v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]],
    ),
  ).toString();
  const target = localizePath(locale, "/archive");

  permanentRedirect(qs ? `${target}?${qs}` : target);
}
```

- The root `page.tsx` of the public surface (`app/(site)/[locale]/page.tsx`) keeps its redirect, now
  localized: `redirect(localizePath(locale, "/home"))`.
- The `?next=` destinations in `authGateFilter` and in every `redirect("/auth?next=…")` stay
  **unprefixed** — the edge rewrites them back to the default locale on the way in, and `?next` is
  re-entered as a path. No change is needed beyond confirming the rewritten request still lands on the
  right page.
- `app/locale-actions.ts` — delete the site-wide purge. Changing language is a navigation, not an
  invalidation (§7.5):

```ts
  // The locale is in the URL now, so switching language is a navigation, not an invalidation.
  // The old revalidatePath("/", "layout") purged the whole site for one member's toggle; it is gone.
```

- `app/sitemap.ts` — emit one entry per locale with `alternates.languages`:

```ts
import type { MetadataRoute } from "next";

import { DEFAULT_LOCALE, LOCALES, localizePath } from "@/src/modules/platform/domain/locale-path";
import { getSiteOrigin } from "@/src/shared/site-url";
import { listPublishedItems } from "@/src/modules/content";
import { listVerifiedScholars } from "@/src/modules/identity";

export const dynamic = "force-dynamic";

type StaticEntry = { path: string; changeFrequency: "daily" | "weekly"; priority: number };

const staticEntries: StaticEntry[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/archive", changeFrequency: "daily", priority: 0.9 },
  { path: "/scholars", changeFrequency: "weekly", priority: 0.8 },
  { path: "/topics", changeFrequency: "weekly", priority: 0.7 },
];

function languagesFor(origin: string, path: string) {
  return Object.fromEntries(LOCALES.map((locale) => [locale, `${origin}${localizePath(locale, path)}`]));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const entries: MetadataRoute.Sitemap = [];

  for (const entry of staticEntries) {
    for (const locale of LOCALES) {
      entries.push({
        url: `${origin}${localizePath(locale, entry.path)}`,
        changeFrequency: entry.changeFrequency,
        priority: entry.priority,
        alternates: { languages: languagesFor(origin, entry.path) },
      });
    }
  }

  try {
    const items = await listPublishedItems({ limit: 50 });
    for (const item of items) {
      const path = `/archive/${item.id}`;
      for (const locale of LOCALES) {
        entries.push({
          url: `${origin}${localizePath(locale, path)}`,
          changeFrequency: "weekly",
          priority: 0.8,
          alternates: { languages: languagesFor(origin, path) },
        });
      }
    }

    const scholars = await listVerifiedScholars(100);
    for (const scholar of scholars) {
      const path = `/u/${scholar.id}`;
      for (const locale of LOCALES) {
        entries.push({
          url: `${origin}${localizePath(locale, path)}`,
          changeFrequency: "monthly",
          priority: 0.6,
          alternates: { languages: languagesFor(origin, path) },
        });
      }
    }
  } catch {
    // Gracefully return the static entries when DATABASE_URL is unavailable (e.g. build/CI checks).
    return entries;
  }

  return entries;
}
```

  (`DEFAULT_LOCALE` is imported for the canonical default; drop it if the compiler flags it as unused.)

- `app/robots.ts` — localize the allow list and keep the staff/api disallows unprefixed:

```ts
import type { MetadataRoute } from "next";

import { LOCALES, localizePath } from "@/src/modules/platform/domain/locale-path";
import { getSiteOrigin } from "@/src/shared/site-url";

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  const allow = LOCALES.flatMap((locale) => [
    `${localizePath(locale, "/")}`,
    `${localizePath(locale, "/archive")}`,
    `${localizePath(locale, "/archive")}/`,
    `${localizePath(locale, "/scholars")}`,
    `${localizePath(locale, "/topics")}`,
    `${localizePath(locale, "/tags")}/`,
    `${localizePath(locale, "/u")}/`,
  ]);

  return {
    rules: [
      {
        userAgent: "*",
        allow,
        disallow: [
          "/api/",
          "/admin/",
          "/admin-console/",
          "/scholar-os/",
          "/studio/",
          "/settings/",
          "/inbox",
          "/notifications",
          "/profile",
          "/auth",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
```

- `src/modules/experience/ui/locale-switch.tsx` — the switch becomes a navigation. It currently posts
  to `app/locale-actions.ts`; it now links to `localizePath(nextLocale, currentPath)` and the action's
  `revalidatePath` is gone. Note its only render site today is the legacy
  `src/modules/experience/ui.tsx:249`, so verify the legacy shell is not part of the public surface
  before deciding whether the switch needs any change at all in this phase.

### Step 7: Rewrite the test import paths and the doc links

- 30 test files import through `@/app/(okhor)/…`. Rewrite each specifier:

```
@/app/(okhor)/<public path>   -> @/app/(site)/[locale]/<public path>
@/app/(okhor)/<staff path>    -> @/app/(staff)/<staff path>
```

  where `<staff path>` is one of `auth`, `admin-console`, `scholar-os`, `studio`. The two boundary
  imports in `tests/integration/failure-surfaces.test.tsx` become
  `@/app/(site)/[locale]/{layout,error,not-found}`; its `RootNotFound from "@/app/not-found"` import
  becomes `StaffNotFound from "@/app/(staff)/not-found"` (and the rendered copy it asserts on is the
  staff 404). A literal `[locale]` segment resolves fine through both `tsconfig`'s `@/*` mapping and
  vitest's `@` alias — neither globs path segments — but `tsc --noEmit` and `vitest run` are the check,
  because this is the one place the plan takes a resolution detail on trust.
- Every page test that renders a public page must pass `params={Promise.resolve({ locale: "en" })}`
  alongside its existing props. Add a second assertion only where the page reads the locale for copy
  (the i18n suites), so the parameter is exercised rather than merely accepted.
- The three gated doc links and the JSON cross-reference:

```
docs/brand/BRAND_GUIDE.md:321   ../../app/(okhor)/theme.css   -> ../../app/theme.css
docs/brand/BRAND_GUIDE.md:363   ../../app/(okhor)/theme.css   -> ../../app/theme.css
docs/architecture/watch-catalog-slice.md:59
                                ../../app/(okhor)/archive/page.tsx
                                  -> ../../app/(site)/[locale]/archive/page.tsx
docs/brand/presets.json:13      "themeTokens": "app/(okhor)/theme.css" -> "app/theme.css"
```

  Also update the prose-only mentions so they stay true: `postcss.config.mjs:3`,
  `vitest.config.ts:11`, `ADR-010`, `ADR-012`, `cacheable-public-surface.md` (§6 lane table and the
  §7.1 examples), and the five `docs/architecture/*-slice.md` files that name `app/(okhor)/…`.

### Step 8: Run to verify pass

The build is the real atomicity check — it fails loudly if a route has no root layout.

Command:

```
npm run lint
npm run typecheck
npm test -- tests/unit
npm run docs:check
npm run build
```

Expected output: lint clean; `tsc --noEmit` clean (every re-deepened import resolves, every page's new
`params` prop type-checks); the unit suites pass with the catalog assertion, the rewrite filter, the
extended adapter case and the locale-prefixed lane rows green; `docs:check` exits 0 with no broken
links; `next build` completes and lists `/en/archive`, `/bn/archive`, `/en` and `/bn` among the
routes, with no `next-app-loader` "doesn't have a root layout" error.

### Step 9: Commit

Message:

```
feat(app): put the locale in the URL and split the shell (W1.3, W1.4, W2.1)

Public pages move under app/(site)/[locale] with a root layout that takes
its locale from the path and emits <html lang>; the admin console, auth,
studio and scholar OS move to app/(staff) and keep the cookie locale.
app/layout.tsx is gone and app/global-not-found.tsx handles the unmatched
path. The sitemap and robots are per-locale with hreflang alternates, and
the locale switch no longer purges the whole site.
```

Files staged: the moves, the seven new files, the four deletions, the params/redirect/sitemap/robots
edits, the 30 test rewrites and the doc path repairs.

---

## Verification sequence (checked)

Run in order, in PowerShell 5:

1. `git status --short` — only the intended paths appear (the five phantom `M` entries from
   `core.autocrlf` are expected and must not be committed on their own).
2. `npm run lint` — clean.
3. `npm run typecheck` — clean; this is what proves the `[locale]` alias resolution and every
   re-deepened relative import.
4. `npm test -- tests/unit` — green.
5. `npm run docs:check` — exit 0, no broken links (the three repairs above are what keep it green).
6. `npm run build` — completes; no `next-app-loader` root-layout error.
7. `npm run dev`, then check each URL resolves and `<html lang>` is correct:
   - `curl -i http://localhost:3000/en/archive` → 200, `lang="en"`, `x-ok-cache: C; MISS`.
   - `curl -i http://localhost:3000/bn/archive` → 200, `lang="bn"`.
   - `curl -i http://localhost:3000/archive` → 200 served from the `/en/archive` route, **no 3xx**,
     `x-ok-cache: C; …`.
   - `curl -i http://localhost:3000/en/home` and `http://localhost:3000/home` → both redirect to
     `/auth?next=…` (the locale-aware gate; this is the regression the gate's `stripLocale` prevents).
   - `curl -i http://localhost:3000/admin-console` → not rewritten, cookie locale.
   - `curl -i http://localhost:3000/nothing-here` → the `global-not-found` 404.
8. `node scripts/capture-cache-baseline.mjs` — capture the Phase 1 after-image and diff it against
   `docs/archive/cache-baseline-2026-12-09.json`; the ledger should show the same lanes for
   `/en/archive` and `/archive`.
9. `npm run ci` — the whole gate, including coverage; the release gate for Tasks 2+3.

## Roadmap: Phases 2–6 (not decomposed to task bodies)

Phase 2–6 are carried here as a sequenced roadmap rather than as five-step bodies, for the same reason
Phase 0 carried Phases 1–3: they are not yet decomposable against a surface that still renders fully
dynamically. Each is decomposed to full fidelity once the phase before it has a measured after-image.

- **Phase 2** — the lane manifest becomes authoritative (the §6 table replaces the two hard-coded
  prefix lists now split between `route-lane.ts` and `localeRewriteFilter`'s denylist); the shell
  splits into a cached artifact plus client islands (§7.2, §7.3); `scripts/check-rendering.mjs` becomes
  an advisory gate.
- **Phase 3** — the custom `cacheHandler`; per-lane cookie removal; islands over PPR for Lane B (§7.4).
- **Phases 4–6** — per the rollout in §11, each gated on the phase before it.
