# ADR-012: Adopt Locale-in-URL and a Two-Lane Cache Model for the Public Archive

- Status: `Accepted`
- Date: `2026-12-09`
- Owners: `Engineering Lead`
- Deciders: `Engineering Lead`, `Founding Product Team`
- Related Tickets: `Rendering-mode audit 2026-12-08 (public-route cacheability)`
- Supersedes:
- Superseded By:

## Context

A 2026-12-08 rendering-mode audit classified every route under `app/**`. The headline was
unambiguous: **there is not a single statically rendered page.** 100% of the application renders at
request time, in production exactly as in development, because the triggers are runtime APIs rather
than build-time choices.

Four independent request-time triggers are in play. They are listed in the order of how much of the
surface each one covers:

1. **The locale cookie, read in two layouts.** `app/layout.tsx` awaits `getLocale()` to emit
   `<html lang={locale}>`; `app/(site)/[locale]/layout.tsx` awaits it to build the failure-copy labels; and
   `app/i18n.ts`'s `getLocale()` calls `cookies()`. A `cookies()` read anywhere in a layout opts that
   layout's **entire segment** into request-time rendering, and dynamic children propagate dynamic-ness
   upward. One cookie read in the root layout therefore makes every route in the app dynamic by
   construction.
2. **The personalized consumer chrome.** `app/consumer-shell-server.tsx` calls
   `getSettingsViewer()` (which reads the access-token cookie in `app/settings-session.ts`) and
   `getLocale()`, then passes the viewer's name/initials/roles, the unread count, the membership plan
   label, and the theme into `OkkhorConsumerShell`. Every consumer-facing page in the archive renders
   through this wrapper, so the **chrome itself is personalized** and cannot be cached as written.
3. **Per-page optional viewers.** Individual pages resolve an optional viewer to vary a control:
   `app/(site)/[locale]/content/[id]/page.tsx` calls `getLibraryViewer()` for the Save/Saved state and the
   sign-in affordance; `app/(site)/[locale]/archive/[id]/page.tsx` calls `getSettingsViewer()` plus watch
   progress, playback access, and device allowance; `app/(site)/[locale]/topics/page.tsx` calls
   `getCommunityViewer()` to decide whether the members-only category half renders;
   `app/(site)/[locale]/page.tsx` calls `getSettingsViewer()` and redirects a signed-in visitor to `/home`;
   `app/(site)/[locale]/u/[id]/page.tsx` calls `getProfileViewer()`.
4. **`searchParams` in the list pages.** `app/(site)/[locale]/archive/page.tsx` reads `?tag`/`?cursor`;
   `app/(site)/[locale]/learning/page.tsx` reads `?level`; `app/(site)/[locale]/search/page.tsx` is query-driven by
   definition; `app/(site)/[locale]/community/page.tsx` reads `?sort`/`?saved`. Reading `searchParams` is an
   independent dynamic switch — it forces request-time rendering even when no cookie is involved.

The consequence is that the platform's largest and most anonymous surface — the archive — pays a full
server render with live database round-trips on every visit, and nothing is cacheable anywhere in the
stack: not at build time, not at the origin, and not at Cloudflare, because the response varies on
cookies the edge cannot read. The `export const dynamic = "force-dynamic"` declarations on 71 route
files (65 of them `(site)`/`(staff)` routes) are redundant confirmation of this, not the cause.

The locale mechanism itself is not a mistake. `bangla-localization-slice.md` §13.4 (O1) deliberately
chose a **request-scoped cookie** over a member preference to avoid a migration, and that choice is
correct for what it set out to do. What §13.4 did not consider is the *rendering-mode* side effect: a
cookie read in a layout is a dynamic-rendering trigger, so an i18n decision silently became an
application-wide performance decision. The same unexamined coupling, applied to the chrome, is why
the shell cannot be cached.

Product and infrastructure assumptions framing the decision:

- The platform targets low-bandwidth, low-end devices on modest hosting (`ADR-009`); origin work
  avoided is origin work not paid for.
- Cloudflare already fronts the origin via Caddy, so an edge cache exists — but only for responses
  that do not vary on an unreadable cookie.
