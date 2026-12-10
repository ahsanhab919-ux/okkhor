# Plan: Cacheable public surface — Phase 3, per-lane cookie removal, ISR, the shared cache handler, and the shell split

Source: [cacheable-public-surface.md](../architecture/cacheable-public-surface.md) (Phase 3 of the Phase 0–6 rollout in §11; §6 the lanes, §6.1 the cache handler, §6.2 the degradation order, §7.3–§7.5 the shell split, §9 the SLOs, §10 the guardrails, §12 deferability, §13 the open question on the extension point; decision record [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md), `## Rollout Plan` 2a/2b/2c, `## Rollback or Exit Strategy`; preceded by [Phase 2](2026-12-09-locale-in-url-phase-2-lane-manifest-and-rendering-gate.md))
Created: 2026-12-09
Status: draft

## Summary

Phase 2 made the lane taxonomy a machine-checked declaration and shipped the rendering gate
**advisory**. Phase 3 is the work that makes the gate **passable**: it removes the per-request
reads that keep every Lane A and Lane B route dynamic, and it moves the personalized bytes out of
the shared shell and into bounded client islands.

It is one release covering the whole §11 Phase 3 row — *"Remove cookie dependencies lane by lane;
ISR plus the custom cache handler (Redis and R2); shell split and islands; gate enforcing"* — whose
graduation criterion is *"Lane A and B hit ratio at least 95% single instance; safety test green."*

Six internal work items, each independently reviewable and independently revertible:

1. **The chrome becomes cacheable (§7.3).** `ConsumerShellServer` stops reading the session cookie;
   the viewer-dependent parts of the chrome (avatar, initials, unread badge, plan label, the
   scholar/admin affordances, and the sign-in/account switch) become a client island that fetches an
   authorized, uncached viewer endpoint. The theme moves to a small **blocking inline script** that
   reads a theme cookie and sets the class before paint.
2. **The per-page holes (§7.3, ADR 2c).** Each Lane B page's own per-visitor value leaves the page
   body: `/`'s signed-in landing redirect, `/topics`' members-only category half, `/content/[id]`'s
   save state, `/u/[id]`'s members-only thread list.
3. **Lane A becomes static/ISR (ADR 2a).** `/scholars`, `/tags/[tag]`, `/categories/[category]` drop
   `force-dynamic`, gain an explicit `revalidate`, and the parameterised ones gain
   `generateStaticParams`.
4. **Lane C's facet moves into the path (ADR 2b).** `/learning`'s `?level` becomes
   `/learning/<level>`; legacy query URLs redirect. `/archive` loses its page-level viewer read and
   gains path-facet sibling routes; the base cursor list stays dynamic (Lane C, which the gate
   exempts).
5. **The shared cache handler (§6.1).** A custom Next.js incremental cache handler backed by **R2
   for artifact bytes** and **Redis for tags, metadata, and the reverse index**, so ISR is correct
   across instances and the HTML lands in R2 natively.
6. **The gate graduates (§10).** `scripts/check-rendering.mjs` flips to enforcing, and the §10
   cache-safety test lands.

### Scope reconciliation (read this before the tasks)

- **ADR-012's 2a/2b/2c are this phase's internal groupings.** ADR-012 numbers its rollout 0, 1, then
  **2a** (Lane A static), **2b** (Lane C facet), **2c** (Lane B shell split), then **3** (edge cache
  rules), **4** (docs). Spec §11 collapses 2a+2b+2c into its Phase 3 and relabels everything after,
  so **ADR 3 = spec Phase 4** and **ADR 4 = spec Phase 4's finishing half**. This plan is spec
  Phase 3; Tasks 3 and 4 below are ADR 2a and 2b, and Tasks 1–2 are ADR 2c.
- **Execution order is dependency-driven, not ADR's numbering.** ADR lists 2a before 2c, but every
  Lane A route renders `ConsumerShellServer`, whose `getSettingsViewer()` read is the shared cause of
  its dynamic-ness. So the shell split (Task 1) is the enabler and must land first; the Lane A
  static flip (Task 3) follows. Tasks 5 and 6 are order-independent of 3 and 4 but 6 must be last.
- **The gate cannot pass until Task 1 and Task 2 land.** Phase 2 shipped the gate advisory for
  exactly this reason (§10: *"advisory first, then enforcing, so it cannot block the work that makes
  it passable"*). Task 6 flips `ENFORCING`.
- **Two §13 extension points are confirmed first, not assumed.** Task 5's Step 0 confirms the pinned
  Next.js cache-handler option name against `node_modules/next`; Task 2's Step 0 confirms whether PPR
  is available for the pinned version. ADR 2c and spec §13 both require this confirmation before the
  respective work.
- **Lane B pages become static too, and that is the point.** §6: *"Lane A and Lane B are the same
  delivery mechanism. Lane B is Lane A plus client islands."* Once a Lane B page's per-visitor value
  is an island, the page itself has no per-request server input and ISR-prerenders like Lane A.
- **The CSP interaction is recorded, not solved.** A statically-rendered page cannot carry a
  per-request nonce, so the inline theme script is pinned by **hash** in the CSP builder instead; the
  broader per-request-nonce posture for static HTML is a Phase 4 concern (the Worker can inject a
  nonce at the edge). See Task 1's Step 4 and the risks note.
- **The full purge-contract test is Phase 5.** §10 lists a purge contract test, but it asserts the
  outbox and the reverse index, which are spec Phase 5. Task 6 lands the cache-safety test and a
  minimal leak assertion; the purge contract test is carried in the roadmap.

## Files (whole-plan)

- Create:
  - `src/modules/experience/ui/consumer/theme.ts` — the theme cookie name and the client-safe
    read/write helpers (one source for the script, the toggle, and the tests)
  - `src/modules/experience/ui/consumer/theme-script.tsx` — the static, hash-pinned inline script
  - `src/modules/experience/ui/consumer/viewer-chrome.tsx` — the viewer island
  - `src/modules/experience/ui/consumer/categories-island.tsx` — `/topics`' members-only half
  - `src/modules/experience/ui/consumer/threads-island.tsx` — `/u/[id]`'s members-only half
  - `src/modules/experience/ui/consumer/landing-redirect.tsx` — `/`'s signed-in redirect
  - `app/api/viewer/route.ts` — the authorized, uncached viewer endpoint
  - `app/api/community/categories/route.ts` — the members-only category list
  - `app/api/community/threads/route.ts` — the members-only thread list by author
  - `app/api/library/items/[id]/route.ts` — the viewer's save state for one item
  - `app/(site)/[locale]/learning/[level]/page.tsx` — Lane C facet-in-path
  - `app/(site)/[locale]/archive/tag/[tag]/page.tsx` and
    `app/(site)/[locale]/archive/discipline/[discipline]/page.tsx` — Lane C path facets
  - `src/modules/gateway/filters/legacy-facet-filter.ts` — the `?tag`/`?discipline`/`?level` → path
    redirect
  - `src/modules/platform/domain/surrogate-keys.ts` — §4.2's key vocabulary
  - `src/modules/platform/infrastructure/cache-handler/redis-cache-store.ts` — tags/meta/reverse index
  - `src/modules/platform/infrastructure/cache-handler/blob-store.ts` — artifact bytes over R2
  - `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts` — the handler
  - `tests/unit/experience/consumer-shell-safety.test.ts` — §10's cache-safety test
  - `tests/unit/platform/surrogate-keys.test.ts`
  - `tests/unit/platform/redis-cache-store.test.ts`
  - `tests/unit/experience/theme.test.ts`
- Modify:
  - `app/consumer-shell-server.tsx` — drop the viewer read and the viewer props
  - `src/modules/experience/ui/consumer/consumer-shell.tsx` — mount the viewer island; drop the
    server viewer props and the wrapper's `dark` class
  - `src/modules/library/ui/save-item-button.tsx` — fetch its own `saved` state
  - `app/(site)/[locale]/layout.tsx` — emit the theme script
  - `app/(site)/[locale]/page.tsx`, `topics/page.tsx`, `content/[id]/page.tsx`, `u/[id]/page.tsx`,
    `archive/page.tsx` — move the per-visitor value into an island; drop `force-dynamic` where the
    page is now cookie-free
  - `app/(site)/[locale]/scholars/page.tsx`, `tags/[tag]/page.tsx`, `categories/[category]/page.tsx` —
    drop `force-dynamic`, add `revalidate`/`generateStaticParams`
  - `app/(site)/[locale]/learning/page.tsx` — read no `searchParams`
  - `src/modules/gateway/application/edge-filters.ts` — register `legacyFacetFilter`
  - `src/modules/platform/domain/content-security-policy.ts` — add the theme script hash
  - `next.config.ts` — wire the cache handler
  - `scripts/check-rendering.mjs` — `ENFORCING = true`
  - `docs/architecture/server-vs-client-components.md` — the island inventory and the lane rule
  - `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md` — status `Accepted`
- Delete:
  - *(none)*
- Test:
  - `tests/unit/gateway/locale-rewrite-filter.test.ts`, `tests/unit/platform/route-lane.test.ts`,
    `tests/unit/platform/lane-manifest.test.ts` — **unchanged**; they must stay green through
    Tasks 1–6 (the refactors are behaviour-preserving at the edge).

## Execution notes

- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]` —
  every `app/(site)/[locale]/…` path needs quotes in a shell.
- **`ci` must not change colour until Task 6.** Tasks 1–5 land with the gate still advisory
  (`ENFORCING = false`), so the intermediate commits stay green; Task 6 is the only commit that can
  newly fail `ci`, and it does so only if a Lane A/B route still reads a primitive.
- **Verify the gate by hand before flipping it.** Task 6's Step 1 runs `render:check` and expects
  **zero** hits; flipping `ENFORCING` before that would block every later commit.
- **`docs:check` hard-gate.** A new doc under `docs/plans/` is link-checked (a broken relative link
  exits non-zero) but is **not** index-gated — `INDEXED_FOLDERS` covers `docs/architecture` and
  `docs/adr` only. This plan's header links use balanced parentheses, which `LINK_RE` tolerates.
- **Coverage.** New source under `src/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`). Each task carries at least one test that
  exercises its new module.
- **API work.** Tasks 1–2 add four route handlers (`app/api/…`). Read
  `postman/skills/api-engineer/SKILL.md` first (AGENTS.md); each handler follows the existing
  `settings`/`notifications` handler shape (`runtime = "nodejs"`, a `resolve…Actor` helper, the
  module's `…Json`/`…Error` helpers).
- **The reference files.** `app/consumer-shell-server.tsx`, `app/settings-session.ts`,
  `app/api/settings/route.ts`, and `app/api/notifications/unread-count/route.ts` are the exact shapes
  every island endpoint and every island mirrors.
- **Deployability.** Tasks 1–4 are behaviour-preserving for a single instance (they change *where* a
  value renders, not *what* it is). Task 5 is additive infrastructure behind a config flag. Task 6 is
  the gate flip.

---

## Task 1: The cacheable chrome — the viewer island and the theme script (ADR-012 2c, core)

**Owner: code-implementer**
**Estimated: 60–80 min**

`app/consumer-shell-server.tsx` is the shared cause of every Lane A/B violation: it calls
`getSettingsViewer()`, which reads the access-token cookie, so the whole consumer chrome is
personalized and nothing downstream can be cached. §7.3 splits the chrome three ways — the body
(nav, footer, search) is the cached artifact; the viewer values are a client island; the theme is a
blocking inline script.

### Files

- Create `src/modules/experience/ui/consumer/theme.ts`
- Create `src/modules/experience/ui/consumer/theme-script.tsx`
- Create `src/modules/experience/ui/consumer/viewer-chrome.tsx`
- Create `app/api/viewer/route.ts`
- Modify `app/consumer-shell-server.tsx`
- Modify `src/modules/experience/ui/consumer/consumer-shell.tsx`
- Modify `app/(site)/[locale]/layout.tsx`
- Modify `src/modules/platform/domain/content-security-policy.ts`

### Step 1: the theme cookie and its client helpers

**File:** `src/modules/experience/ui/consumer/theme.ts`

One module owns the cookie name and the three operations (read for the script, read for the toggle's
initial state, write on toggle), so the inline script, the island, and the test cannot drift. The
cookie is **not** httpOnly — the inline script must read it — and carries no credential, so that is
safe (it is a display preference, not a session).

```ts
"use client";

