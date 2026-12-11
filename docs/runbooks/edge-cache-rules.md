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

The design carries four requirements. Only #4 (and the host scoping) is applied at the Cloudflare
layer; #1–#3 are satisfied by the Worker, because the Cloudflare-layer equivalents are Enterprise-only
or redundant:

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
   `/auth`, `/account`, `/scholar-os`, `/studio` — so no private path is ever cacheable. Applied as a
   single `cache: false` bypass rule, host-scoped to `okkhor.io`, `www.okkhor.io`, `qa.okkhor.io`.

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

## Purge policy

Invalidation only reaches the keys the Phase-3 Redis reverse index holds: `revalidateTag` removes the
matching artifact; the targeted purge is issued for the same surrogate keys. The §10 purge-contract
test and the invalidation subscriber that extend this to the whole surface are Phase 5.

## Rollback

Delete the ruleset (or disable the rule). This is a reversible CDN change — ADR-012 — and the Worker
keeps serving from R2 regardless, so a revert never takes the site down.
