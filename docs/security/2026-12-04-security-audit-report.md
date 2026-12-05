# Okkhor Security Audit Report — Authentication, Admin Panel, Content Management & Platform Control

- **Date:** 2026-12-04
- **Status:** Final
- **Method:** Static source review (no live probing)
- **Scope:** authentication system · admin panel access control · admin content management · platform-wide archive/config control
- **Companion design spec:** [2026-12-04-security-audit-design.md](../superpowers/specs/2026-12-04-security-audit-design.md)
- **Branch:** `development`

## Executive summary

The audit covered the four requested components plus the shared authorization, session, and data-access
layers they depend on. **No Critical or High finding was identified** for the stated threat model
(unauthenticated external attacker; authenticated `learner`/`scholar` attempting privilege escalation or
cross-user access).

The application layer is applied consistently and defensively:

- Every state-changing API route authenticates the caller, and admin-only operations re-assert the
  privilege **inside the service** (`assertAdmin`, `assertCanReview`, `canManageMedia`, `canModerate`,
  `canCurate`, `canManagePayments`, `canManageCommunications`, `canManageVideo`, `canReview`,
  `canPrepareEpisodes`/`canApproveEpisodes`) so the decision never rests solely on the route.
- Registration cannot self-assign roles; role grants/revokes require an `admin` actor with a
  self-lockout guard.
- Sessions use `httpOnly`/`SameSite=Lax`/`Secure`-in-prod cookies, a 15-minute access token, a 7-day
  rotating refresh token stored only as a SHA-256 hash, a 30-second rotation grace window, and
  revocation checks; password reset and password change revoke other sessions.
- Password hashing is bcrypt (cost 12 in production); login and reset responses resist user enumeration;
  auth endpoints are rate-limited with hashed identifiers.
- Public read endpoints are scoped to published records; media object keys are path-traversal-sanitized
  and active content types are blocklisted.

The gaps found are **Medium** (systemic design weaknesses and one cross-user disclosure) and **Low**
(defense-in-depth hardening). The most consequential are M1 (draft disclosure between scholars),
M2 (a schema that *permits* self-assigning `admin`), M3 (fully permissive RLS — no database backstop),
and M4 (no MFA on any account, including administrators).

### Risk counts

| Severity | Count |
|----------|-------|
| Critical | 0 |
| High | 0 |
| Medium | 4 |
| Low | 13 |
| Info | 2 |

## Cross-cutting root causes

1. **Authorization is duplicated per page with no root admin layout.** There is no `app/admin/layout.tsx`;
   each of the ~14 admin pages re-implements its own gate, and several render a "Restricted" shell
   instead of redirecting. Middleware admits any authenticated JWT to `/admin/*` without a role check.
   Any new admin page that forgets its guard is silently exposed. (Findings L6, L7.)
2. **Authorization is application-layer only over permissive RLS.** Every table has RLS *enabled* but its
   policies are `USING (true)` / `WITH CHECK (true)` for `okkhor_app`. The database provides no backstop,
   so a single missed service check is a full-data compromise. (Finding M3.)
3. **Read helpers are not ownership-scoped.** `listContentItems()` and `getContentItem()` return items of
   any status and any author; safety depends on every caller filtering or gating. `/profile` and the
   Scholar-OS repository filter correctly; the `/studio` pages do not. (Finding M1.)

---

## Section 1 — Authentication system

### Positive controls verified

- **Credential validation** — bcrypt via `bcryptjs`; `PASSWORD_SALT_ROUNDS = NODE_ENV === "test" ? 4 : 12`
  (`src/modules/identity/application/auth-service.ts:46`).
- **User-enumeration resistance** — unknown-user logins run a dummy-hash compare before returning the same
  `AUTH_INVALID_CREDENTIALS` (`auth-service.ts:170-179`); reset requests return a neutral message whether
  or not the account exists (`auth-service.ts:410,430-467`).
- **Session model** — cookies `okkhor_access`/`okkhor_refresh`, `httpOnly`, `sameSite:"lax"`,
  `secure` in production (`src/modules/identity/api/auth-http.ts:12-48`); access 15 min, refresh 7 d,
  reset 15 min (`auth-config.ts:4-6`). Refresh tokens stored only as a SHA-256 hash
  (`auth-service.ts:52-54,108`).
- **Refresh rotation** — the presented token's hash is compared, the old session is revoked on rotation,
  with a 30 s grace for concurrent browser requests (`auth-service.ts:357-389`).