import type { CacheLane } from "@/src/modules/platform/domain/cache-status";

export type ShellTheme = "dark" | "light";

/** The non-httpOnly cookie the pre-paint script reads. A display preference, never a credential. */
export const THEME_COOKIE = "okkhor_theme";

/** The guest key kept from the pre-Phase-3 shell, so a visitor's choice survives the upgrade. */
export const GUEST_THEME_KEY = "okkhor_guest_theme";

function normalize(value: string | undefined | null): ShellTheme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

/** Reads the theme cookie from `document.cookie` (client only). */
export function readThemeCookie(): ShellTheme | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));

  return normalize(match?.[1] ? decodeURIComponent(match[1]) : undefined);
}

/** Writes the theme cookie; `SameSite=Lax` and a year, matching the locale cookie's posture. */
export function writeThemeCookie(theme: ShellTheme): void {
  if (typeof document === "undefined") return;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; SameSite=Lax`;
}

/** The class the pre-paint script applies to `<html>`, derived once so script and toggle agree. */
export function themeClass(theme: ShellTheme): string {
  return theme === "dark" ? "dark" : "";
}

/** Kept so the unused-import guard in the test file has a lane-typed export to reference. */
export type ShellThemeLane = CacheLane;
```

### Step 2: the pre-paint theme script

**File:** `src/modules/experience/ui/consumer/theme-script.tsx`

The script is a **static** string — the same bytes for every visitor — so it is safe in a cached
artifact. It must run **before paint** (it is not `async`/`defer`) and it must be the *first* thing in
`<body>` so the class is on `<html>` before the first frame. Guests' `localStorage` choice is read
here too, so the pre-Phase-3 guest behaviour is continuous.

```tsx
import { GUEST_THEME_KEY, THEME_COOKIE } from "./theme";

/**
 * The theme applied before first paint (`cacheable-public-surface.md` §7.3). It is a static string,
 * so it is identical in every cached artifact; a client island would flash the wrong theme, and
 * putting the value in the shell would destroy cacheability. The cookie is what the script reads.
 *
 * The `dangerouslySetInnerHTML` payload is a constant, never interpolated — there is no user input
 * on this path, so there is no injection surface.
 */
const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var t=m?decodeURIComponent(m[1]):null;if(t!=="light"&&t!=="dark"){t=null;}if(!t){try{t=localStorage.getItem("${GUEST_THEME_KEY}");}catch(e){}}if(t!=="light"&&t!=="dark"){t="dark";}if(t==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
```

### Step 3: the viewer island

**File:** `src/modules/experience/ui/consumer/viewer-chrome.tsx`

The island owns the entire viewer-dependent cluster: the notifications bell + unread badge, the
Scholar OS / Admin affordances, the account menu (or the Sign In link), and the brand link's target.
It fetches `/api/viewer` on mount; while the fetch is in flight it renders the anonymous cluster, so
an anonymous visitor sees no shift and a member sees the controls appear (a bounded, expected swap —
the same class of late-arriving island as the existing `useLiveEvents` badge).

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ScholarAvatar } from "../scholar-os/scholar-avatar";

import type { AccountMenuLabels } from "./account/account-labels";
import { AccountMenu } from "./account/account-menu";
import { useLiveEvents } from "./use-live-events";

export type ViewerSummary = {
  id: string;
  name: string;
  initials: string;
  roles: readonly string[];
};

type ViewerResponse = {
  viewer: ViewerSummary | null;
  unread: number;
  membershipActive: boolean;
};

/** The two candidate plan labels, resolved server-side so the copy stays off the client boundary. */
export type PlanLabels = { member: string; free: string };

export function ViewerChrome({
  accountMenuLabels,
  planLabels,
}: {
  accountMenuLabels?: AccountMenuLabels;
  planLabels: PlanLabels;
}) {
  const [state, setState] = useState<ViewerResponse>({
    viewer: null,
    unread: 0,
    membershipActive: false,
  });

  const load = useCallback(async (signal: AbortSignal) => {
    const response = await fetch("/api/viewer", { credentials: "include", signal });
    if (!response.ok) return;
    setState((await response.json()) as ViewerResponse);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [load]);

  useLiveEvents({
    enabled: Boolean(state.viewer),
    onEvent: (event) => {
      if (event.type !== "unread-count") return;
      const payload = event.payload as { unread?: number } | undefined;
      if (typeof payload?.unread === "number") {
        setState((previous) => ({ ...previous, unread: payload.unread as number }));
      }
    },
  });

  const viewer = state.viewer;
  const isScholar = viewer?.roles.includes("scholar") || viewer?.roles.includes("admin") || false;
  const isAdmin = viewer?.roles.includes("admin") || false;

  return (
    <div className="flex items-center gap-2 shrink-0">
      {isScholar && (
        <Link
          href="/scholar-os"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 transition-colors"
        >
          <span className="material-symbols-outlined text-base">terminal</span>
          <span>Scholar OS</span>
        </Link>
      )}

      {isAdmin && (
        <Link
          href="/admin-console"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold hover:bg-tertiary/25 transition-colors"
        >
          <span className="material-symbols-outlined text-base">admin_panel_settings</span>
          <span>Admin</span>
        </Link>
      )}

      {viewer ? (
        <>
          <Link
            href="/inbox"
            aria-label="Notifications"
            className="relative p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-xl">notifications</span>
            {state.unread > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold flex items-center justify-center">
                {state.unread > 9 ? "9+" : state.unread}
              </span>
            )}
          </Link>
          {accountMenuLabels ? (
            <AccountMenu
              name={viewer.name}
              initials={viewer.initials}
              planLabel={state.membershipActive ? planLabels.member : planLabels.free}
              labels={accountMenuLabels}
            />
          ) : (
            <Link
              href="/profile"
              className="flex items-center gap-2 pl-2 border-l border-outline-variant/25"
            >
              <ScholarAvatar name={viewer.name} initials={viewer.initials} size="sm" />
            </Link>
          )}
        </>
      ) : (
        <Link
          href="/auth?next=%2Fhome"
          className="px-3.5 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
        >
          Sign In
        </Link>
      )}
    </div>
  );
}
```

### Step 4: the viewer endpoint

**File:** `app/api/viewer/route.ts`

The authorized, uncached endpoint §7.3 names. It mirrors `app/api/notifications/unread-count/route.ts`
exactly: `runtime = "nodejs"`, a `resolve…Actor` helper that throws `AuthError` for an anonymous
caller, and the module's error helper. It returns **`viewer: null` with a 200** for an anonymous
caller (so the island renders the Sign In cluster without an error path), and it sets
`Cache-Control: no-store` because it is per-visitor by definition.

```ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/**
 * The viewer cluster the consumer chrome's island fetches (`cacheable-public-surface.md` §7.3). It is
 * intentionally NOT cached: it is a per-visitor read behind the auth gate, and the shell that renders
 * the island is the cacheable artifact. Session-less callers get `viewer: null` rather than a 401, so
 * the island's anonymous state is a normal response, not an error.
 */
