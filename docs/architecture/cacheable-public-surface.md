# Cacheable Public Surface

- Status: `Proposed` design (not implemented)
- Date: `2026-12-09`
- Owners: `Engineering Lead`
- Decision record: [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md)
- Implementation plan (Phase 0): [2026-12-09-cacheable-public-surface-phase-0.md](../plans/2026-12-09-cacheable-public-surface-phase-0.md)
- Implementation plan (Phase 1): [2026-12-09-locale-in-url-phase-1.md](../plans/2026-12-09-locale-in-url-phase-1.md)
- Scope: the public read surface (HTML) and media delivery. The PostgreSQL read path is explicitly
  out of scope; a precomputed data layer is named as a possible later addition, not designed here.

## 1. Purpose

ADR-012 records the *decision* to move the locale into the URL and to separate a cacheable anonymous
shell from bounded personalized fragments. This document records the *architecture* that decision
implies: the cache-key and surrogate-key taxonomy, the invalidation contract, the lane model, the
media delivery model, the observability that makes the cache operable, the CI guardrails that keep
the lanes honest, and a phased rollout whose phases can be deferred without invalidating each other.

It is deliberately more ambitious than what should be built first. Section 12 names the subset that
delivers most of the benefit and the remainder that is genuinely deferrable.

## 2. Context

Three findings from the 2026-12-08 rendering audit and the 2026-12-09 exploration frame everything
below.

**2.1 Four independent request-time triggers, not one.** `getLocale()` in the shared i18n helper
reads `cookies()`, and it is awaited by both the root layout and the consumer layout, so every route
in the application renders at request time. The consumer chrome resolves the viewer and is therefore
personalized on every public page. Individual pages resolve optional viewers of their own. And the
list pages read `searchParams`, which forces dynamic rendering independently of any cookie.

**2.2 There is no cache layer to extend.** No `unstable_cache`, no `'use cache'`, no `revalidate`
export exists anywhere in `app/` or `src/`. Caching would be introduced for the first time, which is
an opportunity: a cache acquired accidentally accretes into scattered directives, whereas a cache
introduced deliberately can have a stated contract.

**2.3 Redis is not currently a cache.** It is a transport for cross-device pub/sub and a counter
store for rate limiting. It is the right home for a shared incremental cache and for the reverse
index this design needs, but nothing today should be read as "we already have a cache".

The pathology that motivates the work: because there is no key taxonomy and no invalidation
contract, a single member toggling language ends with `revalidatePath("/", "layout")` — one person's
preference purges the entire site.

## 3. The organizing principle

Every large read-mostly catalogue converges on the same shape, and it is not "choose a caching
layer":

> Fix the cache key and the invalidation contract as invariants. Let each layer choose its own
> caching mechanism behind that contract.

Layers are interchangeable; the contract is not. This design therefore invests first in a **key
taxonomy** (how a response is found, and how it is purged) and an **invalidation bus** (what changes
and who must hear about it), and only then in delivery mechanisms. A change in freshness policy
becomes an edit to one map, not an edit at every call site.

## 4. Invariants: cache key and surrogate keys

### 4.1 Cache key

`host + locale-prefixed path + allowlisted facet params`, plus content encoding. **Never a cookie.**

- The locale is always in the path, so each language has exactly one representation of a resource.
- Facets are per-route allowlists (`/archive`: `tag`, `cursor`; `/learning`: `level`), sorted before
  keying, with everything else dropped.
- Tracking noise (`utm_*`, `fbclid`, `gclid`, `ref`, `_gl`) is stripped in the edge Worker *before*
  keying, so a shared link carrying a tracking tail is a hit rather than a miss.
- Case, trailing slash, and parameter order are canonicalized so one resource has one key.
- The key is enforced by the **page-edge Worker** (`normalizeCacheKey` → `caches.default`), not by a
  Cloudflare cache rule: a zone-level *custom cache key* is Enterprise-only. On a Pro/Free zone the
  Cloudflare-layer rules are limited to a private-prefix bypass and parameter-order normalization; the
  Worker supplies the allowlist and tracking-noise stripping (ADR-012, Phase 4 cache-key-scope
  addendum).