- **Session revocation respected** — `getSessionFromAccessToken()` rejects a revoked/expired session and
  a mismatch between token subject and session owner (`auth-service.ts:191-209,133-140`).
- **Password reset / change hygiene** — reset revokes all sessions (`auth-service.ts:492-499`); change
  revokes every *other* session (`auth-service.ts:690-699`); own-session revocation is ownership-scoped
  and returns 404 for foreign ids (`auth-service.ts:643-659`).
- **Role mutation** — `grantUserRole`/`revokeUserRole` require an `admin` actor; `learner` cannot be
  revoked and an admin cannot revoke their own admin role (`auth-service.ts:217-278`).
- **Rate limiting** — login 10/300 s per IP **and** per account, register 5/3600 s, reset request
  5/3600 s, reset confirm 10/900 s, refresh 30/300 s, password change 5/900 s
  (`src/modules/identity/application/auth-rate-limit.ts:12-39`); identifiers SHA-256-hashed before use.

### Findings

#### M2 — Registration schema permits self-assigned `admin` role (latent privilege escalation)

- **Severity:** Medium
- **Component:** Authentication
- **Affected:** `src/modules/identity/domain/auth-schemas.ts:36`;
  `src/modules/identity/application/auth-service.ts:143-167`; `app/api/auth/register/route.ts:14-18`
- **Description:** `registrationSchema.roles` is
  `z.array(z.enum(["learner","scholar","admin"])).default(["learner"])`, and `registerUser()` writes
  `roles: parsed.roles` directly to the new user. The only thing preventing self-service admin
  registration is the route-level override `{ ...body, roles: ["learner"] }` in the register handler.
- **Exploit path:** If `registerUser()` is ever called from another entry point (a server action, a seed
  script, a future API, an internal job) without that override, an attacker posts
  `{"roles":["admin"], ...}` and receives an admin account.
- **Evidence:** the register route override is the sole guard; `registerUser` itself performs no role
  scrubbing (`auth-service.ts:157`).
- **Remediation:** Remove `roles` from `registrationSchema` entirely, or hard-force `["learner"]` inside
  `registerUser()` so the invariant lives with the business rule rather than the caller.
- **References:** OWASP A01 (Broken Access Control).

#### L4 — Non-constant-time comparison of the refresh-token hash

- **Severity:** Low
- **Affected:** `src/modules/identity/application/auth-service.ts:365`
- **Description:** `session?.refreshTokenHash === hashOpaqueToken(refreshToken)` uses `===`. The compared
  values are SHA-256 digests of high-entropy tokens, so timing leakage is not practically exploitable.
- **Remediation:** Use `crypto.timingSafeEqual` on equal-length buffers for defence-in-depth.

#### L5 — Rate limiter fails open when the ephemeral store is unavailable

- **Severity:** Low
- **Affected:** `src/modules/identity/application/auth-rate-limit.ts:63-67`
- **Description:** `catch { return; }` allows the request through whenever Redis/`EphemeralStore` errors.
  A deliberate ADR-005 availability trade-off, but it removes brute-force protection exactly when the
  system is degraded.
- **Remediation:** Keep fail-open for reads, but consider a per-instance in-memory fallback counter, or
  alert on limiter outages.

#### L3 — Client identifier falls back to a spoofable `x-forwarded-for` hop

- **Severity:** Low
- **Affected:** `src/modules/identity/api/auth-http.ts:59-85`
- **Description:** Prefers `cf-connecting-ip` then `x-real-ip`; otherwise takes the **rightmost**
  `x-forwarded-for` entry. Behind Cloudflare (production) `cf-connecting-ip` is set and trustworthy; the
  fallback is only as strong as the fronting proxy's header handling.
- **Remediation:** Document the required proxy contract, or reject requests that reach the app without an
  edge-injected client IP in production.

#### L12 — Moderate password policy

- **Severity:** Low
- **Affected:** `src/modules/identity/domain/auth-schemas.ts:6-11`
- **Description:** Minimum 8 characters, one letter and one digit; no symbol/complexity or
  breached-password check.
- **Remediation:** Raise the minimum (e.g. 12), and/or check against a breached-password list (k-anonymity).

#### L10 — No email/phone ownership verification at registration

- **Severity:** Low
- **Affected:** `src/modules/identity/domain/auth-schemas.ts:27-38`
- **Description:** Registration accepts an unverified phone number and optional unverified email; there is
  no OTP/verification step. This weakens identity assurance and account-recovery integrity.
- **Remediation:** Add phone/email verification before the account is considered fully trusted.

