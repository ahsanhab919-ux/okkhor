# Runbook: Edge cache rules and Tiered Cache

Phase 4 (cacheable public surface) puts Cloudflare's own cache in front of the page-edge Worker
([cacheable-public-surface.md](../architecture/cacheable-public-surface.md) §4.3, §8.5; decision
[ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md) rollout item 3). The rules
are checked in as a document at
[infrastructure/cloudflare/cache-rules.json](../../infrastructure/cloudflare/cache-rules.json) so the
change is reviewable in a diff; this runbook applies it.

> **Read first — the normalized key is Enterprise-only at the Cloudflare layer.** The §4.1 cache key
> is a *custom cache key* (a query-string allowlist), which Cloudflare gates to Enterprise: a Pro/Free
> zone rejects it with `400` *"not entitled to use the custom cache key override"*. On Pro the key is
> **not** set here — the page-edge Worker computes the same normalized key itself
> (`edge-cache-key.ts`) and caches under `caches.default`, which is what actually serves the surface.
> This runbook therefore applies a host-scoped **subset** (private-prefix bypass + parameter-order
> normalization), not the literal `cache-rules.json` cache key.

## The rule set

The design carries five requirements. Only #4 and #5 (and the host scoping) are applied at the
Cloudflare layer; #1–#3 are satisfied by the Worker, because the Cloudflare-layer equivalents are
Enterprise-only or redundant:

1. **Cache key** — host + path + the allowlisted facets (`tag`, `discipline`, `cursor`, `level`).
   **Enterprise-only** as a Cloudflare custom cache key. Implemented instead by the Worker's
   `edge-cache-key.ts` (`normalizeCacheKey`), which drops `utm_*`/`fbclid`, allowlists the facets, and
   canonicalizes case, trailing slash and parameter order — a strict superset of the Cloudflare rule.
   The Pro subset applied here only normalizes parameter order (`cache_key.ignore_query_strings_order`).
2. **`s-maxage` plus `stale-while-revalidate`** — emitted by the Worker from `edge-ttl.ts`
   (`LANE_EDGE_TTL`); no Cloudflare-layer TTL is needed.
3. **`Vary: Accept-Encoding`** only — set by the Worker, never `Vary: Cookie`, so one cached object
   serves every cookieless visitor.
4. **A negative match for every private prefix** — `/_next`, `/admin`, `/admin-console`, `/api`,
   `/auth`, `/account`, `/scholar-os`, `/studio`, and the Worker's reserved `/__edge-artifact`
   namespace — so no private path is ever cacheable. Applied as a `cache: false` bypass rule,
   host-scoped to `okkhor.io`, `www.okkhor.io`, `qa.okkhor.io`.
5. **A negative match for every personalized request** (§7.2) — any `Cookie`, `RSC: 1`, or
   `Accept: text/x-component` — applied as a second `cache: false` bypass rule. `caches.default` and
   the zone cache are **one URL-keyed store**, so a request that merely *fails* to match the public
   rule would still *read* a cached anonymous object: the explicit bypass is what stops a cookie/RSC
   request being served the artifact (or an origin response being read back as an artifact HIT).

The host scoping is deliberate: it keeps the page rules from overlapping the pre-existing media rule.

## Apply the rules

- **Dashboard:** Cache → Cache Rules → create the rule from the expression and cache-key block in the
  checked-in JSON.
- **Rulesets API:** `POST /zones/{zone_id}/rulesets/{id}/rules` to append a rule to the existing
  `http_request_cache_settings` entrypoint without touching the others (preferred). A `PUT` on
  `…/phases/http_request_cache_settings/entrypoint` replaces **all** rules, so it drops the media rule
  unless the full set is sent.
- **Setting a custom cache key fails on Pro/Free** with `400` *"not entitled to use the custom cache
  key override"* (pointer `/rules/…/custom_key`). That is the Enterprise gate; apply the host-scoped
  subset above instead.

## Turn on Tiered Cache