### 4.2 Surrogate keys

Every response carries all applicable surrogate keys. They are namespaced and hierarchical so a purge
can be issued at any altitude without enumerating URLs.

| Key | Covers |
| --- | --- |
| `item:<contentId>` | the entity and its detail page |
| `list:archive` | the archive list, every cursor and page |
| `list:archive:tag:<tag>` | one facet of the archive list |
| `list:archive:lang:<locale>` | one locale of the archive list |
| `taxonomy:tag:<tag>` / `taxonomy:category:<cat>` / `taxonomy:topic:<topic>` | taxonomy pages |
| `author:<scholarId>` | a scholar's profile and their listings |
| `home:<locale>` | the landing page |
| `media:<assetId>` | an R2 media asset and its derivatives |
| `chrome:<locale>` | the shared shell fragment |
| `global` | escape hatch, deliberately rare |

A Bangla tag-facet archive page carries `list:archive`, `list:archive:tag:<tag>`,
`list:archive:lang:bn`, and `taxonomy:tag:<tag>`. One publish event therefore invalidates all four
altitudes without any component knowing which URLs exist.

### 4.3 Two purge mechanisms, one logical taxonomy

Cloudflare's `Cache-Tag` header and purge-by-tag are Enterprise-only. The taxonomy is kept as the
logical contract, and purge is implemented two ways according to what each lane actually is:

1. **Artifact lanes — purge by version pointer.** A cached shell is an object in R2; invalidation
   writes a new version and swaps a small pointer object. This is atomic, immediate, and requires no
   purge API at all. It is the reason the artifact lane is worth having.
2. **Origin-rendered lanes — `revalidateTag` plus a URL purge.** Invalidation calls Next's
   `revalidateTag` locally, and purges the concrete URLs at the edge, resolved from a reverse index
   (`surrogateKey -> [url]`) held in Redis and maintained by the same Worker that serves the pages.

If the plan later moves to Enterprise, the reverse index is deleted and the same header begins
driving native purge-by-tag. No redesign is required, and the taxonomy is the migration-free part.

## 5. The invalidation contract

### 5.1 The durability trap

Content mutations already have an event path: the platform's Redis pub/sub publisher, already used by
the notification producer. That is the right transport to reuse rather than adding a broker.

But **Redis pub/sub is fire-and-forget**. If the subscriber is restarting when a publish event fires,
the purge is lost, and under tiered freshness a lost Tier-1 purge means a wrong page until someone
notices. Pub/sub is a latency optimization, never the delivery guarantee.

The design is therefore **outbox + fanout + reconciliation**:

1. A content mutation writes a `cache_invalidation` row in the **same transaction** as the content
   change. This is a transactional outbox: there is no publish that can be lost.
2. A relay publishes pending rows to Redis for sub-second delivery.
3. The invalidation subscriber maps event to surrogate keys to purge actions. It is idempotent;
   replaying a purge is a no-op.
4. A **reconciliation sweep** runs on an interval, compares artifact pointers and `item:` cache state
   against published reality, and repairs drift. This is what makes the system operable rather than
   merely fast: without it, the failure mode is a silently wrong page.

### 5.2 The event to key map

Invalidation logic lives in exactly one table. The map states which keys an event *affects*; the tier
from section 5.3 decides the *action*, so a Tier-2 key that is affected is left to its interval
rather than purged:

| Event | Tier-1 purge, immediate | Tier-2 affected, interval-driven |
| --- | --- | --- |
| `content.published` | `item:<id>`, `author:<scholarId>` | `list:archive`, `taxonomy:*` (its tags), `home:<locale>` |
| `content.updated` | `item:<id>` | — |
| `content.unpublished` / `deleted` | `item:<id>`, `author:<id>` | `list:archive`, `taxonomy:*` (its tags) |
| `taxonomy.renamed` | — | `taxonomy:*`, `list:archive` |
| `scholar.verified` | `author:<id>` | `list:scholars` |
| `media.replaced` | `media:<assetId>` | — |