#### L13 — Hardcoded development JWT secret (fallback)

- **Severity:** Low (development only)
- **Affected:** `src/modules/identity/domain/auth-config.ts:8,28`
- **Description:** `getAuthSecret()` returns the constant
  `"okkhor-dev-secret-change-me-before-production"` when `AUTH_JWT_SECRET` is unset outside production.
  Production throws if unset or shorter than 32 chars (`auth-config.ts:15-26`), so this cannot affect the
  production build — but any non-production environment sharing data with production would be vulnerable.
- **Remediation:** Gate the fallback behind an explicit opt-in, or generate an ephemeral per-process
  secret in development.

#### M4 — No multi-factor authentication (including for administrators)

- **Severity:** Medium
- **Component:** Authentication
- **Affected:** `src/modules/identity/ui/phone-auth-flow.tsx:20,147-164`; whole auth stack
- **Description:** No TOTP/WebAuthn/SMS second factor exists for any role. The only "OTP" is the
  client-side constant `DEMO_OTP = "246810"` compared in the browser — it is a UI demo, not an
  authentication control (`phone-auth-flow.tsx:20`, verified `:154`). Administrators — who hold full
  archive and platform control — are protected by a single password.
- **Exploit path:** A phished, reused, or credential-stuffed admin password yields immediate full platform
  control; there is no second factor and login throttling is per-IP/per-account only (bypassable with
  distributed sources).
- **Remediation:** Add TOTP (or WebAuthn) as a required second factor for `admin` (and optionally
  `scholar`) accounts; remove or clearly label the demo OTP flow.
- **References:** OWASP A07 (Identification and Authentication Failures).

---

## Section 2 — Admin panel access control

### Positive controls verified

- Every admin route is gated server-side by a role predicate, e.g. `/admin` `canModerate`
  (`app/admin/page.tsx:32-52`), `/admin/content/review` `canReviewContent`, `/admin/curriculum`
  `canCurate`, `/admin/payments` `canManagePayments`, `/admin/scholars` `canReview`, `/admin/upload`
  `canManageMedia`, `/admin/users` `roles.includes("admin")`, `/admin/communications`
  `canManageCommunications`, `/admin/video` `canManageVideo`.
- `/studio/*` is gated to `canAuthor` (scholar/admin) by its layout (`app/studio/layout.tsx:32-56`).
- `/admin-console/*` is gated to `roles.includes("admin")` (`app/(okhor)/admin-console/layout.tsx:30-69`).
- `GET /api/archive/search` forces `kind: "research"` and returns published items only.

### Findings

#### M1 — Cross-author draft disclosure via the authoring Studio (IDOR)

- **Severity:** Medium
- **Component:** Admin panel / content authoring (reachable by role `scholar`)
- **Affected:** `app/studio/page.tsx:15`; `app/studio/[id]/page.tsx:21`;
  `src/modules/content/application/content-service.ts:279-292`
- **Description:** `listContentItems()` returns **every** item regardless of status or author
  (`content-service.ts:279-281` → `listItems()`), and `getContentItem(id)` returns **any** item by id
  regardless of status (`content-service.ts:284-292`). The Studio index renders `listContentItems()`
  unfiltered for any author, and `/studio/[id]` renders the full editor for any id. The module's own
  privacy rule is stated elsewhere — `/profile` filters to the viewer's own items
  (`app/profile/page.tsx:40-42`, "another member never sees a draft") and the Scholar-OS repository scopes
  by author (`app/(okhor)/scholar-os/repository/page.tsx:29-31`) — but the Studio pages do not.
- **Exploit path:** An authenticated `scholar` opens `/studio` and reads the titles and Bangla summaries of
  every other author's unreleased drafts and in-review submissions; or opens `/studio/<arbitrary-item-id>`
  to load any other author's full draft (title, abstract, summary, tags, notes, source URL) into the
  editor. Writes are still blocked (`updateContentItem` enforces owner-or-admin,
  `content-service.ts:344`), so this is a read disclosure.
- **Evidence:** index renders `items.map(...)` over the unfiltered list (`app/studio/page.tsx:15,34`);
  `[id]` page fetches `getContentItem(id)` with no ownership filter (`app/studio/[id]/page.tsx:21`).
- **Remediation:** Scope `listContentItems()`/`getContentItem()` by actor (author, or admin sees all), or
  filter in the pages as `/profile` and the repository screen already do. Prefer enforcement in the service.
- **References:** OWASP A01 (Broken Access Control / IDOR).