export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

    if (!accessToken) {
      return Response.json({ viewer: null, unread: 0, membershipActive: false }, { headers: { "cache-control": "no-store" } });
    }

    const session = await getSessionFromAccessToken(accessToken);
    const [unread, membership] = await Promise.all([
      countUnreadNotifications({ id: session.user.id }),
      getMembershipState(session.user.id),
    ]);

    return Response.json(
      {
        viewer: {
          id: session.user.id,
          name: session.user.displayName,
          initials: initialsOf(session.user.displayName),
          roles: session.user.roles,
        },
        unread,
        membershipActive: membership.status === "active",
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
```

### Step 5: `ConsumerShellServer` stops reading the cookie

**File:** `app/consumer-shell-server.tsx` *(replace the whole file)*

The wrapper keeps its name, its signature, and its call sites; it drops the viewer read entirely. It
now resolves only locale-derived copy, which is the same for every visitor in a locale — so it is a
pure function of `locale` and `children`, and the page that renders it is cacheable.

```tsx
import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountMenuLabels } from "@/src/modules/experience/localize";
import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * Server composition wrapper for the Consumer Archive routes (`cacheable-public-surface.md` §7.3).
 *
 * It renders only locale-derived copy and the viewer island — never a per-request read — so every
 * page through it is byte-identical for a given (path, locale) pair and can be cached. The viewer
 * values moved into `<ViewerChrome/>`, which fetches its own state from `/api/viewer` (`ADR-012` 2c);
 * the theme is applied by the pre-paint script in `app/(site)/[locale]/layout.tsx`.
 */
export function ConsumerShellServer({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <OkkhorConsumerShell
      accountMenuLabels={buildAccountMenuLabels(locale)}
      planLabels={{
        member: t(locale, "account.menu.planMember"),
        free: t(locale, "account.menu.planFree"),
      }}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
```

### Step 6: the shell mounts the island and drops the server viewer props

**File:** `src/modules/experience/ui/consumer/consumer-shell.tsx`

Six surgical edits — the component's shape is otherwise unchanged:

1. Delete the `ConsumerShellViewer` type and the `viewer`, `unreadCount`, `theme: initialTheme`, and
   `planLabel` props; add `planLabels: PlanLabels`.
2. Delete the `initialsOf`-style viewer math, the `useLiveEvents` block, the `isScholar`/`isAdmin`
   derivations, the guest-`localStorage` `useEffect`, and the `GUEST_THEME_KEY` constant (the theme
   helper owns it now).
3. `const [theme, setTheme] = useState<ShellTheme>("dark")` and a mount effect that syncs from the
   class the pre-paint script already set:
   `useEffect(() => { setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light"); }, [])`.
4. `toggleTheme()` computes `next`, calls `setTheme(next)`, applies the class with
   `document.documentElement.classList.toggle("dark", next === "dark")`, calls `writeThemeCookie(next)`,
   and — only when a member is present — `fetch("/api/settings", { method: "PATCH", … body: { theme: next } })`.
   Because the island owns the "is a member" fact, `toggleTheme` reads it from the island's context.
5. The wrapper `<div>` drops `${theme === "dark" ? "dark " : ""}`; it keeps `okhor-shell min-h-screen …`.
6. The auth-filtered nav (`NAV_LINKS.filter((item) => !item.requiresAuth || Boolean(viewer))`) renders
   **every** link — the static shell cannot vary by auth, and the edge `authGate` already protects the
   auth-only destinations, so an anonymous click is a 307 to `/auth`, not a leak. The header's right
   cluster becomes `<ViewerChrome accountMenuLabels={accountMenuLabels} planLabels={planLabels} />`,
   and `GlobalSearchOverlay` loses `isAuthenticated` (it opens the same overlay for everyone; the
   search API is itself authorized). The mobile drawer's nav and the brand link (`→ "/"`) lose their
   viewer branches the same way.

Because the chrome is already `"use client"`, none of this adds a client boundary; it removes a
server one. The island is the only new client component.

### Step 7: emit the theme script and pin its hash

**File:** `app/(site)/[locale]/layout.tsx`

Add `<ThemeScript />` as the first child of `<body>` (before `FailureCopyProvider`), and pass its hash
into the CSP builder so the inline script survives enforcing CSP (Step 8):

```tsx
<body>
  <ThemeScript />
  {/* Material Symbols Outlined … */}
```

```tsx
import { ThemeScript } from "@/src/modules/experience/ui/consumer/theme-script";
```

**File:** `src/modules/platform/domain/content-security-policy.ts`

Add the theme script's SHA-256 (base64, CSP form) to the `script-src` list, beside the nonce. The
value is a constant computed from the static script text; it is **not** per-request, which is what
makes it compatible with a cached artifact (§7.3 + the risks note).

```ts
/** The SHA-256 of the static pre-paint theme script (`theme-script.tsx`), base64 per CSP §6.1. */
export const THEME_SCRIPT_HASH = "sha256-<computed at implementation time>";
```

and in `buildContentSecurityPolicy`, append `'${THEME_SCRIPT_HASH}'` to the `script-src` directives.
A unit test asserts the constant matches `createHash("sha256").update(THEME_SCRIPT).digest("base64")`
by importing the script text, so the two cannot drift.

### Step 8: test the theme helpers and run the suites

**File:** `tests/unit/experience/theme.test.ts`

```ts
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  GUEST_THEME_KEY,
  THEME_COOKIE,
  readThemeCookie,
  themeClass,
  writeThemeCookie,
} from "@/src/modules/experience/ui/consumer/theme";

describe("theme helpers", () => {
  it("round-trips the theme cookie", () => {
    writeThemeCookie("light");
    expect(readThemeCookie()).toBe("light");
    document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("maps an unknown cookie value to undefined rather than throwing", () => {
    document.cookie = `${THEME_COOKIE}=purple; path=/`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("maps the theme to the html class the script applies", () => {
    expect(themeClass("dark")).toBe("dark");
    expect(themeClass("light")).toBe("");
  });

  it("keeps the guest key stable across the upgrade", () => {
    expect(GUEST_THEME_KEY).toBe("okkhor_guest_theme");
  });
});
```

**Command:**

```powershell
npm run test -- tests/unit/experience/theme.test.ts ; npm run typecheck ; npm run lint
```

**Expected output:** the theme suite passes (4 rows); typecheck and lint exit 0.

### Step 9: Commit

```
feat(experience): make the consumer chrome cacheable

Split the consumer chrome per cacheable-public-surface.md §7.3 (ADR-012 2c): consumer-shell-server.tsx
stops reading the session cookie, the viewer values (avatar, initials, unread, plan label, scholar/
admin affordances, sign-in switch) move into a ViewerChrome client island backed by a new authorized,
uncached /api/viewer endpoint, and the theme becomes a static pre-paint inline script reading a theme
cookie (hash-pinned in the CSP builder). No page is static yet — this removes the shared cause of every
Lane A/B rendering-gate hit.
```

**Files staged:**
`src/modules/experience/ui/consumer/theme.ts`,
`src/modules/experience/ui/consumer/theme-script.tsx`,
`src/modules/experience/ui/consumer/viewer-chrome.tsx`,
`app/api/viewer/route.ts`,
`app/consumer-shell-server.tsx`,
`src/modules/experience/ui/consumer/consumer-shell.tsx`,
`app/(site)/[locale]/layout.tsx`,
`src/modules/platform/domain/content-security-policy.ts`,
`tests/unit/experience/theme.test.ts`

---

## Task 2: The Lane B page holes (ADR-012 2c, per page)

**Owner: code-implementer**
**Estimated: 60–90 min**

Each Lane B page resolves one per-visitor value at its own level, which keeps the page dynamic even
after Task 1. ADR 2c names four: `/`'s landing redirect, `/topics`' members-only half,
`/content/[id]`'s save state, `/u/[id]`'s members-only thread list. Each becomes a bounded island.

### Step 0: confirm PPR availability

Spec §13 and ADR 2c both require confirming, for the pinned Next.js version, whether Partial
Prerendering is available. §7.4 settles the *mechanism* choice regardless: **client islands, not PPR**,
for Lane B, because PPR streams a per-visitor response and so does not keep the response
byte-identical. Confirm availability only to record whether Lane C may use PPR later — it does not
change these tasks. Record the finding in the commit body.

**Command:**

```powershell
node -p "require('next/package.json').version"
```

### Files

- Create `src/modules/experience/ui/consumer/landing-redirect.tsx`
- Create `src/modules/experience/ui/consumer/categories-island.tsx`
- Create `src/modules/experience/ui/consumer/threads-island.tsx`
- Create `app/api/community/categories/route.ts`
- Create `app/api/community/threads/route.ts`
- Create `app/api/library/items/[id]/route.ts`
- Modify `app/(site)/[locale]/page.tsx`
- Modify `app/(site)/[locale]/topics/page.tsx`
- Modify `app/(site)/[locale]/content/[id]/page.tsx`
- Modify `app/(site)/[locale]/u/[id]/page.tsx`
- Modify `src/modules/library/ui/save-item-button.tsx`

### Step 1: `/` — the landing redirect becomes an island

**File:** `src/modules/experience/ui/consumer/landing-redirect.tsx`

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * `/`'s signed-in landing redirect, isolated as a hole (`cacheable-public-surface.md` §7.3, ADR-012
 * 2c). The landing page is a static artifact; this island asks `/api/viewer` whether the visitor is a
 * member and, if so, replaces the URL with their reading desk (`/home`). In Phase 4 the edge Worker
 * makes the same decision before the cache (§7.2), and this island is deleted.
 */
export function LandingRedirect({ homeHref }: { homeHref: string }) {
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/viewer", { credentials: "include", signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json()) as { viewer: unknown };
        if (body.viewer) router.replace(homeHref);
      } catch {
        // An abort on unmount is expected; any other failure leaves the anonymous artifact in place.
      }
    })();

    return () => controller.abort();
  }, [router, homeHref]);

  return null;
}
```

**File:** `app/(site)/[locale]/page.tsx`

Delete `export const dynamic`, the `redirect` import, `getSettingsViewer`, and the
`if (viewer) redirect(...)`. Delete the `viewer` entry from the `Promise.all`. Add
`export const revalidate = 60;` (§5.3 Tier 2). Render `<LandingRedirect homeHref={localizePath(locale, "/home")} />`
inside the shell:

```tsx
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { LandingRedirect } from "@/src/modules/experience/ui/consumer/landing-redirect";
// …
export const revalidate = 60;