A consequence worth stating plainly: because a publish does not purge the list keys, the list a
visitor sees can lag a publish by up to the Tier-2 interval. That is the deliberate trade from
section 5.3, and it is why the interval is a product decision rather than a performance one.

### 5.3 Tiered freshness as a property of the map

Staleness tolerance differs by surface, so the contract differs by lane:

- **Tier 1, purge-driven:** entity pages (`item:*`, `author:*`). Purge on event; effectively no
  staleness window, because a corrected record must not stay wrong.
- **Tier 2, interval-driven:** list and taxonomy pages. Approximately 60s revalidate with
  stale-while-revalidate, and publishes deliberately **do not** purge these. A new item appearing in
  a list a minute late is harmless; a corrected detail page is not. This asymmetry is the reason for
  the tiers, and it is also what prevents a bulk import from firing hundreds of purges.
- **Tier 3, media:** content-addressed R2 objects. A replacement is a new key, so bytes are immutable
  and a replacement never requires a purge; takedown exposure is bounded by token lifetime instead
  (section 8.3).

**Coalescing.** Repeated invalidations of the *same* surrogate key within a short window collapse into
one action, and URL purges are batched per API call, because the purge endpoint is rate-limited and
accepts only a bounded URL list per request. Without this, saving a record ten times in succession
produces ten purges of the same page, and a taxonomy rename produces one purge request per indexed
URL.

### 5.4 Read-your-writes

The author's own surfaces — Studio, the admin console, any preview — are **Lane D and never cached**.
The author always sees ground truth in their own console, and the public URL converges within seconds
via Tier 1. This is preferable to an author-bypass cookie that defeats the cache for the very user
most likely to refresh repeatedly.

## 6. The lanes

The observation that collapses the problem: with the personalized values isolated, **Lane A and Lane B
are the same delivery mechanism**. Lane B is Lane A plus client islands.

| Lane | Mechanism | Cache posture | Origin touched |
| --- | --- | --- | --- |
| **A** — pure anonymous | Worker serves an R2 artifact | edge, long TTL plus SWR | no |
| **B** — shell and hole | the same artifact; per-visitor values via client islands calling authorized, uncached APIs | shell cached, islands never | only for island APIs |
| **C** — cursor-paginated lists | origin renders under ISR, the edge caches under a normalized key | short TTL plus SWR | on miss |
| **D** — dynamic | origin, dynamic rendering | `private, no-store`, excluded from every cache rule | always |
| **Media** | R2 plus the edge, content-addressed | immutable, or token-bounded when gated | on first PoP miss |

Lane C exists only because a cursor cannot be path-encoded into a stable cache key. Once the facets
of `/archive` and `/learning` move into the path, what remains is C; if cursor pagination is later
path-encoded too, C collapses into A. It is a transition lane with a stated endpoint.

Lane D contains the entitlement and identity surfaces: the archive title's playback and progress, the
account and security surfaces, Scholar OS, Studio, the admin console, the inbox, the library, the
session screens, community, search, and the write endpoints.

### 6.1 Shared substrate: a custom incremental cache handler

A custom Next.js incremental cache handler (the `cacheHandler` extension point in the 14/15 line;
confirm the exact option name for the pinned version before building) backed by **R2 for artifact
bytes** and **Redis for tags, metadata, and the reverse index**. This single component does two jobs:

- It makes ISR correct across instances. ISR's default on-disk cache is per-process, so it silently
  breaks the moment more than one Node process runs behind the proxy. This is the actual reason a
  dedicated cache tier is worth buying.
- It means ISR-generated HTML lands in R2 natively, so the edge Worker serves the same bytes the
  framework produced. There is **no second renderer and no divergence risk**: the artifact is Next's
  own output, relocated, never a hand-written template.

### 6.2 Degradation order

- **R2 unavailable** — the Worker proxies to origin. The edge layer is an optimization that fails
  open and can never be the availability bottleneck.
- **Redis unavailable** — Next falls back to uncached rendering and tags degrade to TTLs. The site
  stays up and correct but slow.
