# Runbook: Edge cache rules and Tiered Cache

Phase 4 (cacheable public surface) puts Cloudflare's own cache in front of the page-edge Worker
([cacheable-public-surface.md](../architecture/cacheable-public-surface.md) §4.3, §8.5; decision
[ADR-012](../adr/ADR-012-adopt-locale-in-url-and-two-lane-cache-model.md) rollout item 3). The rules
that make Cloudflare key on the §4.1 normalized key, cap `Vary` at encoding, and never match a
private prefix are checked in as a document at
[infrastructure/cloudflare/cache-rules.json](../../infrastructure/cloudflare/cache-rules.json) so the
change is reviewable in a diff; this runbook applies it.

## The rule set

The checked-in document carries four requirements:

1. **Cache key** — host + path + the allowlisted facets (`tag`, `discipline`, `cursor`, `level`), so
   the edge keys on the same string the origin stamps.
2. **`s-maxage` plus `stale-while-revalidate`** — the per-lane TTLs the Worker emits from
   `edge-ttl.ts`.
3. **`Vary: Accept-Encoding`** only — never `Vary: Cookie`, so one cached object serves every
   cookieless visitor.
4. **A negative match for every private prefix** — `/_next`, `/admin`, `/admin-console`, `/api`,
   `/auth`, `/account`, `/scholar-os`, `/studio` — so no private path is ever cacheable.

## Apply the rules

- **Dashboard:** Cache → Cache Rules → create the rule from the expression and cache-key block in the
  checked-in JSON.
- **Rulesets API:** `PUT /zones/{zone_id}/rulesets/phases/http_request_cache_settings/entrypoint`
  with the cache rules, or `POST …/rulesets/{id}/rules` to add the single rule.

## Turn on Tiered Cache

Zone → Caching → Tiered Cache → set to **Smart Tiered Cache** (§8.5, the origin shield): a cold-cache
global event then costs one origin fetch rather than one per point of presence.

## Verify

- A Lane A route returns a cacheable `Cache-Control` with `s-maxage`:
  `curl -I https://qa.okkhor.io/ar/archive` → `Cache-Control: public, s-maxage=…`.
- A second request is an edge hit: `curl -I …` twice; the `cf-cache-status` moves `MISS` → `HIT`.
- A Lane D route matches no rule and returns no cacheable `Cache-Control`:
  `curl -I https://qa.okkhor.io/account` (and `/scholar-os/…`, `/admin-console/…`).

## Purge policy

Invalidation only reaches the keys the Phase-3 Redis reverse index holds: `revalidateTag` removes the
matching artifact; the targeted purge is issued for the same surrogate keys. The §10 purge-contract
test and the invalidation subscriber that extend this to the whole surface are Phase 5.

## Rollback

Delete the ruleset (or disable the rule). This is a reversible CDN change — ADR-012 — and the Worker
keeps serving from R2 regardless, so a revert never takes the site down.