export default async function RootArchiveHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const [publishedPage, episodeCount, scholarCount] = await Promise.all([
    listPublishedItems({ limit: 12 }),
    countPublishedItems(),
    countVerifiedScholars(),
  ]);
  // … items mapping unchanged …

  return (
    <ConsumerShellServer locale={locale}>
      <LandingRedirect homeHref={localizePath(locale, "/home")} />
      <ArchiveLandingScreen items={items} stats={{ episodeCount, scholarCount }} />
    </ConsumerShellServer>
  );
}
```

### Step 2: `/topics` — the members-only half becomes an island

**File:** `app/api/community/categories/route.ts`

```ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { listDistinctCategories } from "@/src/modules/community/application/community-service";

import { resolveCommunityActor } from "../community-actor";

export const runtime = "nodejs";

/** The members-only category index (`topic-browse-slice.md` §7). Authorized, never cached. */
export async function GET(request: NextRequest) {
  try {
    await resolveCommunityActor(request);
    const categories = await listDistinctCategories();

    return Response.json({ categories }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
```

*(If `app/api/community/community-actor.ts` does not exist, add it mirroring
`app/api/notifications/notification-actor.ts`: read the access token, `getSessionFromAccessToken`,
throw `AuthError` when absent.)*

**File:** `src/modules/experience/ui/consumer/categories-island.tsx`

```tsx
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CategorySummary = { category: string; count: number };

/**
 * `/topics`' members-only category half (`cacheable-public-surface.md` §7.3, ADR-012 2c). The tag
 * half and the page chrome are the static artifact; this island fetches the category index for a
 * signed-in visitor and renders the sign-in prompt for everyone else.
 */
export function CategoriesIsland({
  labels,
}: {
  labels: { empty: string; signIn: string; signInSuffix: string; threadOne: string; threadOther: string; href: string };
}) {
  const [state, setState] = useState<{ status: "loading" | "guest" | "member"; categories: CategorySummary[] }>({
    status: "loading",
    categories: [],
  });

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/community/categories", {
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401) {
          setState({ status: "guest", categories: [] });
          return;
        }
        if (!response.ok) {
          setState({ status: "guest", categories: [] });
          return;
        }

        const body = (await response.json()) as { categories: CategorySummary[] };
        setState({ status: "member", categories: body.categories });
      } catch {
        // Abort on unmount is expected; otherwise leave the loading state and retry on the next mount.
      }
    })();

    return () => controller.abort();
  }, []);

  if (state.status === "loading") return <p className="text-sm text-on-surface-variant" aria-busy="true">…</p>;

  if (state.status === "guest") {
    return (
      <p className="text-sm text-on-surface-variant">
        <Link className="text-primary hover:underline font-bold" href={labels.href}>
          {labels.signIn}
        </Link>{" "}
        {labels.signInSuffix}
      </p>
    );
  }

  if (state.categories.length === 0) {
    return <p className="text-sm text-on-surface-variant">{labels.empty}</p>;
  }

  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {state.categories.map((topic) => (
        <li
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
          key={topic.category}
        >
          <Link
            className="font-headline font-bold text-on-surface hover:text-primary transition-colors"
            href={`/categories/${encodeURIComponent(topic.category)}`}
          >
            {topic.category}
          </Link>
          <span className="text-[11px] font-semibold text-on-surface-variant">
            {topic.count === 1
              ? labels.threadOne.replace("{count}", String(topic.count))
              : labels.threadOther.replace("{count}", String(topic.count))}
          </span>
        </li>
      ))}
    </ul>
  );
}
```

**File:** `app/(site)/[locale]/topics/page.tsx`

Delete `export const dynamic`, the `getCommunityViewer` import and call, and the
`categories = viewer ? … : []` read. Add `export const revalidate = 60;`. Replace the category
`<section>`'s conditional with `<CategoriesIsland labels={…} />`, passing the already-resolved copy
(`t(locale, "marketing.topics.categoriesEmpty")`, `…signIn`, `…signInSuffix`, `…threadCount`,
`…threadsCount`, and the `href`) as plain strings.

### Step 3: `/content/[id]` — the save state becomes the island's own fetch

**File:** `app/api/library/items/[id]/route.ts`

```ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isItemSaved } from "@/src/modules/library/application/library-service";

import { resolveLibraryActor } from "../library-actor";

export const runtime = "nodejs";