#### L6 — No root `app/admin/layout.tsx`; "Restricted" is rendered instead of redirecting

- **Severity:** Low
- **Affected:** `app/admin/page.tsx:34-52`; `app/(okhor)/admin-console/layout.tsx:39-69`;
  `app/(okhor)/scholar-os/*` (returns `null`)
- **Description:** Each admin page guards itself; unauthorized users are shown an in-shell "Restricted"
  notice (or a blank `null`) rather than a redirect. No data is fetched before the gate, so this is not a
  disclosure, but the pattern relies on every page remembering its guard and serves the admin chrome shell
  to non-admins.
- **Remediation:** Introduce a single root admin layout that enforces the admin role once and redirects;
  make per-page checks defence-in-depth.
- **Status (2026-12-05): Resolved.** `app/admin/layout.tsx` now exists and enforces the admin role once,
  so per-page checks are defence-in-depth.

#### L7 — Edge middleware does not enforce role or session revocation for `/admin`

- **Severity:** Low
- **Affected:** `middleware.ts:75-94,105-124`
- **Description:** For non-`/api` paths the middleware only verifies that an access token is present and
  signature-valid; it does not check the `admin` role nor whether the session was revoked. It admits a
  valid `learner` token to `/admin/*`, relying entirely on the page guard. It also cannot see server-side
  revocation at the edge (it verifies the JWT only).
- **Remediation:** Treat the page/service guard as authoritative (it already is) and add role checks to the
  admin layout (L6); document that edge checks are coarse.
- **Status (2026-12-05): Resolved (role check).** `middleware.ts` (L206-214) now role-checks `/admin` and
  rejects non-admin JWTs; server-side session revocation stays enforced in the app layer (edge verify is
  JWT-only by design).

Docs/UX only:

#### I2 — Scholar-OS pages return `null` rather than redirecting for unauthorized viewers

- **Severity:** Info — `app/(okhor)/scholar-os/repository/page.tsx:25-27` and siblings return `null`, which
  renders an empty page for a non-author rather than redirecting to `/auth`.

---

## Section 3 — Admin content-management operations

### Positive controls verified

- **Authoring** (`createContentItem`/`updateContentItem`) requires `canAuthor` (scholar/admin) and enforces
  owner-or-admin on update, plus a draft/changes-requested status gate and an optimistic `updatedAt`
  concurrency check (`content-service.ts:294-395`; `app/api/content/items/route.ts:28-45`).
- **Review/publish** (`reviewContentItem`, `correctPublishedNotes`) requires `canReviewContent` (admin),
  validates the transition, requires a non-empty Bangla summary and a citation at publish time, and uses
  `updateItemIfUnchanged` for optimistic concurrency (`content-service.ts:404-529`).
- **Media upload** requires `canManageMedia` (admin only — `media-authorization.ts:3-11`); the flow is
  presign → browser PUT → HEAD-verified completion; object keys are sanitized against traversal
  (`media-object-key`), active content types are blocklisted (`media-service.ts:86-106`), and batch
  publish/discard require admin (`media-service.ts:113-172`).
- **Tags** are bounded to 20 entries (`content-schemas.ts:11`); URLs must be http/https and ≤2048 chars
  (`content-schemas.ts:24-40`); titles/abstracts/summaries/notes are length-capped.
- **Content read APIs** expose published items only (`app/api/content/items/route.ts:15-25`;
  `[id]` `getPublishedItem`).

### Findings

#### L9 — Tags have no per-tag length cap

- **Severity:** Low
- **Affected:** `src/modules/content/domain/content-schemas.ts:11`
- **Description:** `tagsSchema = z.array(z.string().trim().min(1)).max(20)` bounds the count (20) but not
  the length of each tag — unlike every other string field, which is capped.
- **Remediation:** Add `.max(50)` (or similar) to each tag.

#### L11 — Media `Content-Type` is client-declared and not verified against the bytes

- **Severity:** Low (admin-only upload, so outside the primary threat model)
- **Affected:** `src/modules/media/application/media-service.ts:86-136,228`
- **Description:** `isBlockedContentType()` filters the **declared** type/filename against a blocklist and
  `completeAssetUpload()` HEAD-verifies *size* only. Object bytes are never inspected, so a file declared
  `image/png` could contain HTML. Because ingestion is admin-only (`canManageMedia`) and the object store
  sets the stored content type, this is a hardening item for the stated threat model rather than an
  external vector — but it matters if media is ever made writable by lower-privileged roles.