Zone → Caching → Tiered Cache → set to **Smart Tiered Cache** (§8.5, the origin shield): a cold-cache
global event then costs one origin fetch rather than one per point of presence.

## Verify

- A Lane A/B route returns a cacheable `Cache-Control` with `s-maxage` and is served from the Worker's
  cache: `curl -I https://okkhor.io/en` → `x-ok-cache: B; HIT`,
  `Cache-Control: public, max-age=…, s-maxage=…, stale-while-revalidate=…`, `Vary: Accept-Encoding`.
- The Worker runs on **every** request, so it can inject the per-request CSP nonce and route on the
  session cookie: fetching the page twice returns a **different** `nonce=` each time. A repeated nonce
  would mean a front-layer cache is serving the page and must be investigated.
- A Lane D route is never cached: `curl -I https://okkhor.io/account` →
  `Cache-Control: private, no-cache, no-store` and `x-ok-cache: D; BYPASS` (same for `/scholar-os/…`,
  `/admin-console/…`, and `/topics/community`).
- The whole surface is checked in one pass by `scripts/qa-edge.mjs`:

  ```powershell
  npm run qa:edge -- --target https://qa.okkhor.io --prod-spotcheck https://okkhor.io --drill
  ```

  It runs the lane matrix, the artifact HIT/MISS transition, the cache-key normalization, the
  cache-safety and private/no-store assertions, the **§7.2 cache-variant isolation** gate, the nonce
  freshness, the fail-open drill, and the load SLO; it writes `docs/archive/edge-qa-<date>.json` and
  exits non-zero on any gate failure. It is read-only except the drill, which always restores the
  route it removes in the same run. The `--drill` flag is required for the fail-open drill: it removes
  the QA Worker route and then the artifact-fault path, and restores both. The latest green pass is
  [edge-qa-2026-12-11.json](../archive/edge-qa-2026-12-11.json) — **31/31 gates, 0 failed** (run
  without `--drill`).

## Known incident: a `HEAD` request poisons the artifact cache (2026-12-11)

The first full QA pass found cacheable routes (`/en`, `/en/topics`) serving a **zero-length `200`
with `x-ok-cache: HIT`** — an empty page hidden behind a hit and a TTL, worse than a miss. Root
cause: the Worker accepts `HEAD`, built the artifact response with a **null body for that method**,
and then cached it under the **GET** cache key, so one `HEAD` left every later `GET` an empty `HIT`
until the entry aged out. Reproduce against two fresh, allowlisted keys:

```powershell
curl.exe -sS -o NUL -w "control %{size_download}`n" "https://qa.okkhor.io/en/learning?level=qaA"
curl.exe -sS -I -o NUL                                   "https://qa.okkhor.io/en/learning?level=qaB"
curl.exe -sS -o NUL -w "poisoned %{size_download}`n" "https://qa.okkhor.io/en/learning?level=qaB"
```

The fix is in the Worker: the artifact response always carries its body (`artifact.ts`), and a `HEAD`
reply is stripped **after** the cache write (`index.ts`). The harness gate `safety:head-does-not-poison`
guards the regression.

**Remediation (2026-12-11): deployed and purged.** The fixed Worker is deployed to both deployments
(`okkhor-page-edge-qa`, `okkhor-page-edge`) and the front-layer copies are purged. The Cloudflare
credentials live in **Doppler**, not the local env — `okkhor/dev` holds `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` (`okkhor/prd` additionally holds `CLOUDFLARE_ZONE_ID`) — so every Cloudflare
command runs through `doppler run`, which supplies the `CLOUDFLARE_API_TOKEN` both CLIs read:

```powershell
# From the repo root — the cf commands run inside workers/page-edge via `npm --prefix`.
npm run edge:dev              # cf dev (local Worker)
npm run edge:build            # cf build
npm run edge:typecheck        # tsc --noEmit for the Worker
npm run edge:deploy:qa        # doppler dev -> cf deploy --mode qa   (QA routes only)
npm run edge:deploy:prod      # doppler dev -> cf deploy            (production routes)
npm run edge:status           # wrangler deployments status --name okkhor-page-edge