- **Purge lost** — the reconciliation sweep repairs it.
- **Stampede** — `stale-while-revalidate` at the edge, plus request coalescing in the Worker, so N
  concurrent misses produce one origin render rather than N.

## 7. Locale in the URL, and the shell split

### 7.1 Two root layouts

`<html>` is only valid in a root layout, and the root layout must know the locale, so the localized
surface needs its own root. Next supports multiple root layouts via route groups, which gives a clean
split:

- `app/(site)/[locale]/…` — its root layout resolves the locale from the **path parameter** and emits
  `<html lang>`. All public pages live here.
- `app/(staff)/…` — the admin console, auth, and other staff surfaces keep their own root layout and
  their existing cookie locale. They are Lane D, so the cookie costs nothing there.
- No `app/layout.tsx` exists; every route belongs to exactly one group. Unprefixed public paths are
  rewritten at the edge to the default locale.

### 7.2 Personalization by routing, not by rendering

The edge decides **which cached object to serve**; it never renders per visitor. On the landing page,
the Worker sees no session cookie and serves the cached anonymous artifact, or sees one and routes to
the dynamic application. Both branches return bytes rendered once for everyone. No per-visitor render
exists that could be cached incorrectly.

### 7.3 The chrome splits three ways

| Part | Mechanism |
| --- | --- |
| shell body (navigation, footer, search affordance) | cached artifact |
| avatar, initials, unread count, plan label | client island calling an authorized, uncached viewer endpoint |
| theme | a small inline script reading the theme cookie and setting the class before paint |

The theme case matters: a client island causes a flash of the wrong theme, and putting it in the shell
destroys cacheability. Reading one cookie in a blocking inline script is the only option satisfying
both, and it is what dark-mode-capable sites universally do.

### 7.4 Why islands rather than Partial Prerendering

PPR prerenders the static shell and streams the dynamic holes at request time. That reduces origin
render cost, but the **response still differs per visitor**, so the response as a whole remains
uncacheable at the CDN. Client islands keep the entire response byte-identical for every visitor,
which is what makes edge caching of Lane B possible at all. PPR remains an option for Lane C, where
the response is already origin-rendered; it is not the mechanism for Lane B.

### 7.5 Locale resolution

`getLocale()` gains a parameter-taking form, used by the `(site)` group. The cookie form is retained
only for `(staff)`. The locale switch action loses its site-wide `revalidatePath` entirely: the locale
is in the URL, so changing language is a navigation, not an invalidation.

## 8. Media and edge delivery

The HTML shells are kilobytes; the video is terabytes. This is where a growth-tier infrastructure
ceiling stops being optional.

### 8.1 Content-addressed immutability

Every transcoded asset is keyed by content hash. A re-transcode produces a new hash rather than
mutating an object, so segments are immutable and cache-forever. Bytes are never purged because they
never change.

### 8.2 Playlists and segments have different contracts

Segments are immutable and cached long. Playlists change as renditions are added, so they are
short-TTL or pointer-swapped. Long-caching a playlist that later changes is the classic
media-caching defect.

### 8.3 Gated bytes

Paid and scholar-only media must never be publicly cacheable. The design is **physical separation plus
token-bounded exposure**:

- `media/public/*` — cached at the edge, no token, for redistribution-allowed papers and public
  trailers.
- `media/gated/*` — bytes are still edge-cached, but the token is **excluded from the cache key** and
  is **validated at the edge on every request**, so a cached segment URL presented with an expired
  token is refused.

The consequence is the point: **the takedown window equals the token TTL, not the cache TTL.**
Takedown revokes the entitlement, tokens stop being minted, and cached bytes become inert within
minutes. No mass purge, no enumeration of thousands of segment URLs, no Enterprise plan. Physical
separation is the safety property: a misconfigured cache rule cannot reach gated bytes, because they
live behind a different prefix.

Entitlement itself is never cached. The playback access decision stays a per-request computation;
what is cached is bytes, gated by a token minted after that decision. The shell never carries the
verdict.

### 8.4 Byte range