- **Remediation:** Verify magic bytes on completion, and ensure the CDN/object store serves
  `X-Content-Type-Options: nosniff` and a restrictive `Content-Security-Policy`/`Content-Disposition` for
  user-uploaded media.

#### I1 — No discipline entity, table, or CRUD ("discipline categories" do not exist)

- **Severity:** Info (functional gap, not a vulnerability)
- **Affected:** `src/modules/episodes/domain/episode-schemas.ts` (discipline is a free-text string)
- **Description:** The request mentions "create and manage discipline categories" and "add or remove
  content related to disciples [disciplines]". There is **no** discipline catalog: `discipline` is a
  free-text `z.string().trim().min(1).max(80)` field on episodes, with no table, no admin CRUD, and no
  membership operations. Consequently there is no privilege boundary to audit here — only the free-text
  field, which is length-bounded. If discipline categories are a desired capability, they must first be
  built (and then audited).
- **Remediation (product):** If a first-class discipline catalog is required, model it as its own entity
  with admin-only CRUD and referential integrity, then re-audit.

---

## Section 4 — Platform-wide archive/config control

### Positive controls verified

- **Admin task management** — `GET/POST/PATCH/DELETE /api/admin/tasks` authenticate via the access cookie
  and delegate to `listAdminTasks`/`createAdminTask`/`updateAdminTask`/`deleteAdminTask`, each asserting
  the admin role (`app/api/admin/tasks/route.ts:16-127`).
- **Role administration** — `POST/DELETE /api/admin/users/[id]/roles` authenticate via
  `getSessionFromAccessToken` and call `grantUserRole`/`revokeUserRole`, which require an `admin` actor
  and guard against self-lockout (`app/api/admin/users/[id]/roles/route.ts:31-68`; `auth-service.ts:217-278`).
- **Other admin console APIs** — curriculum, payments, video, communications, operational-calendar,
  verification review, media, and content review routes all authenticate and enforce their admin
  predicate at the service layer (see the route matrix in Appendix C).
- **Archive search** is public but forced to published research (`app/api/archive/search/route.ts`).
- **Settings** are owner-scoped and require authentication (`app/api/settings/route.ts`;
  `GET/PATCH /api/auth/profile` scoped to the caller).
- **Security headers** are set globally: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/mic/geolocation off),
  `Strict-Transport-Security`, and `poweredByHeader: false` (`next.config.ts:3-14`).

### Findings

#### M3 — RLS is enabled but fully permissive; no database backstop

- **Severity:** Medium
- **Affected:** `migrations/20261203160000_app_role_policies.cjs:5-52` (and `20261203150000_enable_rls_all_tables.cjs`)
- **Description:** All 34 business tables have RLS *enabled*, but every policy for `okkhor_app` is
  `FOR SELECT USING (true)` and `FOR ALL USING (true) WITH CHECK (true)`. Authorization is therefore
  entirely application-layer; the database will return any row to the app role. (The Supabase `anon`/
  `authenticated` roles are revoked, which is good, but the app role itself is unrestricted.)
- **Exploit path (amplifier):** Any single app-layer authorization miss — like M1, or a future endpoint —
  becomes a full-database disclosure/modification rather than a bounded one. No specific independent
  exploit was found, but the blast radius of every other bug is maximal.
- **Remediation:** Replace the placeholder policies with ownership/role-scoped predicates (e.g. session
  rows scoped to the current user via a session context), or, if the app-layer model is intentional,
  document it and add compensating controls (repository-level scoping, integration tests for every
  privileged read).
- **References:** OWASP A01; defense-in-depth.

#### L1 — Missing `Content-Security-Policy`

- **Severity:** Low
- **Affected:** `next.config.ts:3-9`
- **Description:** No CSP is emitted. `X-Frame-Options`, `nosniff`, and HSTS are present, and React escapes
  by default, so this is defense-in-depth against any future XSS sink (the platform renders community
  threads and research content).
- **Remediation:** Add a restrictive CSP (`default-src 'self'`, allow-list the R2/CDN image host and the
  Next.js inline needs via nonces/hashes); start in report-only and tighten.

#### L2 — CSRF check allows requests with no `Origin`/`Referer`

- **Severity:** Low
- **Affected:** `middleware.ts:22-73`
- **Description:** For state-changing `/api/*` requests, the middleware rejects
  `Sec-Fetch-Site: cross-site` and rejects an `Origin`/`Referer` that mismatches the host — but if **both**
  headers are absent it returns `null` (allow). This is mitigated in practice by the `Sec-Fetch-Site`
  check and by `SameSite=Lax` cookies (which prevent the auth cookie from riding a cross-site POST), so a
  browser cannot exploit it; it remains a defense-in-depth gap for non-browser clients.