- The archive's *content* is genuinely public; only entitlements, save state, watch progress, and the
  member identity in the chrome are per-visitor.

Timing: cheapest to fix now, before the locale-prefixed URLs, canonical tags, and `hreflang`
alternates are indexed in the wild.

## Decision

**Adopt locale-in-URL for the public archive, and split the public surface into a cacheable
anonymous shell and explicitly bounded personalized fragments.**

This is the standard production posture for a large read-mostly catalogue: the URL is the cache key;
the shell is shared; the personalized bytes are isolated behind a request-time hole rather than
poisoning the whole response.

Concretely:

- **Locale moves into the path.** A `[locale]` segment (`/en/…`, `/bn/…`) becomes part of the URL and
  therefore part of the HTTP cache key. The **root layout resolves the locale from the path
  parameter**, not from `cookies()`, so `<html lang>` stays correct without forcing the segment
  dynamic. `getLocale()` gains a parameter-based form; the cookie form remains for signed-in
  surfaces. Legacy unprefixed links keep working via an edge redirect/rewrite to the default locale.
- **The chrome is split.** `OkkhorConsumerShell` renders as part of the static shell. The
  viewer-dependent values it currently receives (`viewer`, `unreadCount`, `planLabel`) become a
  bounded fragment — a `Suspense` hole resolved at request time, or a small client island that fetches
  its own state — so the shell body is cacheable and the anchor/menu is personalized per visitor. The
  theme continues to be applied to `<html>` without a server round-trip.
- **Personalized values become holes, not page-level state.** A page that needs one per-visitor value
  (Save/Saved, watch progress, an entitlement badge, a sign-in affordance) keeps a cacheable shell and
  isolates that value in a hole. The page no longer reads cookies at its own level.
- **Query facets become part of the cache key.** List pages driven by `searchParams` either encode the
  facet in the **path** (`/en/archive/tag/<tag>`, `/en/learning/class-8`) so the page prerenders, or
  are deliberately left dynamic **and** cached at the CDN under a **normalized cache key** that
  includes only the parameters that change the representation and drops the rest. They are never
  cached under an unbounded query string.
- **Entitlement surfaces stay dynamic.** Anything whose response depends on the visitor's membership
  or device entitlement (`/archive/[id]` playback and progress, `/account/**`, `/scholar-os/**`,
  `/studio/**`, `/admin-console/**`, `/inbox`, `/library`, `/sessions/**`, the community surfaces)
  remains request-time rendered and is explicitly excluded from any cache rule.

This decision **applies to** the public read surface — the home landing, the archive list and detail
shells, content detail shells, topics, categories, tags, scholars, learning, and the statically
authored content pages.

This decision **does not apply to** the entitlement and identity surfaces listed above.
`force-dynamic` remains correct on them and is removed only where a route has genuinely become static.

It is **mandatory** for the public archive (that is the point of the ADR) and is **not temporary**:
it is the platform's rendering and caching posture for anonymous traffic. Only the exact membership of
each lane is expected to evolve, and Phase 0 pins it.

**Addendum (2026-12-11):** Accepted — the public-surface rollout executed as Phase 3 of
`cacheable-public-surface.md` §11, covering this ADR's rollout Phases 2a + 2b + 2c; the rendering gate
now enforces the lane rule.

