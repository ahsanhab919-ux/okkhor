# QA Page-Edge 1101 Diagnostics and Fail-Open Design

## Context

The public-route rendering fix is deployed to QA and the expected HTML delivery objects now exist in `okkhor-media-qa`. Requests for some artifact-backed routes still return Cloudflare error 1101 without `x-ok-cache`; other routes fall back to the origin and return 200. The QA Worker configuration currently omits observability, so its live tail does not reveal the exception. The artifact-delivery path also allows cache and R2 exceptions to escape the Worker, contrary to the documented fail-open behavior.

The QA logs identified an immutable-header exception in the cache/nonce response path. After fixing it, artifact-backed routes began returning edge HITs. A separate check found that `normalizeCacheKey("/en")` produces `/en/`, while the root artifact is stored as `cache/delivery/en`; this leaves the homepage on origin and would prevent the Phase-4 Lane A/B hit-ratio SLO from passing.

The subsequent Phase-4 load test found that `/content/[id]` and `/u/[id]` are declared Lane B but return `private, no-store`, with no delivery artifacts. Both pages have `revalidate = 300` and render only public projections on the server; per-viewer data stays in client islands. Unlike existing ISR routes with dynamic segments, neither route exports `generateStaticParams`. The build must continue to work without a database connection.

## Goals

- Capture enough QA Worker telemetry to identify the failing operation.
- Keep QA available when edge-cache or artifact delivery operations fail by falling back to the original request at the origin.
- Canonicalize locale-only root paths such as `/en` and `/bn` to match their stored artifact keys.
- Enable on-demand ISR for public content and profile detail routes without querying the database during build.
- Keep private or personalized responses out of shared caches; only treat these routes as cacheable after QA confirms the origin emits cacheable responses.
- Keep production observability and behavior unchanged in this change.
- Avoid logging cookies, query strings, request headers, raw error messages, or id-bearing path segments.

## Design

In `workers/page-edge/cloudflare.config.ts`, enable Worker logs only for the `qa` mode, with full request sampling while the delivery flow is being validated. Do not change production logging settings.

In the QA Worker request path, keep lane classification, personalized routing, redirects, and intentional origin routing as they are. Guard the edge cache lookup, R2 artifact lookup, artifact response construction, and nonce transformation. If one of those operations throws, emit a structured error containing only the route family (the locale and section — `/en/content/brief-1` becomes `/en/content`, so content and member ids never reach the log), the lane, and the error's class name, then call `fetch(request)` once with the original request. Do not log the raw pathname, the raw error message, or request secrets. Do not catch errors from that origin fetch.

Handle asynchronous `cache.put()` rejection separately: log it without changing the successful artifact response or making cache population a prerequisite for serving the page.

In `src/modules/platform/domain/edge-cache-key.ts`, canonicalize a locale-only path as `/${locale}` without a trailing slash. Keep all other path, facet, and locale behavior unchanged. Add a regression test proving `/en` and `/en/` normalize to the same key used by the root delivery artifact.

For `/content/[id]` and `/u/[id]`, export an empty `generateStaticParams()` and retain the existing `revalidate = 300` and default `dynamicParams = true`. This lets Next.js 15.5.29 render and cache each public detail path on demand instead of requiring a build-time database read. Do not add `force-static`, change the lane manifest, or strip `private, no-store` in the Worker. If the origin still marks either response private or no-store, leave that route uncached and stop the SLO run for that route.

## Verification

- Type-check and build the page-edge Worker against the installed Cloudflare config types.
- Exercise the exception path with a Worker-level test or the project's available local harness; verify the origin fallback returns its status/body and the error is logged without request secrets, raw error messages, or id-bearing path segments.
- Verify locale-root normalization with a unit test.
- Verify `npm run build` succeeds without a database and includes no pre-generated IDs for the detail routes.
- Deploy only in QA, confirm artifact-backed routes return 200 and transition from MISS to HIT without Cloudflare 1101, and inspect QA Worker logs for unexpected cache/R2 errors.
- For valid published content and public-profile IDs, verify the origin no longer returns `private, no-store`, the first request can create an artifact, and the next request is an edge HIT. Preserve personalized islands and confirm no user-specific values enter the cached HTML.
- Re-run the Phase-4 load test after the edge path is healthy. Do not run the fail-open route-removal drill or change production as part of this diagnostic change.

### Result (2026-12-11, QA only)

- `npm run build` succeeds with no database env; the build manifest lists `/content/[id]` and `/u/[id]` as `dynamicRoutes … { fallback: null }` (blocking static), matching `/tags`, `/categories`, and `/learning`, with no pre-generated ids.
- QA deploy of `bc3a7bd` (job `deploy-qa`; production untouched, "Hold Prod"). Both detail routes now return `public, s-maxage=…` at origin and reach edge HIT: `/en/content/demo` MISS→MISS→HIT, `/en/u/demo` MISS×3→HIT.
- Phase-4 load test (60s, concurrency 8, 10 routes): 6084 served / 608 redirect / 0 failed. Lane A 99.6%, Lane B 99.8%, Lane C 49.8%, Lane D 0.0%. **SLO Lane A and B hit ratio ≥ 95% → 99.8% PASS.** TTFB p50 22ms / p95 288ms; origin request rate 22.4%. Report: `docs/archive/edge-load-test-2026-12-11.json`.

### Follow-up (2026-12-11): the deferred fail-open drill has run

The route-removal drill this change deferred (so the diagnostic stayed QA-only and read-only) has since
been executed by the edge-surface QA harness,
[scripts/qa-edge.mjs](../../../scripts/qa-edge.mjs). It warms `/en/scholars`, removes the QA Worker
route, confirms the origin still serves the probe `200` with the Worker gone
(`x-ok-cache: A; MISS`), and restores the route in the same run (`drill:route-removal`). A companion
artifact-fault drill (`drill:artifact-fault`, driven by the `qa-fault` deploy mode) forces the edge
artifact read to throw and confirms the origin fallback answers the request, then redeploys the healthy
Worker. Both gates passed in the full pass — **34/34 gates, 0 failed** — recorded in
[edge-qa-2026-12-11.json](../../archive/edge-qa-2026-12-11.json).

## Boundaries

This change does not alter the page artifact key format, locale handling beyond removing the trailing slash from locale-only roots, lane classification, the 300-second detail-route revalidation interval, R2 contents directly, or production deployment configuration. The Worker must never override an origin `private` or `no-store` directive.