- **Remediation:** Treat a missing `Origin` **and** `Referer` (and missing/`none` `Sec-Fetch-Site`) as a
  reject for state-changing methods, or require a CSRF token.

#### L8 — `POST /api/episodes/publishers` validates input manually (no zod)

- **Severity:** Low
- **Affected:** `app/api/episodes/publishers/route.ts:13-28`
- **Description:** The handler manually coerces `body.userId` to a trimmed string and checks presence,
  while the rest of the codebase uses zod schemas. Authorization is correctly enforced downstream
  (`grantPublishingPermission` is admin-only), so this is a consistency/robustness gap, not a bypass.
- **Remediation:** Validate the body with a zod schema consistent with the other routes.

---

## Appendix A — Hardening notes (outside the primary threat model)

- **Insider / compromised-admin, no MFA** — see M4: an admin password is a single point of failure.
- **Secrets governance / infra** — Cloudflare cache-purge and zone-read API credentials, Doppler config
  hygiene, R2 bucket policy, and Postgres server hardening were **not** in scope (static source review).
  A prior operational note records that the existing Doppler Cloudflare tokens lack
  `Zone:Cache Purge`/`Zone:Read`; that is an operational, not application, item.
- **Supply chain** — no `npm audit`/SCA/SBOM was performed.
- **Payment webhooks** — `app/api/payments/webhooks/[provider]/route.ts` is intentionally unauthenticated;
  its security depends on provider signature verification (out of scope for this review, but the standard
  correct pattern).

## Appendix B — Positive controls summary

| Control | Where |
|---------|-------|
| Registration forces `learner` (route override) | `app/api/auth/register/route.ts:14-18` |
| Role grant/revoke admin-only + self-lockout guard | `auth-service.ts:217-278` |
| User-enumeration resistance (dummy hash, neutral reset) | `auth-service.ts:170-179,410-467` |
| Session cookies httpOnly/Lax/Secure + short TTLs | `auth-http.ts:12-48`, `auth-config.ts:4-6` |
| Refresh rotation + 30 s grace + revocation checks | `auth-service.ts:191-209,357-389` |
| Reset/change revoke other sessions | `auth-service.ts:492-499,690-699` |
| All admin APIs authenticate + service-level admin assertion | `app/api/admin/**`, admin console services |
| Public reads limited to published data | content/episodes routes, `archive/search` |
| Media path-traversal sanitization + active-type blocklist | `media-service.ts:86-106`, `buildObjectKey` |
| Security headers + no `x-powered-by` | `next.config.ts:3-14` |
| Auth rate limiting with hashed identifiers | `auth-rate-limit.ts:12-59` |
| RLS enabled on all tables; Supabase anon/authenticated revoked | `migrations/2026120316*_app_role_policies.cjs` |

## Appendix C — API route authorization matrix (summary)

All state-changing routes authenticate via the `okkhor_access` cookie and enforce role checks at the
service layer unless noted. Public-by-design routes: `POST /api/auth/{login,register,password-reset/*}`,
`GET /api/{archive/search,health,health/ready}`, published-only `GET` on content/episodes,
`POST /api/analytics/events`, `POST /api/payments/webhooks/[provider]` (signature-verified), and the HLS
playlist broker `GET /api/media/hls/[episodeId]/master.m3u8` (membership-gated). No state-changing route
was found to lack both authentication and authorization.

- Admin-only: `admin/tasks`, `admin/users/[id]/roles`, `community/moderation/*`, `content/reviews/*`,
  `curriculum`, `episodes/publishers`, `episodes/reviews/*`, `media/**`, `operational-calendar/*`,
  `payments` (ledger), `verification/applications/*`, `video`.
- Authenticated member (any role): `auth/*` (owner-scoped), `community/threads*`, `library*`,
  `membership`, `notifications*`, `sessions*`, `settings`, `search`, `stream/events`, `watch/progress`,
  `feedback`, `verification/application`, `content/items` (POST/PATCH, author-only), `episodes`
  (POST/PATCH, staff-only), `payments/checkout`.

---

*Prepared via static source review on branch `development` (HEAD 94d43b7) per the approved design spec.
This report contains findings and remediation guidance only; no code was changed. Severity was assigned
by exploitability × impact × reachability for the external-attacker + privilege-escalation threat model.*