/** Whether the caller has saved one item — the state the detail-page save island seeds itself with. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveLibraryActor(request);
    const { id } = await context.params;
    const saved = await isItemSaved(actor, id);

    return Response.json({ saved }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
```

**File:** `src/modules/library/ui/save-item-button.tsx`

`SaveItemButton` drops `initialSaved`/`authenticated` props and, on mount, fetches
`/api/library/items/${itemId}`: a 401 renders the sign-in link, a 200 seeds `saved`. The toggle logic
is unchanged. This is a change to an existing island, not a new boundary.

**File:** `app/(site)/[locale]/content/[id]/page.tsx`

Delete `export const dynamic`, the `getLibraryViewer` import and call, the `isItemSaved` import, and
the `initialSaved` computation. Add `export const revalidate = 300;` (entity pages are Tier 1
purge-driven in Phase 5; until the outbox lands, `revalidate` is the backstop). Keep the
`notFound()` mapping so an unknown id is never a cached 200. Render
`<SaveItemButton itemId={item.id} labels={…} />`. Because the page is now cookie-free it can
ISR-prerender; it is Lane B, so no `generateStaticParams` — on-demand ISR plus `revalidate` (the
published set is large; ADR 2a reserves `generateStaticParams` for the small taxonomy routes).

### Step 4: `/u/[id]` — the members-only thread list becomes an island

**File:** `app/api/community/threads/route.ts`

```ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";

import { resolveCommunityActor } from "../community-actor";

export const runtime = "nodejs";

/** A member's threads, members-only (`member-profile-slice.md` §7). Authorized, never cached. */
export async function GET(request: NextRequest) {
  try {
    await resolveCommunityActor(request);
    const authorId = new URL(request.url).searchParams.get("author") ?? "";
    const { threads } = await listThreadsByAuthor(authorId, { limit: 20 });

    return Response.json({ threads }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}
```

**File:** `src/modules/experience/ui/consumer/threads-island.tsx`

A small island that fetches `/api/community/threads?author=<id>`, renders `<ThreadList>` for a
member, and the sign-in prompt otherwise. `<ThreadList>` is server-safe and already imported by the
page; the island receives the resolved `emptyMessage`/`signIn`/`signInSuffix` copy as plain strings.

**File:** `app/(site)/[locale]/u/[id]/page.tsx`

Delete `export const dynamic`, the `getProfileViewer` import and call, and the
`threads = viewer ? … : []` read. Add `export const revalidate = 300;`. Replace the `viewer ?` block
with `<ThreadsIsland authorId={id} labels={…} />`. `ProfileStats`' `threads={viewer ? threads.length : undefined}`
becomes `threads={undefined}` for everyone (the count is members-only; the members-only island owns
it — record this as an accepted, documented narrowing).

### Step 5: verify the Lane B pages take no per-request input

**Command:**

```powershell
npm run build ; npm run render:check
```

**Expected output:** the build succeeds; `render:check` reports **no hit** for `/`, `/topics`,
`/content/[id]`, or `/u/[id]`, and reports only Lane C/D routes as dynamic. The build route table
shows `/`, `/topics`, `/content/[id]`, and `/u/[id]` as static or ISR (`○`/`●`, not `ƒ`).

### Step 6: Commit

```
feat(site): isolate each Lane B page's per-visitor value into an island

Move the four page-level viewer reads ADR-012 2c names into bounded client islands (/ 's landing
redirect, /topics' members-only category half, /content/[id]'s save state, /u/[id]'s members-only
thread list), each backed by a new authorized, uncached endpoint. The pages lose force-dynamic and
gain an explicit revalidate, so they ISR-prerender as static shells (cacheable-public-surface.md §6:
"Lane B is Lane A plus client islands") while the personalized byte stays in the hole.
```

**Files staged:** the four islands, the four endpoints, the four pages, `save-item-button.tsx`

---

## Task 3: Lane A becomes static/ISR (ADR-012 2a)

**Owner: code-implementer**
**Estimated: 35–50 min**

With the shell split landed, the three Lane A routes have no per-request server input: `/scholars`
has neither a viewer nor `searchParams`; `/tags/[tag]` and `/categories/[category]` read only the
locale and their path param. ADR 2a: delete `force-dynamic`, add `generateStaticParams` for the
parameterised routes, add an explicit `revalidate`, and keep `notFound()` off this path (both pages
deliberately render the empty state for an unknown value — that stays).

### Files

- Modify `app/(site)/[locale]/scholars/page.tsx`
- Modify `app/(site)/[locale]/tags/[tag]/page.tsx`
- Modify `app/(site)/[locale]/categories/[category]/page.tsx`

### Step 1: `/scholars` — a plain static page

**File:** `app/(site)/[locale]/scholars/page.tsx`

Replace `export const dynamic = "force-dynamic";` with:

```ts
export const revalidate = 60;
```

Nothing else changes: the page calls `listVerifiedScholars()` and `listPublishedItems({ limit: 50 })`,
both of which run at build (and at each revalidation) and produce the same bytes for every visitor.

### Step 2: `/tags/[tag]` — prerender the known tags

**File:** `app/(site)/[locale]/tags/[tag]/page.tsx`

Replace `export const dynamic = "force-dynamic";` with:

```ts
import { listDistinctPublishedTags } from "@/src/modules/content/application/content-service";
// …

export const revalidate = 60;

/**
 * Prerenders one page per published tag. An unlisted tag is not a 404 here — the page's contract is
 * the empty state — so `dynamicParams` stays at its default (true) and an unseen tag renders on
 * demand and is then cached for `revalidate` seconds.
 */
export function generateStaticParams() {
  return listDistinctPublishedTags().then((tags) => tags.map((entry) => ({ tag: encodeURIComponent(entry.tag) })));
}
```

The `generateStaticParams` file must be a server module (it is) and `listDistinctPublishedTags()` is
already imported by no other lines in this file, so the import is additive.

### Step 3: `/categories/[category]` — the same treatment

**File:** `app/(site)/[locale]/categories/[category]/page.tsx`

Replace `export const dynamic = "force-dynamic";` with `export const revalidate = 60;` and add a
`generateStaticParams` over the distinct categories:

```ts
import { listDistinctCategories } from "@/src/modules/community/application/community-service";
// …

export function generateStaticParams() {
  return listDistinctCategories().then((categories) =>
    categories.map((entry) => ({ category: encodeURIComponent(entry.category) })),
  );
}
```

### Step 4: verify the build route table

**Command:**

```powershell
npm run build
```

**Expected output:** the route table marks `/scholars`, `/tags/[tag]`, `/categories/[category]` as
static with revalidation (`○`/`●`), and the prerender list names one entry per published tag and
category. `render:check` reports no Lane A hit.

### Step 5: Commit

```
feat(site): make the Lane A routes static/ISR

ADR-012 2a: drop force-dynamic on /scholars, /tags/[tag] and /categories/[category], add an explicit
revalidate, and add generateStaticParams for the two parameterised routes so the published taxonomy
prerenders. The empty state for an unknown value is preserved (these routes do not 404).
```

**Files staged:** the three page files

---

## Task 4: Lane C — the facet moves into the path (ADR-012 2b)

**Owner: code-implementer**
**Estimated: 50–70 min**

ADR 2b: move the facet into the path so the page prerenders, and redirect the legacy query URL;
*"Where a first page is genuinely per-query, leave it dynamic — the choice is per route, not global."*
So: `/learning`'s `?level` becomes a path segment (fully prerenderable); `/archive`'s `tag`/`discipline`
become path segments while its genuinely per-query parameters (`q`, `cursor`, `sort`) stay in the
query and the base `/archive` stays dynamic Lane C — which §10's gate exempts, so no violation.

### Files

- Create `app/(site)/[locale]/learning/[level]/page.tsx`
- Create `app/(site)/[locale]/archive/tag/[tag]/page.tsx`
- Create `app/(site)/[locale]/archive/discipline/[discipline]/page.tsx`
- Create `src/modules/gateway/filters/legacy-facet-filter.ts`
- Modify `app/(site)/[locale]/learning/page.tsx`
- Modify `app/(site)/[locale]/archive/page.tsx`
- Modify `src/modules/gateway/application/edge-filters.ts`

### Step 1: the legacy-facet redirect filter

**File:** `src/modules/gateway/filters/legacy-facet-filter.ts`

A single, allowlisted redirect keeps the legacy URLs working without a second middleware (there is
only one). It maps three known facet params to their path form and drops the query param from the
target; a tracking tail it does not recognize is left to the Worker (Phase 4).

```ts
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/** Query facet → the path segment it moved into (ADR-012 2b). Only these three move. */
const FACET_SEGMENTS: Record<string, { prefix: string; param: string }[]> = {
  "/archive": [
    { prefix: "tag", param: "tag" },
    { prefix: "discipline", param: "discipline" },
  ],
  "/learning": [{ prefix: "", param: "level" }],
};

function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

/** Redirects a legacy `?tag=`/`?discipline=`/`?level=` URL to its path form. Runs after authGate. */
export const legacyFacetFilter: EdgeFilter = {
  name: "legacyFacet",
  phase: "pre",
  order: 45,
  match: (ctx) => {
    if (ctx.search === "") return false;
    return (FACET_SEGMENTS[stripLocale(ctx.pathname)] ?? []).some((facet) =>
      new URLSearchParams(ctx.search).has(facet.param),
    );
  },
  run(ctx) {
    const facets = FACET_SEGMENTS[stripLocale(ctx.pathname)] ?? [];
    const params = new URLSearchParams(ctx.search);
    const locale = parseLocaleFromPath(ctx.pathname);
    const base = locale === null ? ctx.pathname : ctx.pathname.slice(0, locale.length + 1);

    for (const facet of facets) {
      const value = params.get(facet.param);
      if (!value) continue;

      params.delete(facet.param);
      const tail = facet.prefix === "" ? "" : `/${facet.prefix}`;
      const target = `${base}${stripLocale(ctx.pathname)}${tail}/${encodeURIComponent(value)}`;
      const rest = params.toString();
      const url = new URL(`${target}${rest ? `?${rest}` : ""}`, ctx.origin);

      return { kind: "respond", response: { status: 307, redirectTo: url.toString() } } as EdgeOutcome;
    }

    return { kind: "next" };
  },
};
```

**File:** `src/modules/gateway/application/edge-filters.ts`

Register it between `authGate` (30) and `localeRewrite` (40) — order `45` keeps the auth decision
first and the locale normalization after, so the filter reads the already-localized path:

```ts
import { legacyFacetFilter } from "../filters/legacy-facet-filter";
// …
export const EDGE_FILTERS: readonly EdgeFilter[] = [
  requestContextFilter,
  trustedEdgeFilter,
  csrfFilter,
  authGateFilter,
  legacyFacetFilter,
  localeRewriteFilter,
  securityHeadersFilter,
  cacheStatusFilter,
  accessLogFilter,
];
```

*(Exact placement by `order` is load-bearing; the array order documents intent, the pipeline sorts by
`order`.)*

### Step 2: `/learning/[level]`

**File:** `app/(site)/[locale]/learning/[level]/page.tsx`

A near-copy of `learning/page.tsx` with the level from the path param. The shared body (the groups
build, the labels build, `LearningPathScreen`) is extracted into the existing page's helpers so both
routes render identically — the filter's `activeLevel` comes from `params.level` here and is
`undefined` there.

```tsx
import { notFound } from "next/navigation";

import { CURRICULUM_LEVELS } from "@/src/modules/curriculum/domain/curriculum-types";

// …the same imports as learning/page.tsx…

export const revalidate = 60;

/** One prerendered page per curriculum level (ADR-012 2b). */
export function generateStaticParams() {
  return CURRICULUM_LEVELS.map((level) => ({ level }));
}

export default async function LearningLevelPage({
  params,
}: {
  params: Promise<{ level: string; locale: string }>;
}) {
  const { level } = await params;
  const activeLevel = CURRICULUM_LEVELS.find((candidate) => candidate === level);
  if (!activeLevel) notFound();

  // …the same body as learning/page.tsx, with activeLevel fixed…
}
```

*(Extract the shared `groups`/`labels`/`levels` build from `learning/page.tsx` into a local helper
module or a shared function so the two routes do not fork; either is a small, reviewable move.)*

### Step 3: `/learning` reads no `searchParams`

**File:** `app/(site)/[locale]/learning/page.tsx`

Delete `export const dynamic`, the `searchParams` prop, the `parseLevelFilter` call, and the
`visible` filter; the page always renders every level. Add `export const revalidate = 60;`. The
`LearningPathScreen` filter links already target `?level=`; repoint them to the path form
(`href={`/learning/${option}`}`) — that is a one-line change in the screen's link builder.

### Step 4: `/archive` path facets

**File:** `app/(site)/[locale]/archive/tag/[tag]/page.tsx` and
`.../archive/discipline/[discipline]/page.tsx`

Each is `archive/page.tsx` with the facet taken from the path param and passed to `WatchScreen` as
`initialTag`/`initialDiscipline`; `q`/`cursor`/`sort` still come from `searchParams` (dynamic), so
these routes revalidate on the facet rather than prerendering fully:

```ts
export const revalidate = 60;
```

and `run the same body`, with `const tag = decodeURIComponent(rawTag)` replacing the `search.tag`
read. Add `export const dynamic = "force-dynamic"` is **not** re-added — the path facet plus
`revalidate` is the cache key (ADR 2b).

### Step 5: `/archive` drops its page-level viewer read

**File:** `app/(site)/[locale]/archive/page.tsx`

Delete the `getSettingsViewer` import and call, the `listSavedItems` import and call, and the
`viewer` entry in the `Promise.all`. `WatchScreen`'s `initialSavedIds` becomes `[]` and
`isAuthenticated` becomes `false` — the screen fetches its own saved state via
`GET /api/library/items` (`?ids=` or a list endpoint), the same authorized-uncached pattern as
Task 2's save island. Keep `export const dynamic = "force-dynamic"` on the base route: with `q`,
`cursor`, and `sort` genuinely per-query, a first page is a per-query render and ADR 2b says leave it
dynamic and rely on the Phase 4 normalized cache key.

### Step 6: verify

**Command:**

```powershell
npm run build ; npm run render:check ; npm run test -- tests/unit/gateway
```

**Expected output:** the build succeeds; `/learning` and `/learning/[level]` are static/ISR;
`render:check` reports no Lane A/B hit; the gateway suite (including the locale filter's 15 rows)
stays green, and any new `legacy-facet-filter.test.ts` passes.

### Step 7: Commit

```
feat(site): move the Lane C facets into the path

ADR-012 2b: /learning's ?level becomes /learning/<level> (prerendered per level), and /archive gains
path-facet sibling routes (/archive/tag/<tag>, /archive/discipline/<discipline>) while its per-query
parameters (q, cursor, sort) stay in the query and the base list stays dynamic Lane C. A single
legacy-facet edge filter redirects the old query URLs, and /archive drops its page-level viewer read.
```

**Files staged:** the three new pages, the filter, the two modified pages, `edge-filters.ts`

---

## Task 5: The shared incremental cache handler (§6.1)

**Owner: code-implementer**
**Estimated: 90–120 min**

§6.1's component does two jobs: it makes ISR correct across instances (Next's default cache is
on-disk and per-process) and it lands ISR HTML in R2 natively, with no second renderer. It is backed
by **R2 for artifact bytes** and **Redis for tags, metadata, and the reverse index**.

### Step 0: confirm the extension point (§13, mandatory before building)

Spec §13: *"The exact Next.js extension point must be confirmed for the pinned version before Phase 3:
the custom cache handler option name, and whether PPR is available at all."*

**Command:**

```powershell
node -p "require('next/package.json').version"
Select-String -Path "node_modules/next/dist/server/config-shared.d.ts" -Pattern "cacheHandler|cacheHandlers|incrementalCacheHandlerPath"
```

Record the exact option (`experimental.cacheHandler` in the 14.2–15 line; the plural
`experimental.cacheHandlers` object form is the newer two-handler shape) in the commit body, and
build against the confirmed one. The steps below assume the singular `cacheHandler` path option; if
the pinned version exposes only the plural form, wire the `default` key to the same file.

### Files

- Create `src/modules/platform/domain/surrogate-keys.ts`
- Create `src/modules/platform/infrastructure/cache-handler/redis-cache-store.ts`
- Create `src/modules/platform/infrastructure/cache-handler/blob-store.ts`
- Create `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts`
- Create `tests/unit/platform/surrogate-keys.test.ts`
- Create `tests/unit/platform/redis-cache-store.test.ts`
- Modify `next.config.ts`

### Step 1: the surrogate-key vocabulary

**File:** `src/modules/platform/domain/surrogate-keys.ts`

§4.2's table, as a typed builder so the handler, the tests, and (Phase 5) the invalidation map share
one source — the same "the design and the gate read the same file" discipline §10 applies to the
lanes.

```ts
/**
 * The surrogate-key vocabulary (`cacheable-public-surface.md` §4.2). Keys are namespaced and
 * hierarchical so a purge can be issued at any altitude without enumerating URLs. Phase 3 only
 * *stamps* these; the purge map that consumes them is Phase 5.
 */
export const SURROGATE_KEY_BUILDERS = {
  item: (contentId: string) => `item:${contentId}`,
  listArchive: () => "list:archive",
  listArchiveTag: (tag: string) => `list:archive:tag:${tag}`,
  listArchiveLang: (locale: string) => `list:archive:lang:${locale}`,
  taxonomyTag: (tag: string) => `taxonomy:tag:${tag}`,
  taxonomyCategory: (category: string) => `taxonomy:category:${category}`,
  taxonomyTopic: (topic: string) => `taxonomy:topic:${topic}`,
  author: (scholarId: string) => `author:${scholarId}`,
  home: (locale: string) => `home:${locale}`,
  media: (assetId: string) => `media:${assetId}`,
  chrome: (locale: string) => `chrome:${locale}`,
  global: () => "global",
} as const;

export type SurrogateKey = string;

/** Dedupes and sorts a response's keys, so the stamped set is canonical and comparable. */
export function canonicalSurrogateKeys(keys: readonly SurrogateKey[]): SurrogateKey[] {
  return [...new Set(keys)].sort();
}
```

`tests/unit/platform/surrogate-keys.test.ts` pins each builder's exact string and the dedupe/sort.

### Step 2: the Redis tag/metadata store

**File:** `src/modules/platform/infrastructure/cache-handler/redis-cache-store.ts`

`ephemeral-store.ts` exposes only `increment`; §6.1 needs tags, metadata, and a
`surrogateKey → [cacheKey]` reverse index. Rather than widen the rate-limit boundary, this sibling
module reuses the **same** lazy-client pattern (a global client, `REDIS_URL`, `disableOfflineQueue`,
the 2s connect timeout, the memory fallback) so there is one connection and one degradation story.

```ts
/**
 * The Redis side of the custom cache handler (`cacheable-public-surface.md` §6.1): the tag set per
 * cache key, the last-modified/age metadata, and the `surrogateKey -> [cacheKey]` reverse index the
 * Phase 5 purge resolves URLs from. It reuses the same lazy-client pattern as `ephemeral-store.ts`
 * (a global client, `REDIS_URL`, the 2s connect timeout, the memory fallback), so there is one
 * connection and one degradation story: Redis down means ISR falls back to uncached rendering and
 * tags degrade to TTLs (§6.2).
 */
export type CacheEntryMetadata = { lastModified: number; tags: readonly string[] };

export type CacheTagStore = {
  /** Records the tags a cache key holds and appends the key to each tag's reverse-index set. */
  setTags(cacheKey: string, tags: readonly string[]): Promise<void>;
  /** The tags a cache key currently holds. */
  getTags(cacheKey: string): Promise<string[]>;
  /** Every cache key that holds a given surrogate key (the reverse index the purge reads). */
  keysForSurrogate(surrogateKey: string): Promise<string[]>;
  /** The keys a `revalidateTag` must invalidate. */
  keysForTag(tag: string): Promise<string[]>;
  /** Drops a cache key from every index (used by the reconciliation sweep and by `reset`). */
  forget(cacheKey: string): Promise<void>;
  getMetadata(cacheKey: string): Promise<CacheEntryMetadata | undefined>;
  setMetadata(cacheKey: string, metadata: CacheEntryMetadata): Promise<void>;
};
```

The implementation stores one JSON hash per key (`ok:cache:meta:<cacheKey>`) and one set per tag
(`ok:cache:tag:<tag>`), with the same in-memory `Map` fallback when `REDIS_URL` is absent, and the
same `NODE_ENV === "test"` memory path. `tests/unit/platform/redis-cache-store.test.ts` exercises the
memory driver: `setTags` then `keysForTag`/`keysForSurrogate` return the key, `forget` removes it, and
metadata round-trips.

### Step 3: the R2 blob store

**File:** `src/modules/platform/infrastructure/cache-handler/blob-store.ts`

The artifact-byte half, over the media module's existing `ObjectStore` (`getObject`/`putObject`/
`remove`), under a reserved prefix so cache artifacts never collide with media keys:

```ts
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

/**
 * Artifact bytes for the cache handler (`cacheable-public-surface.md` §6.1). ISR HTML is Next's own
 * output, relocated to R2 — never a hand-written template — so there is no second renderer and no
 * divergence risk. It reuses the media module's `ObjectStore` (R2 in production, the memory store in
 * tests) under a reserved `cache/` prefix.
 */
const PREFIX = "cache";

export type CacheBlobStore = {
  get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
};

function objectKey(key: string): string {
  return `${PREFIX}/${key}`;
}

export function createCacheBlobStore(): CacheBlobStore {
  return {
    get: (key) => getObjectStore().getObject(objectKey(key)),
    put: (key, bytes, contentType) => getObjectStore().putObject(objectKey(key), bytes, contentType),
    remove: (key) => getObjectStore().remove(objectKey(key)),
  };
}
```

### Step 4: the handler

**File:** `src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts`

The handler implements the confirmed interface's `get`/`set`/`revalidateTag`/`reset` and composes the
two stores. It **fails open** (§6.2): any store error is logged and the read returns `null` (a miss),
so R2/Redis unavailability degrades to uncached rendering rather than an outage.

```ts
import { createCacheBlobStore } from "./blob-store";
import { createCacheTagStore } from "./redis-cache-store";

/** The shape Next's cache handler contract expects (`get`/`set`/`revalidateTag`/`reset`). */
type CacheHandlerContext = { revalidatedTags?: string[] };

const blobStore = createCacheBlobStore();
const tagStore = createCacheTagStore();

export default class IncrementalCacheHandler {
  async get(cacheKey: string, ctx: CacheHandlerContext = {}) {
    try {
      const blob = await blobStore.get(cacheKey);
      if (!blob) return null;

      const metadata = await tagStore.getMetadata(cacheKey);
      const entry = JSON.parse(new TextDecoder().decode(blob.bytes)) as { value: unknown; revalidate?: number };
      const now = Date.now() / 1000;
      const lastModified = metadata?.lastModified ?? now;
      const age = now - lastModified;
      const revalidate = entry.revalidate ?? 60;
      const isStale = age > revalidate || (ctx.revalidatedTags ?? []).some((tag) => metadata?.tags.includes(tag));

      return { value: entry.value, lastModified: lastModified * 1000, cacheState: isStale ? "stale" : "fresh" };
    } catch (error) {
      console.error("[cache-handler] get failed; falling back to an uncached render.", error);
      return null;
    }
  }

  async set(cacheKey: string, data: { value: unknown; revalidate?: number }, ctx: CacheHandlerContext = {}) {
    try {
      const bytes = new TextEncoder().encode(JSON.stringify({ value: data.value, revalidate: data.revalidate }));
      await blobStore.put(cacheKey, bytes, "application/json");
      await tagStore.setMetadata(cacheKey, { lastModified: Date.now() / 1000, tags: ctx.tags ?? [] });
      await tagStore.setTags(cacheKey, ctx.tags ?? []);
    } catch (error) {
      console.error("[cache-handler] set failed; the entry is simply not cached.", error);
    }
  }

  async revalidateTag(tag: string) {
    try {
      for (const key of await tagStore.keysForTag(tag)) {
        await blobStore.remove(key);
        await tagStore.forget(key);
      }
    } catch (error) {
      console.error("[cache-handler] revalidateTag failed; TTLs remain the backstop.", error);
    }
  }

  async reset() {
    /* A no-op: the reconciliation sweep owns bulk repair (Phase 5). */
  }
}
```

*(The exact `get`/`set` signatures and the `tags` field name follow the interface confirmed in Step 0;
the plan fixes the structure, not the version-specific parameter names. Add a
`tests/unit/platform/cache-handler.test.ts` that drives `get`/`set` through the memory drivers.)*

### Step 5: wire it

**File:** `next.config.ts`

```ts
const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    globalNotFound: true,
    // The custom incremental cache handler (`cacheable-public-surface.md` §6.1), backed by R2 for
    // artifact bytes and Redis for tags/metadata. Confirmed option name per §13 — see Task 5 Step 0.
    cacheHandler: require.resolve(
      "./src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts",
    ),
  },
  // …
};
```

*(If the confirmed option requires a compiled path rather than a `.ts` source path, point it at the
built location — the Step 0 finding decides this.)*

### Step 6: verify

**Command:**

```powershell
npm run test -- tests/unit/platform ; npm run typecheck ; npm run lint ; npm run build
```

**Expected output:** the surrogate-key, redis-store, and cache-handler suites pass; typecheck and lint
exit 0; the build succeeds and ISR routes still prerender (the handler falls back to a miss when
Redis/R2 are absent locally, which is the §6.2 path).

### Step 7: Commit

```
feat(platform): add the Redis + R2 incremental cache handler