HLS segments are discrete small files, so ranges matter less there, but the PDF assets do rely on
them. `Accept-Ranges` must survive the Worker untouched and the Worker must not normalize away the
`Range` header; turning a range request into a full-body fetch is an expensive and common edge defect.

### 8.5 Origin shield

Cloudflare Tiered Cache provides the shield cheaply: the first PoP to miss fetches from origin and the
remainder fetch from the upper tier, so a cold-cache global event costs one origin fetch rather than
one per PoP.

## 9. Observability and SLOs

A cache that cannot be observed cannot be operated, so instrumentation is **Phase 0, before any
behaviour change**, not a follow-up.

Every response carries an `x-ok-cache` header naming the lane, the cache status (`HIT`, `MISS`,
`STALE`, `REVALIDATED`, `BYPASS`), and the surrogate keys it holds. This turns "the site feels slow"
into "Lane B is bypassing on every request because the island URL varies".

**SLIs:** edge cache hit ratio by lane and prefix; origin request rate; TTFB p50 and p95;
publish-to-visible latency; purge success rate and lag; reconciliation drift count; island API p95;
media segment hit ratio; token validation failures; edge 5xx.

| SLO | Target |
| --- | --- |
| Lane A and B hit ratio | at least 95% |
| Tier-1 publish to visible, p95 | at most 10s |
| Tier-2 freshness, p95 | at most 90s |
| Media segment hit ratio | at least 95% |
| Island API, p95 | at most 150ms |

**Alerting** uses burn rate rather than single dips, and additionally pages on: purge failures, and
**sustained non-zero drift**, which is the one failure mode that silently serves wrong content. The
existing health and metrics endpoints are extended rather than a new pipeline being stood up.

## 10. Guardrails

The lane taxonomy fails the way every architecture document fails: reviewers forget. The lanes are
therefore a machine-checked declaration.

- **A lane manifest** maps route pattern to lane. The design and the gate read the same file.
- **A rendering gate** fails CI when a route declared Lane A or B references `cookies()`, `headers()`,
  `searchParams`, `noStore`, or `connection()`. It follows the precedent of the repository's existing
  documentation and environment-parity gates: architectural invariants belong in a script, not in a
  reviewer's memory. It ships advisory first, then enforcing, so it cannot block the work that makes
  it passable.
- **A cache-safety test** asserts that an anonymous and an authenticated request to a Lane B route
  return a **byte-identical shell** with islands excluded. This is the test that prevents the one
  defect that is a security incident rather than a performance regression.
- **A leak assertion** ensures no response carrying `Set-Cookie` or per-visitor data also carries a
  public cacheable `Cache-Control`.
- **A purge contract test** asserts that publishing an item queues exactly the surrogate keys the map
  declares and moves the artifact pointer, pinning the event-to-key table so it cannot drift from the
  code silently.

## 11. Phased rollout

Each phase is independently reversible, and each has a load test as its graduation gate. Advancing on
"it seems fine" is how cache architecture becomes an incident.

| Phase | Work | Graduation criterion |
| --- | --- | --- |
| **0** | Instrument: the cache header, the SLIs, a baseline capture. No behaviour change. | A baseline published for every public route |
| **1** | Locale in the URL, `hreflang`, canonical, sitemap, edge rewrite. Still fully dynamic. | Unprefixed URLs resolve; no redirect loops; `<html lang>` correct |
| **2** | Route-group restructure, two root layouts, lane manifest, rendering gate advisory | The build route table matches the manifest |
| **3** | Remove cookie dependencies lane by lane; ISR plus the custom cache handler (Redis and R2); shell split and islands; gate enforcing | Lane A and B hit ratio at least 95% single instance; safety test green |
| **4** | Worker edge delivery, R2 artifacts, tiered cache, fail-open to origin | Load test passes; killing the Worker leaves the site serving |
| **5** | Outbox, invalidation subscriber, coalescing, reconciliation sweep | Tier-1 publish-to-visible p95 at most 10s; injected purge loss self-heals |
| **6** | Media: content addressing, playlist and segment split, public and gated prefixes, token-bounded gating, range passthrough | Segment hit ratio at least 95%; gated bytes unreachable with an expired token |