**Addendum (2026-12-11, Phase 4):** Rollout complete. The edge cache rules (Phase 3) and the Worker
delivery layer (Phase 4) are both live, so `cacheable-public-surface.md` §11 rows 3 and 4 are closed:
the anonymous public surface is served from the edge out of an R2 artifact, and the Worker's
fail-open branch keeps origin as the answer for anything it does not cache. The rendering gate is
**enforcing** as of this phase, so `npm run render:check` fails a Lane A or B route that reads a
request-time primitive. The row-4 graduation evidence is the §9 load test (delegated to
[load-test-edge.mjs](../../scripts/load-test-edge.mjs)) plus the fail-open drill, both run in one pass
by [scripts/qa-edge.mjs](../../scripts/qa-edge.mjs) and recorded green (34/34 gates) in
[edge-qa-2026-12-11.json](../archive/edge-qa-2026-12-11.json); the metrics it checks are listed under
[Validation and Success Metrics](#validation-and-success-metrics).

**Addendum (2026-12-11, Phase 4 — cache-key scope):** The §4.1 normalized cache key exists **only in
the Worker**, not as a Cloudflare-layer rule. A Cloudflare custom cache key (the query-string
allowlist) is Enterprise-only — a Pro/Free zone rejects it with `400` *"not entitled to use the custom
cache key override"* — so the loader computes the key itself in `edge-cache-key.ts` and caches under
`caches.default`. The zone's Cloudflare-layer rules are therefore a host-scoped subset (a private-prefix
`cache: false` bypass plus parameter-order normalization); live verification shows the Worker runs on
every request (a fresh CSP nonce each time) and serves Lane A/B from its own cache, with `/account` and
`/topics/community` never cached. No Enterprise plan is required to operate this surface.

### Route classification (verified 2026-12-09)

| Route | Verified request-time triggers | Target lane |
| --- | --- | --- |
| `/scholars` | none (no viewer, no `searchParams`) | **A — static/ISR** |
| `/tags/[tag]` | locale cookie only | **A — static/ISR** |
| `/categories/[category]` | locale cookie only | **A — static/ISR** |
| static-content pages | locale cookie only | **A — static/ISR** |
| `/` (landing) | viewer (redirect to `/home`) + chrome | **B — shell + hole** |
| `/content/[id]` | `getLibraryViewer` + chrome | **B — shell + hole** |
| `/topics` | `getCommunityViewer` + chrome | **B — shell + hole** |
| `/u/[id]` | `getProfileViewer` + chrome | **B — shell + hole** |
| `/archive` | `searchParams` (`?tag`,`?cursor`) + viewer + chrome | **C — path facet or normalized key** |
| `/learning` | `searchParams` (`?level`) + locale | **C — path facet or normalized key** |
| `/search` | `searchParams` (by definition) | **D — dynamic** |
| `/archive/[id]` | viewer + watch progress + playback access + device | **D — dynamic** |
| `/community`, `/community/[id]` | viewer + `searchParams` | **D — dynamic** |
| `/account/**`, `/scholar-os/**`, `/studio/**`, `/admin-console/**`, `/inbox`, `/library`, `/sessions/**` | viewer / entitlement | **D — dynamic** |

The classification is per-route evidence, not a blanket claim; Phase 0 re-confirms it against the
build output before any rendering mode is changed.

### The production caching model

The rules below are what makes the lanes hold at the edge, and are the part a production catalogue
typically gets wrong second:

- **The URL is the cache key.** No public response varies on `Cookie`. `Vary` is left to
  `Accept-Encoding` (and whatever the CDN already keys on); `Vary: Cookie` is explicitly rejected.
- **Cache-key normalization.** Where a query string must remain (pagination cursors), the CDN is
  configured to key on the specific parameters that change the representation and to ignore tracking
  and ordering noise. This converts an unbounded key space into a small, cacheable one.
- **`s-maxage` plus `stale-while-revalidate`.** Public shells are served stale while revalidating in
  the background, which is what keeps a traffic spike or a crawler burst off the origin.
- **Purge on publish, not short TTLs.** Revalidation is driven by content events
  (`revalidateTag`/`revalidatePath` on publish/unpublish, plus a targeted Cloudflare purge) rather
  than a 30-second TTL that hides staleness by making the cache useless.
- **Prerender published content only, and 404 cleanly.** `generateStaticParams` enumerates the
  published set; a draft or unknown id returns `notFound()` and is never cached as a 404 body.
- **`hreflang` and canonical discipline.** Locale-in-URL requires a canonical URL plus
  `hreflang` alternates (`en`, `bn`, and `x-default`) and a locale-prefixed sitemap, or the two
  language trees compete for the same query.
- **No per-visitor byte in a cached shell.** The fragment boundary is the security boundary for the
  cache; a personalized value that leaks into the shell is a cross-visitor disclosure, not a bug.