# Equivalent raw form (what the aliases expand to):
cd workers/page-edge
doppler run --project okkhor --config dev -- npx cf deploy [--mode qa]
# purge a host's front-layer copies (prefix purge; "-z okkhor.io" resolves the zone)
doppler run --project okkhor --config dev -- npx cf cache purge -z okkhor.io --force --body '{"prefixes":["qa.okkhor.io/"]}'
```

The `cf` CLI (`workers/page-edge` devDependency) needs a one-time login before a local `cf dev` or
`cf deploy` outside Doppler: `doppler run --project okkhor --config dev -- npx cf login` (or
`wrangler login`), since the token lives in Doppler rather than the local env.

`cf whoami` and `wrangler deployments status --name okkhor-page-edge[-qa]` confirm the auth and the
live version. `caches.default` entries cannot be purged through the API; an entry written before the
deploy expires after the lane's `s-maxage` (≤ 1 h for Lane B) and is then re-filled from R2 with the
body.

## Known incident: cache variants contaminate one shared store (2026-12-11)

The second full QA pass proved that a session-cookie or RSC request to a warm cacheable route was
answered with the **anonymous artifact** — and that an origin response could be read back as an
artifact HIT. Root cause: `caches.default` (the Worker's Cache API) and Cloudflare's zone cache are
**one URL-keyed store**, and the zone's `cache:true` rule fills it from any cacheable `fetch()`
subrequest. The Worker keyed its artifact by the request URL, so the artifact it *wrote* and the
origin response it *fetched* landed in the same slot, and each variant was served the other's bytes —
defeating §7.2 (personalization by routing). The `HEAD`-poisoning incident above is the same class of
defect.

The fix has two halves:

- **Worker** (`workers/page-edge/src/index.ts`): the artifact is stored under the reserved
  `/__edge-artifact/<path>` namespace (no route serves it; the zone bypass excludes it), so it can
  never collide with an origin passthrough; and the origin passthrough for a cookie/RSC request is
  forced to `Cache-Control: private, no-store`, so it can never enter the shared cache.
- **Zone** (`cache-rules.json`): a `cache:false` bypass for every personalized request (Cookie / RSC /
  `Accept: text/x-component`), plus the reserved namespace added to the private-prefix bypass and
  excluded from the `cache:true` rule.

Reproduce on a warm lane-A route (`cookie` and `rsc` must read `private, no-store` and never the
artifact's `s-maxage`):

```powershell
curl.exe -sS -D - -o NUL                                   "https://qa.okkhor.io/en/scholars" # anon: x-ok-cache … HIT
curl.exe -sS -D - -o NUL -H "Cookie: okkhor_access=x"      "https://qa.okkhor.io/en/scholars" # private, no-store
curl.exe -sS -D - -o NUL -H "RSC: 1" -H "Accept: text/x-component" "https://qa.okkhor.io/en/scholars" # text/x-component
```

The harness gates `variants:cookie-routed-not-artifact`, `variants:rsc-routed-not-artifact`,
`variants:document-never-flight-payload`, and `variants:anonymous-slot-intact` guard the regression.
**Resolved on production (2026-12-11).** The corrected Worker (version `83ccffbc-2fd2-4d7b-88df-85f14e72271e`)
was deployed to production, the `okkhor.io` zone prefix was purged, and the same harness passed
**31/31 gates, 0 failed** against `https://okkhor.io` (cookie/RSC both answer `private, no-store`; RSC
returns `text/x-component` at **200**, not a 500). Production now honours §7.2; the narrowed zone rules
were already live there and benign.

## Purge policy

Invalidation only reaches the keys the Phase-3 Redis reverse index holds: `revalidateTag` removes the
matching artifact; the targeted purge is issued for the same surrogate keys. The §10 purge-contract
test and the invalidation subscriber that extend this to the whole surface are Phase 5.

## Rollback

Delete the ruleset (or disable the rule). This is a reversible CDN change — ADR-012 — and the Worker
keeps serving from R2 regardless, so a revert never takes the site down.