## 12. Composition: what is deferrable

A large platform has a platform team to operate the Worker, the artifact store, the cache tier, the
outbox, and the reconciliation sweep. Okkhor has a small team and a single VPS, so the honest
statement is that **Phases 4 onwards are real operational surface** and should not be adopted without
that acknowledgement.

**The majority of the benefit lives in Phases 0 to 3.** Locale in the URL, the layout restructure, the
lane manifest, the rendering gate, ISR with a Redis-backed cache handler, and the shell split deliver
cacheable shells, correct Tier-1 invalidation, and observable cache behaviour with no Worker, no R2
artifact layer, and no outbox.

Phases 4 to 6 buy the remaining hit ratio and the media contract, and they are **sequenced so that
they can be deferred indefinitely without invalidating the earlier phases**. That deferability is the
real test of whether the architecture is well factored: the expensive parts are additive, not
load-bearing.

## 13. Risks and open questions

- **The cache-safety boundary is a correctness boundary.** A per-visitor byte that reaches a cached
  shell is a cross-visitor disclosure. The safety test in section 10 is the mitigation, and it is not
  optional.
- **Lane assignment is a maintained discipline.** A new page placed in the wrong lane silently
  inherits the wrong cacheability. The manifest plus the gate is the mitigation.
- **Two locale resolution paths coexist.** Reviewers must know whether a given surface should take the
  path parameter or the cookie.
- **The exact Next.js extension point must be confirmed** for the pinned version before Phase 3:
  the custom cache handler option name, and whether PPR is available at all.
- **The artifact lane assumes the publish pipeline can render through the framework.** This holds if
  the custom cache handler writes ISR output to R2 (section 6.1). If it were instead built as a
  separate template renderer, divergence risk returns and the lane should be dropped.
- **Tier-2 interval choice is a product judgement.** Sixty seconds is a starting position, not a
  measurement.

## 14. Relationship to existing decisions

- [ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md) is the decision record
  this document implements. Where they differ, the ADR governs the *decision* and this document
  governs the *mechanism*.
- `ADR-002`, server-first rendering, supplies the server/client boundary the fragment split follows.
- `ADR-005`, the Redis caching posture, is complemented: this design is the first real consumer of
  Redis as a store rather than a transport.
- `ADR-009`, phone-first identity and low-bandwidth users, is the reason cacheability is treated as a
  product requirement rather than an optimization.
- `ADR-011`, application-layer authorization, must survive the static/private split unchanged;
  entitlement surfaces stay dynamic precisely so authorization remains per-request.

## 15. References

- [bangla-localization-slice.md](bangla-localization-slice.md) — the cookie locale mechanism whose
  rendering-mode side effect this design addresses
- [server-vs-client-components.md](server-vs-client-components.md) — the boundary the island split
  follows
- [watch-catalog-slice.md](watch-catalog-slice.md) — the archive list and its server-side filtering
  and cursor pagination, the surface Lane C exists for
- [topic-browse-slice.md](topic-browse-slice.md) — the taxonomy pages classified into Lane A
- [media-ingestion-slice.md](media-ingestion-slice.md) — object storage and asset tagging, the basis
  for the media delivery model
- [system-overview.md](system-overview.md) — runtime topology and request lifecycle
- `app/i18n.ts`, `app/layout.tsx`, `app/(site)/[locale]/layout.tsx` — the locale reads that make every route
  dynamic
- `app/consumer-shell-server.tsx` — the personalized chrome that must be split
- `app/locale-actions.ts` — the site-wide `revalidatePath` that this design removes
- `app/settings-session.ts`, `app/library-session.ts`, `app/viewer-access.ts` — the optional-viewer
  helpers that read the session cookie
- `src/modules/gateway/application/edge-filters.ts` — the single middleware where the locale rewrite
  and cache-key normalization belong
- `src/modules/platform/infrastructure/redis-pubsub.ts` — the existing event transport the
  invalidation bus reuses
- `scripts/check-docs.mjs`, `scripts/check-env-parity.mjs` — the precedent for the rendering gate