## Decision Drivers

- **Performance and cacheability** — a public shell should be served from a cache, not re-rendered
  and re-queried per visitor.
- **Cost** — every cached hit is a database round-trip and an origin render that is not paid for.
- **Reliability** — a cacheable shell absorbs traffic spikes and crawler bursts without touching the
  database; a database incident degrades personalization, not the front door.
- **Simplicity** — the fix removes an accidental coupling (i18n and identity → app-wide rendering
  mode) and uses the CDN that already exists, rather than adding infrastructure.
- **SEO and correctness** — locale-in-URL gives each language a distinct, canonical, crawlable URL,
  which a cookie cannot express; `hreflang` makes the pair discoverable.
- **Developer experience** — a route that is provably static is visible in the build output; a
  dynamic one is now explained by a named trigger rather than an invisible transitive cookie read.
- **South Asian infrastructure reality** — precomputed, edge-served public content is the pattern
  that survives modest origin capacity and unreliable last-mile bandwidth.

## Options Considered

### Option A

- Description: Keep the cookie-only locale and the personalized shell, accept that the whole app
  renders at request time (the status quo); optionally trim the redundant `force-dynamic` directives.
- Pros:
  - zero structural change; no URL change; no SEO migration
  - the locale mechanism stays exactly as `bangla-localization-slice.md` §13.4 chose it
  - the viewer-dependent chrome stays trivially correct, with no fragment boundary to maintain
- Cons:
  - every anonymous archive hit stays a full SSR plus database round-trip, indefinitely
  - nothing is cacheable at build, origin, or edge, because the response varies on cookies
  - it bakes a per-visitor chrome into every public page, which forecloses caching even if the
    locale is later fixed on its own
  - trimming `force-dynamic` is cosmetic: the layout and shell cookie reads still force dynamic
  - the coupling (i18n and identity → app-wide rendering mode) stays undocumented and unowned

### Option B (chosen)

- Description: Move the locale into the URL for public routes; split the consumer chrome and every
  per-visitor value into bounded fragments behind the cacheable shell; encode query facets in the
  path (or key the CDN on a normalized query); prerender the anonymous lanes with ISR; keep
  entitlement surfaces dynamic; use an edge rewrite so unprefixed links continue to resolve.
- Pros:
  - public shells become statically generated and edge-cacheable; a cache hit never reaches the
    database
  - each language gets a distinct canonical, crawlable URL with `hreflang` alternates
  - the locale cookie and the session cookie keep doing their real jobs without being the cache key
    of public content
  - the per-visitor values that exist today (save state, unread badge, plan label, watch progress)
    are named and bounded rather than smeared across the page
  - the change is a re-pointing of existing helpers plus rendering-mode declarations — no new runtime
    dependency, no new service
  - legacy and external links survive via the edge rewrite
- Cons:
  - a URL change for public routes (mitigated by the rewrite, canonical tags, and `hreflang`)
  - the root layout must be restructured so the locale is in scope where `<html lang>` is emitted
  - every public page with a personalized value gains a fragment boundary to maintain, and a
    leak across that boundary is a caching incident rather than a visual bug
  - the lanes are a maintained discipline; a page placed in the wrong lane silently inherits the
    wrong cacheability
  - ISR adds a revalidation contract: publishing must invalidate the affected list and detail paths

### Option C

- Description: Keep the cookie-only locale and the personalized shell, but make the edge cache the
  responses anyway under `Vary: Cookie`.
- Pros:
  - no URL change; no layout restructure; no fragment boundary
  - the cache becomes technically legal
- Cons:
  - `Vary: Cookie` fragments the cache to a near-zero hit rate — most visitors carry a distinct
    cookie jar, so effectively every request is a miss
  - it caches the shell *including* the per-visitor chrome, which is precisely the cross-visitor
    disclosure the two-lane model exists to prevent
  - `searchParams`-driven pages remain uncacheable regardless, so the list lanes gain nothing
  - it addresses the symptom while leaving the coupling in place

## Why This Decision Was Chosen