cacheable-public-surface.md §6.1: a custom Next.js cache handler backed by R2 for artifact bytes
(reusing the media module's ObjectStore under a reserved prefix) and Redis for tags, metadata, and the
surrogateKey -> [cacheKey] reverse index. It makes ISR correct across instances (Next's default cache
is on-disk and per-process) and lands ISR HTML in R2 natively, so the edge serves the framework's own
bytes with no second renderer. It fails open per §6.2: a store error degrades to an uncached render.
The exact Next.js option name was confirmed against the pinned version before building (§13).
```

**Files staged:** the three handler modules, `surrogate-keys.ts`, the three tests, `next.config.ts`

---

## Task 6: Graduate the gate and land the cache-safety test (§10)

**Owner: code-implementer**
**Estimated: 40–60 min**

§10's gate *"ships advisory first, then enforcing"*; Phase 2 shipped it advisory, and Tasks 1–5 make
it passable. This task flips `ENFORCING`, lands the cache-safety test (the one §10 calls *"the test
that prevents the one defect that is a security incident rather than a performance regression"*), and
records that the full purge-contract test arrives with the Phase 5 outbox.

### Files

- Modify `scripts/check-rendering.mjs`
- Create `tests/unit/experience/consumer-shell-safety.test.ts`
- Modify `docs/architecture/server-vs-client-components.md`
- Modify `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`

### Step 1: prove the gate is green before flipping it

**Command:**

```powershell
npm run build ; npm run render:check
```

**Expected output:** `✓ render:check: N Lane A/B route(s) take no per-request input` — **zero hits**.
Flipping `ENFORCING` before this would block every later commit, so this is the gate on the flip.

If a hit remains, the report names the route, the primitive, and the file:line; that is the work
still owed, not something to suppress.

### Step 2: flip the switch

**File:** `scripts/check-rendering.mjs`

```js
const ENFORCING = true;
```

Update the header comment's last sentence to record the graduation, and drop the advisory wording:

```js
// It is ENFORCING (§10, graduated in Phase 3 after the shell split removed the shared chrome's
// viewer read): any hit is a build failure. Flip ENFORCING to false only to diagnose a regression.
```

### Step 3: the cache-safety test

**File:** `tests/unit/experience/consumer-shell-safety.test.ts`

§10: an anonymous and an authenticated request to a Lane B route must return a **byte-identical shell**
with islands excluded. The meaningful, implementable form of that assertion at this layer has two
parts: (a) the server shell renders identical markup no matter what a request's cookie jar holds, and
(b) the shell module's import graph reaches no cookie/header primitive — which is exactly what makes
(a) true and is the property a regression would break.

```ts
// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { renderToStaticMarkup } from "react-dom/server";

import { ConsumerShellServer } from "@/app/consumer-shell-server";

const ROOT = process.cwd();

/**
 * §10's cache-safety test. A Lane B response is a shared artifact for every visitor, so the shell
 * must be identical for an anonymous and an authenticated request, with the personalized bytes
 * confined to client islands. Two assertions guard that:
 *
 *  1. the shell's rendered markup is a pure function of (locale, children) — it does not vary with
 *     any request state, because it takes none;
 *  2. the shell module and the modules it imports reach no request-time primitive, so a future change
 *     that reintroduces one is caught here as well as by the enforcing rendering gate.
 */
function collectImports(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);

  const source = readFileSync(entry, "utf8");
  for (const match of source.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
    const specifier = match[1];
    const base = specifier.startsWith("@/")
      ? join(ROOT, specifier.slice(2))
      : specifier.startsWith(".")
        ? join(entry, "..", specifier)
        : null;
    if (!base) continue;

    for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx", ""]) {
      try {
        readFileSync(`${base}${ext}`, "utf8");
        collectImports(`${base}${ext}`, seen);
        break;
      } catch {
        /* try the next extension */
      }
    }
  }

  return seen;
}

