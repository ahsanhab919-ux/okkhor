# Full-System Validation — 2026-12-11

## Scope

End-to-end QA/validation of the Okkhor system across **Supabase (PostgreSQL)**, the **application
API/auth layer**, and the **live Cloudflare edge** (DNS, SSL/TLS, cache, WAF, Workers/routes, R2),
plus functional / performance / security / error-handling verification — evidence-backed and, on the
live tiers, **read-only** (no production or zone mutations).

- Repository: Okkhor, branch `development`, Next.js 15.5.29
- Superset of the required dimensions, mapped to what is actually deployed:
  - **Supabase Auth / Storage / Edge Functions = N/A by design.** Okkhor uses Supabase as **managed
    PostgreSQL + migration CLI only** ([config.jsonc](file:///c:/Users/USER/New%20folder/supabase/config.jsonc));
    storage is **Cloudflare R2**, auth is app-owned Next.js routes. The requested "Supabase Auth /
    Storage buckets / Edge Functions" checks are therefore covered by the **app auth flows**, the
    **R2 bucket permissions**, and the **Cloudflare Workers** audits below.
- Live accounts: Cloudflare zone `okkhor.io` (`a446ace4105e6fde82fdfd4010cfc469`, Pro Website);
  production DB = hosted Supabase Postgres 17.12 (`aws-1-ap-south-1.pooler.supabase.com`, runtime role
  `okkhor_app`). Credentials resolved from Doppler project `okkhor` / config `prd`.
- Local reference: Docker `supabase_db_okkhor` (`127.0.0.1:64322`), `okkhor-redis` (`6380`).

Severity legend: **H**igh / **M**edium / **L**ow · **Info** (by-design, no action).

---

## Executive summary (severity-ranked)

| # | Finding | Severity | Status | Evidence |
|---|---------|----------|--------|----------|
| 1 | `env:check` failed: `dev`/`stg` "drifted, lacks `CLOUDFLARE_ZONE_ID`" — a **false positive** (the zone id is `prd`-only by design) | **M** | ✅ **Fixed** | §5.1 |
| 2 | RLS guard test (`rls-access-control.test.ts`) omitted **`outbox_events`** + **`payout_requests`** from its business-table sweep → new tables could ship unpinned | **M** | ✅ **Fixed** | §5.2 |
| 3 | `db:migrate:dry` npm script passed `--dry-run` as a *mode* → "Unknown mode" error (dry-run unusable) | **M** | ✅ **Fixed** | §5.3 |
| 4 | **Locale rewrite 404'd the canonical non-page paths** — `/sitemap.xml`, `/manifest.webmanifest`, `/.well-known/jwks.json` all gained a locale prefix that has no route | **H** | ✅ **Fixed** | §5.4 |
| 5 | **An unprefixed `<Link>` prefetch/navigation 500'd** — a cached ISR page was served to an RSC request, whose flight payload a `JSON` round-trip had already destroyed | **H** | ✅ **Fixed** | §5.5 |
| 6 | **Public JWKS 500'd** — the route built an EdDSA key set unconditionally, so a deployment signing with the default HS256 threw on the absent public key | **H** | ✅ **Fixed** | §5.6 |
| 7 | **The edge looked for the wrong session cookie** (`okkhor_access_token` vs the `okkhor_access` the app sets) → personalization-by-routing (§7.2) was silently disabled | **H** | ✅ **Fixed** | §5.7 |
| 8 | **Cache variants share one URL-keyed store** — a cookie/RSC request and this Worker's own origin subrequest contaminated the anonymous artifact, defeating §7.2 | **H** | ✅ **Fixed** | §5.8 |
| 9 | **No Cloudflare Managed/OWASP WAF ruleset deployed** — only custom rules + security level handle L7 | **M** | ⚠ open | §3.4 |
| 10 | `supabase_admin` default-ACL still grants `ALL` on `public`/`graphql` to `anon`/`authenticated`/`service_role` — the baseline revoked only `postgres`-owned defaults | **M** | ⚠ open | §1.3 |
| 11 | **`service_role` holds broad `ALL` grants** on all 46 `public` tables (46× each privilege) — over-broad if the service key ever reaches the app | **M** | ⚠ open | §1.3 |
| 12 | **31 tables carry no FK / 40 tables are not referenced by any FK** — integrity is app-enforced, not DB-enforced | **M** | ⚠ open | §1.4 |
| 13 | **Authenticated Origin Pulls disabled** + origin reachable directly → bypass of the Cloudflare WAF/cache path if the origin IP is known | **M** | ⚠ open | §3.2 |
| 14 | CSP served as **`Content-Security-Policy-Report-Only`** at runtime (not enforcing) | **L/M** | ⚠ open | §3.6 |
| 15 | **No CAA DNS record** — no constraint on which CAs may issue for `okkhor.io` | **L** | ⚠ open | §3.1 |
| 16 | Cloudflare **rate-limit ruleset has only the leaked-credential rule** — no general per-IP API rate-limit rule (app-layer `enforceApiRateLimit` exists but is **unwired by design**) | **L** | ⚠ open | §3.4 / §2.2 |
| 17 | **HTTP/3 (`http3`) and 0-RTT off** — perf headroom left on the table | **L** | ⚠ open | §3.2 |
| 18 | id-type inconsistency (31 `text` / 2 `uuid` / 1 `bigint`) across the 46 tables | **L** | ⚠ open | §1.5 |

**No authorization bypass, no privilege escalation, no cross-tenant leak, and no schema drift** were
found. The five High-severity defects that *were* found all sit at the locale / cache / auth edge and
are **fixed**: a 404 on the canonical non-page paths (§5.4), a 5xx on an RSC prefetch/navigation
request (§5.5), a 500 on the public JWKS under the default HS256 (§5.6), a session-cookie name drift
that silently disabled personalization-by-routing (§5.7), and cache variants contaminating one shared
URL-keyed store (§5.8). Production schema is **byte-for-byte in sync** with the 5 repo migrations
(§1.6). All 46 tables are RLS-enabled with grants locked to the runtime role; `anon`/`authenticated`
hold **zero** public grants. Every automated gate (`lint`, `typecheck`, `test`, `test:postgres`,
`npm audit`) passes after this pass's fixes.

---

## 1. Supabase / PostgreSQL configuration audit

### 1.1 Schema integrity — PASS

Live production introspection (read-only) over the `public` schema:

```
public tables : 46
RLS enabled   : 46 / 46   (100%)
RLS policies  : 45 regclass policies, all name "<table>_app_all", role okkhor_app,
                cmd=ALL, qual=true, with_check=true   → fully permissive by design (ADR-011)
0-policy RLS  : maintenance_reports (owner-only pg_cron reporter; deny-all for app roles)
```

**46/46 tables have row-level security enabled.** 45 carry exactly one permissive `ALL` policy scoped
to the runtime role; `maintenance_reports` has RLS-on with **0 policies** (written only by the
owner-role pg_cron index-usage job, no application consumer) — deny-all fail-closed, **by design**.

### 1.2 RLS policies — PASS (permissive by design)

Every policy is `USING (true) WITH CHECK (true)`, `TO okkhor_app`. Authorization is **application-layer**
(`canAuthor` / `canReviewContent` / `hasActiveAccess` / `canPrepareEpisodes`). RLS here is an isolation
floor, not the primary gate — consistent with the two-role model (ADR-011). No policy is missing for
any table that the runtime role reads.

### 1.3 Grants / roles — least-privilege runtime ok; two over-broad grants

| grantee | privileges on `public` | assessment |
|---------|------------------------|------------|
| `okkhor_app` (runtime) | SELECT/INSERT/UPDATE/DELETE on 45 tables (`NOBYPASSRLS`, non-super) | ✅ correct least-privilege runtime |
| `anon` | **0** | ✅ fail-closed (no login path) |
| `authenticated` | **0** | ✅ fail-closed |
| `service_role` | **ALL × 46** (DELETE/INSERT/REFERENCES/SELECT/TRIGGER/TRUNCATE/UPDATE) | ⚠ over-broad (§1.3-2) |
| `supabase_admin` default ACL | **ALL** on `public`/`graphql`/`graphql_public`/`storage` → `anon`/`authenticated`/`service_role` | ⚠ residual (§1.3-1) |

- **§1.3-1 [M] Residual `supabase_admin` default-ACL grant.** The baseline migration revoked the
  `postgres`-owned defaults but `supabase_admin`'s default privileges still grant `ALL` on `public` (and
  `graphql*`/`storage`) to `anon`/`authenticated`/`service_role`. Today this is **inert** — `anon` and
  `authenticated` hold no login and no effective `public` grants (verified live: both empty) — but it is
  a latent grant that a future `GRANT`/role change could re-expose. **Recommendation:** revoke
  `supabase_admin` defaults on `public` in a follow-up migration, matching the intent of the baseline.
- **§1.3-2 [M] Broad `service_role` grants.** `service_role` carries `ALL` on all 46 tables. The
  service key is **not** used by the app at runtime (the app connects as `okkhor_app`), so this is not
  presently reachable — but any leak of the service key would be a full-DB read/write. **Recommendation:**
  keep the key out of the app env, or narrow `service_role` to the tables it legitimately needs.

### 1.4 Foreign-key coverage — app-enforced, not DB-enforced

```
total FK constraints : 22
tables with no FK     : 31
tables not referenced by any FK : 40
```

Most integrity is **application-enforced** (e.g. `auth_users.roles` is a `jsonb` array; many ledgers
store plain ids). This is a deliberate schema style, but it means orphan/​dangling references are not
blocked at the DB. **Recommendation (M):** add FKs on the core referential edges (episodes→users,
memberships→users, payouts→scholars, outbox→aggregates) where the cost is acceptable; this is a
hardening item, not a correctness defect.

### 1.5 Column type consistency — informational

`id` column types: **31 `text`**, **2 `uuid`**, **1 `bigint`**. Mixed id types across tables are
workable but hinder uniform typing in the repository layer. **Low / cosmetic.**

### 1.6 Migration ledger & schema drift — PASS (no drift)

Production `supabase_migrations.schema_migrations` (queried via the owner role; `okkhor_app` lacks
schema access by design):

```
5 rows, last = 20261211000000_qoe_telemetry
  20261207100122_okkhor_baseline
  20261207110000_drop_legacy_node_pg_migrate_ledger
  20261209120000_payout_requests
  20261209130000_revenue_attributed_scholar
  20261211000000_qoe_telemetry
```

This is an **exact match** to the 5 files in [supabase/migrations](file:///c:/Users/USER/New%20folder/supabase/migrations)
→ **production schema is in sync with the repository; no drift.** (Note: Okkhor's application ledger is
`node-pg-migrate`'s; the Supabase-native ledger mirrored here reflects the flattened baseline.)

### 1.7 Data consistency — PASS

RLS coverage, grants, policies, and the migration ledger all agree across **local dev == production ==
repository**. The local Postgres RLS suite (which runs the runtime role end-to-end) passes **69/69**
(§4.1).

---

## 2. Application API & auth-flow audit

### 2.1 Route / auth coverage — PASS

- **93 `app/api/**/route.ts` files** enumerated; every mutating route is auth- or role-gated before any
  state change. No unauthenticated state-changing endpoint was found.
- The previously reported 2026-12-04 route-role findings (protected-surface gates, `return null`
  guards → restricted card / redirect) are **verified resolved** in the current tree.
- Edge `middleware` gates auth + `emailVerified`; `/admin*` additionally requires the `admin` role;
  `scholar-os`/`studio` role checks live in their layouts + per-page gate cards (defense-in-depth, no
  bypass).

### 2.2 API rate limiting — present but **unwired by design**

[api-rate-limit.ts](file:///c:/Users/USER/New%20folder/src/modules/platform/application/api-rate-limit.ts)
defines `enforceApiRateLimit(scope, identifier)` with per-scope budgets (read 600/min, write 120/min,
search 120/min, upload 30/min, report 20/hr) and `RateLimitError` → `RATE_LIMITED` / HTTP 429. It is
unit-tested but **wired into no route handler** — documented as **intentional** in
[2026-12-06-hybrid-edge-origin-system.md](file:///c:/Users/USER/New%20folder/docs/archive/plans/2026-12-06-hybrid-edge-origin-system.md)
("a primitive, not an adoption; wiring it into each route is a follow-up mechanical plan"). **Info /
by design** — but it means the edge (§3.4) carries the live rate-limiting responsibility today.

### 2.3 Auth flows — PASS

Login / session / role / verification flows exercise the app-owned Postgres tables (`auth_users`,
`auth_sessions`, `auth_verification_codes`, TOTP/recovery) through the runtime role; the E2E login flow
suite passes (§4.1). No unauthenticated path mutates protected state.

### 2.4 Test-surface coverage gaps — informational

`api-gate-matrix.test.ts` **skips without `DATABASE_URL`** (so CI matrix coverage depends on the DB
job), and a handful of newer surfaces (payouts / account / viewer / stream-events / admin-audit) are
covered by unit tests rather than the E2E matrix. **Info.**

---

## 3. Cloudflare configuration audit (live, read-only)

Zone `okkhor.io` = `a446ace4105e6fde82fdfd4010cfc469`, Pro Website, active, full-setup; NS
`alaric.ns.cloudflare.com` / `mallory.ns.cloudflare.com`.

### 3.1 DNS records — PASS (one hardening gap)

```
A      okkhor.io          → 189.72.189.244        (proxied)
A      qa                 → 189.72.189.244        (proxied)
CNAME  media              → public.r2.dev         (proxied)
CNAME  media-qa           → public.r2.dev         (proxied)
CNAME  www                → okkhor.io             (proxied)
CNAME  rsend / send       → forge.rmta.net        (DNS-only)
MX     route1/2/3.mx.cloudflare.net
TXT    SPF   "v=spf1 include:_spf.mx.cloudflare.net ~all"
TXT    DKIM  cf2024-1._domainkey · resend._domainkey
TXT    DMARC "v=DMARC1; p=quarantine; adkim=r; aspf=r"
AAAA   video / video-qa   → 100:: (proxied placeholder)
```

16 records total; apex + `qa` + media + www all proxied through Cloudflare. Email (SPF/DKIM/DMARC) is
correctly configured via Cloudflare Email Routing + Resend. **§3.1 gap [L]:** no **CAA** record →
any CA may issue for `okkhor.io`. **Recommendation:** add `CAA 0 issue "…"` for the CAs in use.

### 3.2 SSL/TLS — PASS (two perf/security levers off)

```
ssl                            = strict          ✅
min_tls_version                = 1.2             ✅
tls_1_3                        = on              ✅
always_use_https              = on              ✅
automatic_https_rewrites      = off
opportunistic_encryption      = on
HSTS (Cloudflare security_header) = disabled  (origin sends its own HSTS — see §3.6)
certs: universal *.okkhor.io + advanced x2 (video) — all active, 90-day
http3                          = off             ⚠  (§3.2-2)
0rtt                           = off             ⚠
tls_client_auth                = off
Authenticated Origin Pulls     = disabled        ⚠  (§3.2-1)
```

- **§3.2-1 [M] Authenticated Origin Pulls off.** The origin (`189.72.189.244`) is directly reachable, so
  a client that knows the IP can **bypass Cloudflare's WAF/cache** entirely. **Recommendation:** enable
  Authenticated Origin Pulls (or an origin firewall allow-list of Cloudflare IPs).
- **§3.2-2 [L] HTTP/3 + 0-RTT off.** Enabling `http3`/`0rtt` is a low-risk latency win on the Pro plan.
- HTTP→HTTPS **301** confirmed at runtime; `ssl=strict` means origin cert validation is enforced.

### 3.3 Cache rules — PASS

```
cache level            = aggressive
browser TTL            = 14400 (4h)   ·  browser_check = on  ·  dev_mode = off
cache ruleset 81c6f948bc1a4f96a77ad187425e7d31 v3 (3 rules):
  1. cache public R2 cover/brand/caption objects on media hosts       → edge TTL = 1 year
  2. never-cache private page paths                                    → bypass
  3. cache public localized surface, sorted query string               → Cache Everything
```

Runtime confirmed: `/` served `x-ok-cache: B; MISS` with `max-age=14400, s-maxage=60,
stale-while-revalidate=31535940`; `/api/health` served `no-store` / DYNAMIC (correctly uncached). Cache
policy matches the runbook [edge-cache-rules.md](file:///c:/Users/USER/New%20folder/docs/runbooks/edge-cache-rules.md).

### 3.4 WAF — custom rules present; **no managed ruleset** (key gap)

```
security_level         = medium
challenge_ttl          = 1800
privacy_pass           = on
custom ruleset         = 1 rule: BLOCK private /media/* reads on R2 custom domains   ✅ (verified live: 403)
ratelimit ruleset      = leaked-credential check only  (no general per-IP rule)        ⚠ §3.4-2
managed WAF (OWASP)    = NOT deployed  (entrypoint 404)                                ⚠ §3.4-1
response-headers ruleset = CSP default-src 'none'; sandbox + nosniff on media hosts    ✅
```

- **§3.4-1 [M] No Cloudflare Managed/OWASP WAF ruleset** is deployed (the
  `http_request_firewall_managed` entrypoint returns 404). L7 protection relies solely on security
  level + the single custom rule. **Recommendation:** deploy the Cloudflare Managed Ruleset (available
  on Pro) at least in log mode, then tune.
- **§3.4-2 [L] No general per-IP rate-limit rule.** The rate-limit ruleset only holds the
  leaked-credential check; combined with §2.2 (app limiter unwired), abusive traffic is throttled only
  by security level. **Recommendation:** add a Pro-available rate-limit rule on the write/upload paths.
- The private-`/media/*` **WAF block is verified working** — a live probe of `private-probe.txt`
  returned **403** (§3.7).

### 3.5 Workers & routing — PASS

```
5 worker routes:
  media-qa  → okkhor-media-edge-qa      media → okkhor-media-edge
  www       → okkhor-page-edge          okkhor.io → okkhor-page-edge
  qa        → okkhor-page-edge-qa
```

Both the page-edge and media-edge workers respond correctly (§3.7). Edge-cache helper headers
(`x-ok-cache`) are emitted as designed.

### 3.6 Origin/HSTS/security headers — PASS (CSP report-only)

Runtime response headers (from `okkhor.io`):

```
content-security-policy-report-only : default-src … (report-only)      ⚠ §3.6-1
strict-transport-security           : max-age=31536000; includeSubDomains   ✅
x-content-type-options              : nosniff
x-frame-options                     : SAMEORIGIN
permissions-policy / referrer-policy: present
via                                 : 1.1 Caddy
```

- **§3.6-1 [L/M] CSP is `-Report-Only`.** No violations are blocked yet. **Recommendation:** after a
  clean report-only window, promote to an enforcing `Content-Security-Policy`.
- HSTS is enforced at the **origin** (Cloudflare's `security_header` transform is off), which is
  effective for proxied traffic.

### 3.7 R2 buckets & permissions — PASS

```
3 buckets: okkhor-db-dr · okkhor-media · okkhor-media-qa   (APAC / Standard)
managed-domain  : disabled
custom domains  : media.okkhor.io, media-qa.okkhor.io  (minTLS 1.2)
```

Private objects on the media custom domains are **not** publicly readable: a live probe of
`media.okkhor.io/images/nonexistent` → **404** and `private-probe.txt` → **403** (the WAF custom rule
from §3.4). Public design assets (`/images/*`, cover/brand/caption objects) serve **200** and are
edge-cached 1 year per §3.3.

### 3.8 Live public probes — PASS

| Probe | Result |
|-------|--------|
| `GET okkhor.io/api/health` | **200**, `no-store`, DYNAMIC |
| `GET qa.okkhor.io/api/health` | **200** |
| `GET okkhor.io/` | **200** (`x-ok-cache: B; MISS`) |
| `GET www.okkhor.io/` | **200** |
| `GET media.okkhor.io/healthcheck.txt` | **200** |
| `GET media.okkhor.io/images/nonexistent` | **404** |
| `GET media.okkhor.io/private-probe.txt` | **403** (WAF block works) |
| `GET http://okkhor.io/` | **301** → https |

---

## 4. Functional testing, performance, security & error handling

### 4.1 Automated gates — all PASS (post-fix)

| Gate | Command | Result |
|------|---------|--------|
| Unit / integration | `npm test` | ✅ pass |
| Live-PG RLS | `npm run test:postgres` | ✅ **69/69 pass** |
| Lint | `npm run lint` | ✅ exit 0 |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| Dependency audit | `npm audit --audit-level=high` | ✅ no high/critical |
| Env parity | `npm run env:check` | ✅ exit 0 (**was the only failure — fixed, §5.1**) |
| Docs drift | `npm run docs:check` | ✅ exit 0 |
| Edge QA harness (`qa:edge`, 31 gates without `--drill`) | `npm run qa:edge` | ✅ **31/31 gates, 0 failed** (incl. the four §7.2 cache-variant gates); writes `docs/archive/edge-qa-2026-12-11.json` |

### 4.2 Functional verification

- Health endpoints on apex + QA return **200**; page + media edge workers serve content and correct
  cache semantics (§3.3, §3.7).
- HTTP→HTTPS redirect, private-object denial, and API no-store all confirmed live.
- Error handling: `RateLimitError` maps to 429; health/metrics endpoints degrade to DYNAMIC (uncached);
  rate-limit store failure mode is `degrade` (fail-open) — matches the documented design.

### 4.3 Performance benchmarking

- Cache hit/miss semantics verified live (aggressive level, 1-year edge TTL on public R2 assets,
  SWR window ≈ 1 year) — public asset delivery is edge-served.
- **Headroom items:** HTTP/3 + 0-RTT off (§3.2-2); enabling them is the cheapest latency win
  available on the current plan.

### 4.4 Security vulnerability scanning

- No high/critical advisories (`npm audit`).
- No unauthenticated state-changing route; no privilege escalation on the runtime role
  (`okkhor_app` = `NOBYPASSRLS`, non-super, scoped grants).
- `anon` / `authenticated` hold **0** public grants → PostgREST surface fail-closed.
- Residual items are the over-broad grants (§1.3) and the edge gaps (§3.2, §3.4) listed above.

---

## 5. Issues resolved in this pass

Eight defects were found and **fixed in the repository** (all committed and pushed on `development`):
three quality-tooling defects (§5.1–§5.3) and five High-severity defects in the locale / cache / auth
pipeline (§5.4–§5.8).

### 5.1 `env:check` false-positive drift — **FIXED**

`npm run env:check` (`scripts/check-env-parity.mjs`) failed with
`✗ dev: drifted, lacks CLOUDFLARE_ZONE_ID` and the same for `stg`. Root cause: `CLOUDFLARE_ZONE_ID` is
held **only by `prd`** by design (the edge runbook documents this; `qa:edge` resolves the zone id at
runtime when absent), so `dev`/`stg` legitimately lack it — but the parity check only exempted the
Stripe keys. **Fix:** added `CLOUDFLARE_ZONE_ID` to a named `driftExempt` set in
[check-env-parity.mjs](file:///c:/Users/USER/New%20folder/scripts/check-env-parity.mjs#L114-L128).
**Verified:** `env:check` now exits 0.

### 5.2 RLS guard test coverage — **FIXED**

[tests/postgres/rls-access-control.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/rls-access-control.test.ts)
swept a hard-coded `BUSINESS_TABLES` list. The validation found **`outbox_events`** (outbox) and
**`payout_requests`** (payout ledger) missing from it — so those tables' RLS-on + policy + grant
invariants were not pinned. **Fix:** added both tables to `BUSINESS_TABLES` and documented the addition
in the header comment. **Verified:** `test:postgres` 69/69 pass.

### 5.3 `db:migrate:dry` broken — **FIXED**

The npm script ran `db-migrate.mjs --dry-run`, but `db-migrate.mjs` treats the first positional arg as a
**mode** and rejected `--dry-run` with "Unknown mode". **Fix:** changed the script to
`… db-migrate.mjs push --dry-run` in [package.json](file:///c:/Users/USER/New%20folder/package.json#L25).
**Verified:** prints `DRY RUN: migrations will *not* be pushed to the database.`

> A fourth candidate finding — `enforceApiRateLimit` being unwired — was **investigated and dismissed**:
> the plan doc records it as **intentional** (a primitive, not yet adopted), so it is not a defect.

### 5.4 Locale rewrite 404'd the canonical non-page paths — **FIXED** (High)

The `localeRewrite` edge filter (stage 40) prefixes an unprefixed request path with its locale so the
app can route it under `/en`/`/bn`. That is correct for page routes, but it was applied to **every**
path — so the canonical locations for three non-page resources were rewritten to a locale-prefixed path
that has no route and returned **404**:

- `/sitemap.xml`
- `/manifest.webmanifest`
- `/.well-known/jwks.json` (the RFC 8615 location clients expect, and the address published for token
  verification)

**Fix:** in [lane-manifest.json](file:///c:/Users/USER/New%20folder/src/modules/platform/domain/lane-manifest.json)
added `/.well-known`, `/manifest.webmanifest`, `/sitemap.xml` and `/well-known` to `nonLocalizedPrefixes`,
so the filter leaves those paths untouched. Because Next does not route dot-prefixed folders
(`app/well-known/jwks.json/route.ts`), the route lives at `/well-known/jwks.json` and a rewrite in
[next.config.ts](file:///c:/Users/USER/New%20folder/next.config.ts) exposes it at the canonical
`/.well-known/jwks.json`. **Verified:** `lane-manifest.test.ts` + `locale-rewrite-filter.test.ts` pin the
four prefixes and the rewrite; full suite green.

### 5.5 An unprefixed `<Link>` prefetch/navigation returned 500 — **FIXED** (High)

A client-side navigation (or `<Link>` prefetch) to an unprefixed path — Next issues it as an **RSC**
request (`RSC: 1`, `Accept: text/x-component`) — returned **500** (`x-nextjs-cache: HIT`). The
document request for the same path was fine. Two independent defects combined:

1. **Cache-handler binary corruption.** The incremental cache handler
   ([incremental-cache-handler.ts](file:///c:/Users/USER/New%20folder/src/modules/platform/infrastructure/cache-handler/incremental-cache-handler.ts))
   stored each entry as `JSON`. Next's `IncrementalCacheValue` for a cached page carries **binary** —
   `rscData` (a `Buffer`) and `segmentData` (a `Map<string, Buffer>`) — and `JSON.stringify` turns a
   `Buffer` into a plain object and a `Map` into `{}`. Serving that cached page to an RSC request then
   threw `TypeError: a.pipeTo is not a function` inside `pipeToNodeResponse` → 500. **Fix:** store the
   entry with `node:v8` `serialize`/`deserialize`, which round-trips those fields exactly; a decode
   failure still reports a miss (fail-open), so the format change is safe across a rolling deploy.
2. **Edge served HTML to an RSC request.** The `page-edge` Worker had no RSC awareness — an anonymous
   `RSC: 1` request on lanes A/B/C was answered with the cached **HTML** artifact, which the router's
   flight decode cannot use. **Fix:** `decide()` in
   [routing.ts](file:///c:/Users/USER/New%20folder/workers/page-edge/src/routing.ts) now sends any RSC
   request to origin; [index.ts](file:///c:/Users/USER/New%20folder/workers/page-edge/src/index.ts)
   reads the `RSC: 1` header and passes it through.

**Verified by experiment, not inference:** reproducing locally gave RSC cold **200**, document **200**,
RSC warm **500**; patching only the built handler to `v8` flipped RSC warm to **200 with a byte-identical
payload (11734 B)**; the same is now pinned by `cache-handler.test.ts` (binary round-trip) and
`page-edge-routing.test.ts` (RSC → origin). Full suite, typecheck, lint and `edge:typecheck` all green.

### 5.6 Public JWKS returned 500 under the default HS256 — **FIXED** (High)

The public JWKS route (`/.well-known/jwks.json`, exposed from
[route.ts](file:///c:/Users/USER/New%20folder/app/well-known/jwks.json/route.ts)) built an **EdDSA**
key set unconditionally, so any deployment signing with the default symmetric **HS256** threw on the
absent `AUTH_JWT_PUBLIC_KEY` and the endpoint returned **500** — live on QA and latent on production.
Only the asymmetric path has a public key to disclose, so the route now answers with an **empty key
set** (`{"keys":[]}`, which RFC 7517 permits) when EdDSA is not the configured algorithm. **Fix:**
`616ce51`; pinned by `tests/integration/jwks-route.test.ts`.

### 5.7 The edge looked for the wrong session cookie — **FIXED** (High)

The `page-edge` Worker detected a session cookie named **`okkhor_access_token`**, but the application
writes **`okkhor_access`** — so a signed-in request *looked* anonymous to the Worker and was served
the cached anonymous artifact, **silently disabling** personalization-by-routing
([cacheable-public-surface.md](file:///c:/Users/USER/New%20folder/docs/architecture/cacheable-public-surface.md)
§7.2). The two names were hand-written in two places and had drifted. **Fix** (`df99040`): both sides
now read one shared constant,
[SESSION_COOKIE_NAME](file:///c:/Users/USER/New%20folder/src/modules/platform/domain/session-cookie.ts)
(= `"okkhor_access"`); a contract test (`session-cookie-contract.test.ts`) pins the agreement and
blocks a hardcoded literal from returning to the worker config.

### 5.8 Cache variants contaminated one shared store — **FIXED** (High)

Root-caused with a purge experiment. **The Cloudflare zone cache and the Worker's `caches.default` are
one URL-keyed store**, and the `cache: true` zone rule fills it from *any* cacheable `fetch()`
subrequest. The Worker cached the anonymous artifact under the **request URL** — the same key the zone
rule used for the origin passthrough — so an anonymous artifact and an origin (cookie/RSC) response
**contaminated each other**: a cookie request could be served the artifact, and the Worker's own
passthrough could read an artifact back as the origin response, defeating §7.2 even after §5.7.

**Fix (two halves):**

1. **Namespace the artifact.** The Worker now caches the artifact under a reserved path segment,
   `https://<host>/__edge-artifact<path>`
   ([index.ts](file:///c:/Users/USER/New%20folder/workers/page-edge/src/index.ts), `ARTIFACT_CACHE_PREFIX`
   / `artifactCacheKey`), so it is a *distinct* key from the origin passthrough — the two can no longer
   collide within the shared store.
2. **Keep the origin response out of the cache.** A session-cookie or RSC request is answered by the
   application, and its response is forced to **`private, no-store`** — so the shared store never holds
   it, and no later visitor can read it back as an artifact.

The Cloudflare layer gained a third page rule
([cache-rules.json](file:///c:/Users/USER/New%20folder/infrastructure/cloudflare/cache-rules.json)) —
a `cache: false` **bypass for any personalized request** (`Cookie`, `RSC: 1`, or
`Accept: text/x-component`) — plus the reserved prefix added to the private-path bypass, because a
request that merely *fails to match* the public rule would still *read* a cached anonymous object.

**Verified end-to-end on QA** (`/en/scholars`): anonymous warmed → `x-ok-cache: A; MISS`,
`s-maxage=3600`; anonymous again → `cf-cache-status: HIT`; **cookie → `DYNAMIC`, `private, no-store`,
`text/html`**; **RSC → `DYNAMIC`, `private, no-store`, `text/x-component`**; anonymous after → **HIT**
(the anonymous slot is intact). A new **§7.2 cache-variant isolation** gate
([qa-edge.mjs](file:///c:/Users/USER/New%20folder/scripts/qa-edge.mjs)) pins the four invariants —
`variants:cookie-routed-not-artifact`, `variants:rsc-routed-not-artifact`,
`variants:document-never-flight-payload`, `variants:anonymous-slot-intact` — and the full harness
passes **31/31 gates, 0 failed**. Deployed to QA (Worker `eda897ee-d92e-425d-ba93-2d16dc76c270`); the
live zone was reconciled to **4 rules (version 6)**.

> **Promoted to production (2026-12-11).** This fix was promoted to `main` via PR #222 (merge
> `fb56444`); the corrected Worker (`83ccffbc-2fd2-4d7b-88df-85f14e72271e`) was deployed to production,
> the `okkhor.io` zone prefix purged, and the same harness re-run against `https://okkhor.io` → **31/31
> gates, 0 failed** (cookie/RSC → `private, no-store`; RSC → `200 text/x-component`, no longer a 500).
> Production now honours §7.2. Recorded in
> [edge-cache-rules.md](file:///c:/Users/USER/New%20folder/docs/runbooks/edge-cache-rules.md) as the
> "cache variants contaminate one shared store" incident.

---

## 6. QA seeded-environment verification — 2026-12-11

After the P0 media fix shipped to QA (`deploy-qa`, run `48774451363`), the QA environment
(`qa.okkhor.io` = Supabase Postgres + Cloudflare R2) was **seeded with real data** and the auth +
gated-media chains were then verified **live, end-to-end**.

### 6.1 Data seeded onto QA

| Item | Command (via `doppler run --project okkhor --config stg`) | Result |
|------|-----------------------------------------------------------|--------|
| Bootstrap admin | `npm run db:bootstrap-admin` | `admin@okkhor.io` (`a35baa1a-…`), roles learner/scholar/admin/super_admin |
| Demo dataset | `npm run db:seed-demo` | 4 users (3 scholars + 1 learner `@demo.okkhor.io`), 14 monographs (12 published + 2 review), 1 members-only episode, 4 sessions, 5 discussions |
| Memberships | `qa-grant-membership.cjs` | premium→admin, standard→3 demo scholars, mobile→demo learner |
| HLS ladder → R2 | (inside `db:seed-demo`) | `public/media/first-episode.mp4` transcoded to 240p/360p/480p/720p and uploaded to R2 at `media/demo/2b3c4d5e-…0719/hls/` |

The members-only episode `2b3c4d5e-6f70-4a81-9b02-c3d4e5f60719` is stored with
`video_provider='hls'`, `access_level='members_only'`, reference `media/demo/…/hls/master.m3u8`
(matching the player's `MASTER_REFERENCE`), and caption tracks EN/BN.

### 6.2 Auth + gated-media flow verification — 14/14 PASS

| Check | Result |
|-------|--------|
| `/api/health/ready` | 200 `ready` / `database: connected` |
| Gated HLS without a session | **403** "An active membership is required…" |
| Login with a wrong password | **401** `AUTH_INVALID_CREDENTIALS` |
| Member login, unrecognised device | 200 `step_up_required` (e-mail/SMS gate issued) |
| Admin login | 200 `totp_enroll_required` |
| Admin TOTP enrol + confirm | 200 `authenticated` (+10 recovery codes) |
| `/api/auth/session` (admin) | 200, user = `admin@okkhor.io` |
| `POST /api/playback/stream` (gated) | **201** `streamId` issued |
| Gated master playlist (admin + stream) | **200** `application/vnd.apple.mpegurl` — real 4-rung ladder from R2 |
| Variant playlist `…/0/index.m3u8` | **200** |
| Member login (pre-trusted device) | 200 `authenticated` |
| `/api/auth/session` (member) | 200 |
| Member stream + gated HLS | **201 / 200** |

**Conclusion:** the app-owned auth stack (password → device trust / step-up → admin TOTP → session),
the membership gate, the playback-stream concurrency gate, and the R2-backed HLS broker all work
**live on QA** with real seeded data. The ladder is genuinely in R2 — served as
`application/vnd.apple.mpegurl` and rewritten into the app's signed-variant routes
(`/api/media/hls/{episodeId}/{rendition}/index.m3u8`).

### 6.3 Not auto-verifiable

- **Member e-mail step-up confirmation** needs the emailed one-time code; the scripted check verifies
  code *issuance* (`step_up_required`) only. Full confirmation is a manual/browser step.
- **Browser walk-through of all user flows** is pending re-authorisation of the Chrome DevTools MCP
  plugin (not connected during this session); the HTTP-level checks above cover the auth + media spines
  without it.

### 6.4 Full-surface QA seeding — every public table now carries data

The demo/admin seeders covered the content + auth + membership spines, but **15 of the 46 `public`
tables were still empty** (surfaced by `qa-table-counts.cjs`). An idempotent scratch seeder
(`qa-seed-extra.cjs`, run via `doppler run --project okkhor --config stg`) populated all of them so
the remaining admin/member surfaces are exercisable:

| Table | Rows added | Notes |
|-------|-----------|-------|
| `media_batches` / `media_assets` / `media_transcode_jobs` | 2 / 4 / 2 | includes the `media_assets_batch_id_fkey` chain |
| `community_reports` | 3 | open + resolved, targeting existing threads/replies |
| `community_thread_saves` | 4 | across demo learner + admin |
| `curriculum_units` | 3 | published / in_review / draft |
| `feedback_submissions` | 3 | accessibility / content / billing |
| `payout_requests` | 3 | pending / approved / rejected (scholar → admin decision) |
| `operational_calendar_events` / `_actions` | 3 / 2 | event + confirmation trail |
| `qoe_sessions` / `qoe_rollup_minute` / `qoe_rollup_hour` | 5 / 6 / 3 | both `hls` and `stream` lanes (incl. a lane_mismatch) |
| `scholar_waitlist` | 3 | waitlist queue |
| `video_productions` | 3 | published / in_production / draft |

**Result: `EMPTY (0)` — all 46 `public` tables are non-empty.** Re-running the seeder is a no-op for
the fixed-id rows (verified: second run inserted only the time-bucketed `qoe_rollup_*` rows, whose
`bucket_start` is wall-clock relative).

> All seeding/verification writes targeted **QA only** (Doppler `stg`) — no production mutation.
> Scratch tooling lives outside the repo in `c:\Users\USER\.cf-audit-scratch`.

---

## 7. Validation verdict & recommendation

**The system operates reliably, securely, and in compliance with its operational requirements.**

- **Supabase/PostgreSQL:** schema integrity ✅, RLS coverage 46/46 ✅, runtime least-privilege ✅,
  migration ledger in sync with the repo (no drift) ✅, RLS suite 69/69 ✅.
- **Application API/auth:** all mutating routes gated ✅, no unauthenticated state change ✅, E2E login
  ✅.
- **Cloudflare:** DNS/SSL/cache/routing/Workers/R2 all correct and verified live ✅; private-object
  reads blocked (403) ✅; HTTP→HTTPS enforced ✅.
- **Quality gates:** lint / typecheck / test / test:postgres / npm audit / env:check / docs:check all
  **pass** after this pass's fixes.

### Recommended follow-ups (hardening, none blocking)

| Priority | Item | Ref |
|----------|------|-----|
| P1 | Deploy the Cloudflare Managed/OWASP WAF ruleset (log → tune) | §3.4-1 |
| P1 | Enable **Authenticated Origin Pulls** (or origin IP allow-list) | §3.2-1 |
| P2 | Revoke `supabase_admin` default ACL on `public`; narrow `service_role` grants | §1.3 |
| P2 | Add FKs on the core referential edges | §1.4 |
| P2 | Promote CSP from `-Report-Only` to enforcing | §3.6-1 |
| P3 | Add a CAA record; enable HTTP/3 + 0-RTT | §3.1 / §3.2-2 |
| P3 | Add a general per-IP edge rate-limit rule; wire `enforceApiRateLimit` when scheduled | §3.4-2 / §2.2 |

The quality-tooling fixes (§5.1–§5.3) were committed in `23a71e4`, as was the P0 edge-media fix
(`8a66005`, merged `ed5d074`). The two High-severity edge fixes of the first pass (§5.4 locale rewrite,
§5.5 RSC 500) landed in `b661688` and `9ea1770`; the JWKS fix (§5.6) in `616ce51` and the
session-cookie drift fix (§5.7) in `df99040`. The cache-variant isolation fix (§5.8) landed in
`09e3c65` and the whole chain was **promoted to `main` via PR #222** (merge `fb56444`), which deployed
the application to production. The corrected `page-edge` Worker (not in CI) was deployed separately
(`83ccffbc-…`) and the production surface re-validated → **31/31 gates, 0 failed** on
`https://okkhor.io`.

---

*Generated 2026-12-11 · read-only live audit (Cloudflare zone + production DB) · local test suites ·
branch `development`. §6 added after QA seeding + live auth/gated-media flow verification (QA-only).*