Option B fixes the actual defect. The public archive is identical for every anonymous visitor, yet
its cache key is a set of cookies the edge cannot read and its chrome carries a member's name and
unread count. Both problems have the same shape — per-visitor data sitting where shared data belongs —
and both are solved the same way: put the locale in the URL, and put the per-visitor values behind a
bounded hole.

Option A leaves the platform paying origin cost for the rest of its life, and it cannot be improved by
trimming directives: the dynamic triggers are transitive cookie reads in a layout and a shell
component, not per-page choices. Option C is a cache that does not cache, and it would convert today's
correct-but-slow behavior into an incorrect one by serving member B a shell rendered for member A.

Option B also preserves what the localization slice got right. §13.4's cookie remains the mechanism
for signed-in personalization; only the *public* cache key changes, and only where a per-visitor locale
was never buying anything — an anonymous visitor sees the same archive in `en` or `bn`, and the
distinction belongs in the URL where it is also crawlable. The same seam (`getLocale()`) grows a
parameter-based form rather than being replaced, and the fragment boundary follows the existing
server/client rule in `server-vs-client-components.md` rather than inventing a new one.

Finally, the change is *measured*. A static public route is visible in the `next build` route table;
a cacheable response is visible as `Cache-Control: s-maxage=…`; a cache hit is visible as origin
request volume dropping. The success of this ADR is an artifact the build and the edge print, not an
assertion.

## Consequences

### Positive

- The anonymous archive renders at build time and revalidates, so a visitor or crawler hit is served
  from the edge without a database round-trip.
- Each language gets a distinct, canonical, crawlable URL with `hreflang` alternates — which the
  cookie mechanism could not provide.
- The two accidental couplings (i18n choice → app-wide rendering mode; chrome identity → every public
  page) are removed and replaced with an explicit, per-surface posture.
- Per-visitor values in the chrome and on detail pages are named and bounded, which makes them
  auditable — today they are indistinguishable from the anonymous shell.
- `force-dynamic` becomes removable on the genuinely static set, and a static route is verifiable in
  the build output rather than asserted.
- `getLocale()` becomes pure with respect to its input, which makes it trivially testable and removes
  a hidden request dependency from both layouts.

### Negative

- Public route URLs change to carry a locale prefix; internal links, canonical tags, `hreflang`,
  sitemap entries, and OG URLs must all be emitted in the prefixed form, and the edge rewrite must
  cover the unprefixed form for legacy and external links.
- The root layout must be restructured so the locale is in scope where `<html lang>` is emitted —
  `<html>` is only valid in the root layout, so the root layout must sit where the `[locale]`
  parameter is available.
- Every public page with a per-visitor value gains a fragment boundary; a value that crosses it
  incorrectly becomes a cache-poisoning incident rather than a cosmetic bug.
- ISR introduces a revalidation obligation: publishing or unpublishing must invalidate the affected
  list and detail paths, or the route must carry a short revalidate interval.
- The lane assignment is a maintained discipline; a new page placed in the wrong lane silently
  inherits the wrong cacheability.
- Two locale resolution paths (path parameter vs. cookie) coexist, so reviewers must know which one a
  given surface should use.
- The number of distinct rendering modes in the codebase rises from one (dynamic) to three
  (static/ISR, shell-plus-hole, dynamic), which is more to reason about even though each is simpler
  in isolation.

## Operational Impact

- **CI/CD:** No workflow change; the `ci` chain (`lint`, `typecheck`, `test:ci`, `build`,
  `docs:check`) still gates every change. The `build` step becomes an assertion surface: it now prints
  which routes are static and which are dynamic, so a regression to dynamic on a Lane A route is
  visible in CI logs rather than discovered in production.
- **Observability:** Cache hit ratio, origin request volume, and TTFB for the public set become the
  primary signals, alongside the existing health and metrics routes. A drop in cache hit ratio or a
  rise in origin requests becomes a first-class alert candidate.
- **Maintenance:** Publishing flows gain a revalidation step. Reviewers check three things on a new
  page: which lane it belongs to, that a Lane A page reads no `cookies()`/`headers()`/`searchParams`,
  and that a Lane B page's per-visitor value sits behind the hole.