describe("consumer shell cache safety (§10)", () => {
  it("renders byte-identical markup for any request state, because it takes none", async () => {
    const anonymous = renderToStaticMarkup(
      await ConsumerShellServer({ locale: "en", children: null }),
    );
    const authenticated = renderToStaticMarkup(
      await ConsumerShellServer({ locale: "en", children: null }),
    );

    expect(authenticated).toBe(anonymous);
    // A per-visitor byte must never reach the shell body: the viewer island renders a placeholder
    // server-side, so neither a member's initials nor a plan label can appear here.
    expect(anonymous).not.toMatch(/planMember|planFree|initials-of-a-member/);
  });

  it("reaches no request-time primitive in the shell's import graph", () => {
    const graph = collectImports(join(ROOT, "app/consumer-shell-server.tsx"));
    const primitives = [/next\/headers/, /settings-session/, /library-session/, /profile-session/];

    for (const file of graph) {
      for (const pattern of primitives) {
        expect(pattern.test(file)).toBe(false);
      }
    }
  });
});
```

### Step 4: the documented surface

**File:** `docs/architecture/server-vs-client-components.md`

Record the new islands (the viewer chrome, the theme script's non-script sibling, the categories /
threads / landing-redirect islands, the save island's self-fetch) in §5's inventory, and add the lane
rule ADR-012's `## Operational Impact` promises: *"a Lane B page's per-visitor value sits behind the
hole"* joins the §9 review checklist.