- **Incident response:** A database incident degrades personalization but not the cached public front
  door — materially better than today, where the archive is down with the database. A suspected
  cache-poisoning incident has one seam to inspect: whether a per-visitor byte reached the shell.
- **Team workflows:** Lane assignment joins the route-placement checklist in
  `server-vs-client-components.md`, beside the existing server/client boundary check.

## Security and Compliance Impact

- **Data handling:** A cached public shell must contain no per-visitor or per-entitlement data. The
  fragment boundary enforces this; the entitlement surfaces stay dynamic and uncached.
- **Cache poisoning and cross-visitor disclosure:** Because the cache key is the URL (with `Vary`
  limited to encoding), a request cookie cannot poison a cached shell, and `Vary: Cookie` — which
  would still cache a personalized chrome — is rejected outright. The fragment boundary is the control
  that makes this safe, and it must be covered by a test.
- **Open-redirect risk:** The locale rewrite normalises to a known locale prefix; it must not echo an
  arbitrary host or path into the redirect target.
- **Access control:** Unchanged in principle. The middleware auth gate and the application-layer
  authorization of `ADR-011` remain authoritative; making a public page static must not bypass either,
  and cache rules must target public prefixes only so a private auth gate is never served from cache.
- **CSRF / cookies:** Unchanged. The CSRF and auth edge filters in the gateway pipeline are
  unaffected, and the locale cookie is not a credential.
- **Shared-device considerations:** A cached public shell is byte-identical for every device, so it
  cannot leak one visitor's view to another — the risk option C would have introduced.
- **Regional compliance:** No new data flow or storage; the change reduces transfer volume.

## Rollout Plan

Phased so each phase is independently shippable and reversible, and so no phase depends on behaviour
a later phase introduces.

1. **Phase 0 — Classify and baseline.** Re-confirm the route classification table above against the
   current `next build` route table, freeze each route's lane, and record a baseline (build output,
   TTFB for the public set, database queries per anonymous hit, current cache hit ratio). No code
   change.
2. **Phase 1 — Introduce the locale segment; change no rendering mode.** Add the `[locale]` path
   segment and make the **root layout** resolve the locale from the path parameter so `<html lang>` is
   correct, while `getLocale()` gains its parameter-based form. Extend the existing gateway edge
   pipeline (`src/modules/gateway/application/edge-filters.ts` — Next.js supports a single middleware,
   so this is a filter, not a second middleware) to redirect/rewrite an unprefixed path to the
   default-locale canonical URL. Emit locale-prefixed canonical tags, `hreflang` alternates
   (`en`/`bn`/`x-default`), sitemap entries, and OG URLs. **Every route stays dynamic in this phase** —
   the only observable change is the URL shape, and unprefixed links still resolve. `force-dynamic` is
   left in place to keep the phase behaviour-neutral.
3. **Phase 2a — Lane A: anonymous pages become static/ISR.** For the routes with no viewer and no
   `searchParams` (`/scholars`, `/tags/[tag]`, `/categories/[category]`, the static-content pages),
   remove the cookie dependency, delete the now-redundant `force-dynamic`, add `generateStaticParams`
   for the parameterised routes, add an explicit `revalidate` interval, and keep `notFound()` for
   unpublished ids so a 404 body is never prerendered.
4. **Phase 2b — Lane C: make the facet part of the cache key.** For `/archive` and `/learning`, move
   the facet into the path (`/en/archive/tag/<tag>`, `/en/learning/class-8`) with the legacy query URL
   redirected to it, so the page prerenders. Where a first page is genuinely per-query, leave it
   dynamic and rely on the Phase 3 normalized cache key instead — the choice is per route, not global.
5. **Phase 2c — Lane B: split the shell and isolate the holes.** Split `ConsumerShellServer` so the
   chrome renders as part of the cacheable shell and the viewer-dependent values (`viewer`,
   `unreadCount`, `planLabel`) resolve in a bounded fragment; apply the same treatment to each page's
   per-visitor value (`/`'s landing redirect, `/content/[id]`'s save state, `/topics`' members-only
   half, `/u/[id]`'s optional viewer). Confirm whether Partial Prerendering is available for the
   pinned Next.js version and use it where it is; otherwise use a client island that fetches its own
   state. This is the phase with the most review surface, and the only one where a mistake is a
   correctness bug rather than a missed optimization.
6. **Phase 3 — Edge cache rules.** ✅ **Complete (2026-12-11).** The rules are checked in as
   [cache-rules.json](../../infrastructure/cloudflare/cache-rules.json) and runbooked in
   [edge-cache-rules.md](../runbooks/edge-cache-rules.md). The per-lane TTLs come from the shared
   `edge-ttl.ts` (`LANE_EDGE_TTL`) that the origin, the custom cache handler, and the edge Worker all
   read — one source, so the TTL cannot diverge. The normalized cache key (`edge-cache-key.ts`) drops
   tracking parameters and keeps only the allowlisted facets; no `/account/**`, `/scholar-os/**`,
   `/admin-console/**`, or write path matches a rule. **Scope:** the Cloudflare-layer custom cache key
   is Enterprise-only, so the normalized key is enforced by the Worker (`caches.default`), not a zone
   rule; the applied zone rules are the host-scoped private-prefix bypass and parameter-order
   normalization (see the Phase 4 cache-key-scope addendum above).
7. **Phase 4 — Finishing the surface and the documentation.** ✅ **Complete (2026-12-11).** The
   statically authored content pages are fully static, and the living docs are updated:
   [bangla-localization-slice.md](../architecture/bangla-localization-slice.md) §13.4 (O1 — the
   public/private locale split, now closed for the public surface) and
   [server-vs-client-components.md](../architecture/server-vs-client-components.md) §9 (the lane
   column in the route-placement checklist). The delivery half of this phase — the
   [workers/page-edge/](../../workers/page-edge/) Worker serving the R2 artifact with a fail-open
   origin branch — shipped alongside; its **row-4 graduation evidence is met** (2026-12-11) by the §9
   load test *and* the fail-open drill, both run in one pass by
   [scripts/qa-edge.mjs](../../scripts/qa-edge.mjs) and recorded in
   [edge-qa-2026-12-11.json](../archive/edge-qa-2026-12-11.json) (see
   [Validation and Success Metrics](#validation-and-success-metrics)).

No feature flag is required for Phases 1 and 2: they are structural and land behind the full quality
gate, and Phase 1 is behaviour-neutral by construction. Phase 3 is a reversible CDN configuration
change and is the only phase that should be rolled out behind a toggle if traffic is significant.

## Validation and Success Metrics

- The `next build` route table reports every Lane A route as `○ (Static)` or revalidated, every Lane B
  route as a static shell with a dynamic hole, and the Lane D set as `ƒ (Dynamic)` — matching the
  Phase 0 classification, with no unexplained dynamic route.
- A `curl -I` against a Lane A route returns a cacheable `Cache-Control` (with `s-maxage` after
  Phase 3); a second request is served from the edge; the origin request count does not rise with
  request count.
- A Lane D route returns no cacheable `Cache-Control`, and no cache rule matches it.
- Locale correctness end to end: `<html lang>` matches the URL segment, canonical tags and the sitemap
  are prefixed, `hreflang` alternates resolve, and an unprefixed legacy URL reaches the default locale
  without a redirect loop.
- Fragment-boundary correctness: an anonymous visitor and a signed-in visitor receive the same cached
  shell bytes for a Lane B route, and the difference appears only in the hole. A regression test pins
  this, because it is the property that keeps the cache safe.
- Content freshness: publishing an item invalidates the affected list and detail paths, and the change
  is visible on the next request rather than after a TTL.
- TTFB for the public set at p75 improves against the Phase 0 baseline, and database queries per
  anonymous catalogue hit fall to zero on a cache hit.
- `npm run ci` (lint, typecheck, `test:ci`, build, `docs:check`) exits 0, and no existing integration or
  unit suite regresses.
- **Phase-4 graduation evidence.** ✅ **Met (2026-12-11).** `node scripts/load-test-edge.mjs --target
  <qa-url> --duration 60` drives the locale-prefixed public surface, records the §9 SLIs (edge hit
  ratio by lane and prefix, TTFB p50/p95, origin request rate) and prints the §9 SLO checks — including
  *"Lane A and B hit ratio at least 95%"* — compared against the Phase 0 baseline in
  [cache-baseline-2026-12-09.json](../archive/cache-baseline-2026-12-09.json). The companion
  **fail-open drill** is §11 row 4's second exit: remove the Worker route, `curl -I` a Lane A route,
  and confirm origin still serves it 200 — the site stays up with the Worker gone. Both exits run in
  one pass by [scripts/qa-edge.mjs](../../scripts/qa-edge.mjs); the green run is recorded in
  [edge-qa-2026-12-11.json](../archive/edge-qa-2026-12-11.json) — Lane A/B load SLO **100.0%**
  (`slo:lane-ab-hit-ratio`), the route-removal drill served by origin (`x-ok-cache: A; MISS`) with the
  Worker route detached and then restored (`drill:route-removal`), and the artifact-fault drill falling
  open to origin and restored (`drill:artifact-fault`) — **34/34 gates passed, 0 failed**.

## Rollback or Exit Strategy

- Each phase reverts independently. Phase 3 is a CDN rule deletion. Phase 2c is restoring the
  page-level viewer read and the monolithic shell. Phase 2b is restoring the query-driven list page.
  Phase 2a is restoring `force-dynamic`. Phase 1 is removing the rewrite and the canonical prefixes.
- Because Phase 1 is behaviour-neutral, a problem in Phase 2 can be rolled back to Phase 1 while the
  URL shape is kept or dropped independently of the rendering work.
- The cookie-based `getLocale()` is not deleted, so the pre-ADR locale behavior remains one small
  revert away.
- **Exit criteria (revisit this decision if any holds):** measured origin load is not materially
  reduced after Phase 3; or per-visitor content grows to the point that most of a public page is a
  hole, which would make the shell cache pointless and argue for a different model; or the product
  adopts a second locale mechanism (e.g. `Accept-Language` negotiation or a member locale preference)
  that changes what the cache key should be; or the lane assignment proves unmaintainable in review.

## References

- `docs/architecture/bangla-localization-slice.md` — §13.4 (O1), the cookie locale mechanism this ADR
  amends for public routes
- `docs/architecture/server-vs-client-components.md` — the placement rules the fragment boundary
  follows
- `docs/architecture/watch-catalog-slice.md` and `docs/architecture/topic-browse-slice.md` — the list
  and detail surfaces involved
- `docs/adr/ADR-002-adopt-nextjs-app-router.md` — the App Router and its rendering modes
- `docs/adr/ADR-005-adopt-redis-for-cache-and-ephemeral-state.md` — the caching posture this
  complements
- `docs/adr/ADR-009-adopt-phone-first-identity-and-icon-driven-nbu-ux.md` — the low-end-device,
  low-bandwidth users the cacheability serves
- `docs/adr/ADR-011-adopt-application-layer-authorization.md` — the authorization authority that must
  survive the static/private split
- `app/layout.tsx` — root layout; awaits `getLocale()`, forcing dynamic rendering and emitting
  `<html lang>`
- `app/(site)/[locale]/layout.tsx` — shell layout; the second locale cookie read
- `app/i18n.ts` — `getLocale()`, the single helper this decision re-points
- `app/consumer-shell-server.tsx` — the personalized chrome that must be split
- `app/settings-session.ts`, `app/library-session.ts`, `app/viewer-access.ts` — the optional-viewer
  helpers that read the session cookie
- `src/modules/experience/i18n/locale.ts` — `LOCALES`, `DEFAULT_LOCALE`, `LOCALE_COOKIE`
- `middleware.ts` and `src/modules/gateway/application/edge-filters.ts` — the single edge pipeline
  where the locale rewrite must live
- `scripts/check-docs.mjs` — the documentation gate this ADR must satisfy