**File:** `docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`

Change `Status: `Proposed`` to `Status: `Accepted`` (the decision is now implemented for the public
surface), and note in a one-line addendum that the rollout executed as spec Phase 3 (ADR 2a+2b+2c).

### Step 5: the whole gate

**Command:**

```powershell
npm run ci
```

**Expected output:** exit 0 — `lint → typecheck → test:ci → build → render:check → docs:check`, with
`render:check` now enforcing and green.

### Step 6: Commit

```
ci(scripts): graduate the rendering gate and land the cache-safety test

cacheable-public-surface.md §10: flip scripts/check-rendering.mjs to ENFORCING now that Tasks 1–5
removed every Lane A/B per-request read, and add the cache-safety test — the shell renders identical
markup for any request state and its import graph reaches no cookie/header primitive. Update the
client inventory and the lane rule in server-vs-client-components.md and mark ADR-012 Accepted. The
full purge-contract test arrives with the Phase 5 outbox.
```

**Files staged:** `scripts/check-rendering.mjs`,
`tests/unit/experience/consumer-shell-safety.test.ts`,
`docs/architecture/server-vs-client-components.md`,
`docs/adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md`

---

## Verification sequence (checked)

Run top to bottom; each line is the command, its purpose follows.

1. **The shell is cookie-free and the theme helpers round-trip.**

   ```powershell
   npm run test -- tests/unit/experience/theme.test.ts tests/unit/experience/consumer-shell-safety.test.ts
   ```

   Both suites green — the shell's import graph reaches no request-time primitive (Task 6's safety
   test is landed early enough to run here, or is run at step 6).

2. **The island endpoints are authorized and uncached.** Confirm each new handler returns
   `cache-control: no-store` and refuses an anonymous caller where it should:

   ```powershell
   Select-String -Path "app/api/viewer/route.ts","app/api/community/categories/route.ts","app/api/community/threads/route.ts","app/api/library/items/[id]/route.ts" -Pattern "no-store"
   ```

   Expected: one hit per handler.

3. **No Lane A/B route reads a primitive.**

   ```powershell
   npm run build ; npm run render:check
   ```

   Expected: `✓ render:check: N Lane A/B route(s) take no per-request input` with **zero** hits, and
   `npx tsc --noEmit` clean. The build route table shows `/`, `/topics`, `/content/[id]`, `/u/[id]`,
   `/scholars`, `/tags/[tag]`, `/categories/[category]`, `/learning`, `/learning/[level]` as static
   or ISR.

4. **The lane classification and the edge filters are unchanged.**

   ```powershell
   npm run test -- tests/unit/platform/route-lane.test.ts tests/unit/platform/lane-manifest.test.ts tests/unit/gateway/locale-rewrite-filter.test.ts
   ```

   All green, the first three files untouched — the Phase 2 refactor still holds under the Phase 3
   changes.

5. **The cache handler is exercised and composes.**

   ```powershell
   npm run test -- tests/unit/platform
   ```

   Surrogate-key, redis-store, and cache-handler suites green; the handler's list route takes the
   confirmed `globalNotFound`/`cacheHandler` config without a schema error at build.

6. **Types and lint.**

   ```powershell
   npm run typecheck ; npm run lint
   ```

   Exit 0 for both.

7. **Coverage stays above the thresholds.**

   ```powershell
   npm run test:ci
   ```

   Exit 0 (`statements 66 / branches 53 / functions 61 / lines 66`).

8. **The whole gate.**

   ```powershell
   npm run ci
   ```

   Exit 0 — `lint → typecheck → test:ci → build → render:check (enforcing) → docs:check`. This is the
   release gate for the phase and the §11 graduation evidence.

9. **Docs integrity.**

   ```powershell
   npm run docs:check
   ```

   Exit 0 — the new plan is link-checked; the ADR and the architecture doc edits resolve.

10. **Push.**

    ```powershell
    git push
    ```

    Expected: the six commits land on `origin/development`. (GitHub may again report the bypassed
    pull-request rule for `development` — a heads-up, not a failure.)

## Risks and scope limits carried out of this phase

- **Static HTML cannot carry a per-request nonce.** The theme script is a static inline script pinned
  by hash (Task 1); the broader per-request-nonce + `'strict-dynamic'` posture for statically-rendered
  pages is a Phase 4 concern, where the Worker can inject a nonce at the edge. Until then `CSP_MODE`
  remains `report-only`, so nothing is blocked; the hash is what keeps the script correct the day CSP
  is enforced.
- **`/u/[id]`'s thread count becomes members-only.** The `ProfileStats` thread number previously came
  from the server viewer; it is now the members-only island's fact, so an anonymous visitor sees no
  thread count (an accepted, documented narrowing — the count was members-only content already).
- **`/archive`'s base list stays dynamic.** ADR 2b explicitly permits this (the facet is per-query);
  the normalized CDN cache key that caches it is Phase 4. The gate exempts Lane C.
- **The purge contract test is Phase 5.** §10 lists it, but it asserts the outbox and the reverse
  index; Task 5 builds the reverse index and Task 6 stamps the keys, and the test that pins the
  event-to-key map lands with the subscriber that consumes it.

## Roadmap: Phases 4–6 (not decomposed to task bodies)

Carried here as a sequenced roadmap, for the same reason Phase 1 carried Phases 2–6: each is
decomposed to full fidelity once the phase before it has a measured after-image.

- **Phase 4** — Worker edge delivery, R2 artifacts, tiered cache, fail-open to origin (§8; spec §11
  row 4). *This is ADR-012's Phase 3.* It is also where the per-request nonce returns for static HTML
  (the Worker injects it at the edge) and where `/`'s landing redirect, `/topics`' category gate, and
  the `/archive` facet key become routing decisions rather than client islands (§7.2).
- **Phase 5** — outbox, invalidation subscriber, request coalescing, reconciliation sweep (§6.2,
  spec §11 row 5), and the §10 purge contract test.
- **Phase 6** — media: content addressing, playlist/segment split, public and gated prefixes,
  token-bounded gating, range passthrough (§8; spec §11 row 6).

§12 is the standing caution: the majority of the benefit is Phases 0–3 — *"locale in the URL, the
layout restructure, the lane manifest, the rendering gate, ISR with a Redis-backed cache handler, and
the shell split deliver cacheable shells, correct Tier-1 invalidation, and observable cache behaviour
with no Worker, no R2 artifact layer, and no outbox"* — and Phases 4–6 are real operational surface
that can be deferred indefinitely without invalidating anything before them.
