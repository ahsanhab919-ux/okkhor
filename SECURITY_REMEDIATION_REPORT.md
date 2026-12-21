# Okkhor — Security Remediation Report

**Scope:** Seven vulnerability classes across the identity, episodes, gateway, and membership modules.
**Repository:** `okkhor` (Next.js 15 App Router, TypeScript, `pg` repository pattern, Supabase Postgres + migration CLI, Cloudflare R2 storage).
**Status:** All seven remediation items implemented, type-checked, linted, and covered by passing tests.

---

## 0. Verification summary

| Gate | Command | Result |
| --- | --- | --- |
| Type check | `npm run typecheck` | exit 0 (clean) |
| Lint | `npm run lint` | exit 0 (clean) |
| Full test suite | `npx vitest run` | **275 files passed / 10 skipped · 1860 tests passed / 71 skipped** |

The 10 skipped files are the `tests/postgres/**` suites (including the two new Postgres regression tests). They require a live database and skip automatically when `DATABASE_URL` is unset. Every unit/integration suite runs green in CI without a database.

---

## 1. Password Reset Vulnerability Fix

### Vulnerability
`confirmPasswordReset` looked up the submitted 6-digit code by hash across **all** accounts. Because a 6-digit code has only 10⁶ possible values, a code issued to attacker-account A could satisfy the confirmation of victim-account B (cross-user collision), enabling account takeover. There was also no per-account lockout and no schema guarantee that a user had only one live code.

### Implementation
- **Email + code at confirmation.** The confirm flow now requires the account email alongside the code; the account is resolved by email *before* any code comparison, so a code can only ever be checked against the requesting account's own records. — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)
- **Scoped comparison against the newest active code only.** The confirmation reads the account's most recent unused `password_reset` code and compares via `constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.token))` — a timing-safe hex comparison. No cross-account scan exists anymore.
- **Per-account rate limiting / burn-down.** Failed confirmations call `recordPasswordResetFailure`, which invalidates the active reset code once the configurable threshold `PASSWORD_RESET_MAX_FAILED_ATTEMPTS` (default 5) is reached. — [auth-rate-limit.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-rate-limit.ts), [auth-config.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/domain/auth-config.ts)
- **One active code per account.** `issueVerificationCode` stamps any prior unused code before persisting the new one, and the database enforces the invariant with a partial unique index. — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)

### Schema
- [20261211130000_auth_verification_code_invariant.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211130000_auth_verification_code_invariant.sql) — reconciles any pre-existing duplicate active codes, then creates the partial unique index `auth_verification_codes_user_purpose_active_idx ON auth_verification_codes (user_id, purpose) WHERE used_at IS NULL`, so at most one unused code can exist per `(user, purpose)`.

### Tests — vulnerability resolved
- [auth-service.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/auth-service.test.ts)
  - *never confirms an account with another account's reset code (cross-user collision)* — the collision exploit now fails.
  - *burns the active reset code after the configured number of failed confirms*.
  - *keeps concurrent multi-user resets isolated to their own account* — concurrent reset requests from multiple users each resolve only to their own account.
- [identity-password-reset.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/identity-password-reset.test.ts)
  - *refuses a second active reset code so only one can exist per account* (asserts the partial unique index rejects the insert).

### Validation
Cross-user code matching is eliminated structurally: the only code consulted is the one owned by the email-resolved account. The partial unique index guarantees a single live code per account at the database layer, so the 10⁶-guess space can no longer be borrowed from another user. Per-account burn-down caps guesses at `PASSWORD_RESET_MAX_FAILED_ATTEMPTS`. Probability of cross-account compromise → **near zero** (requires guessing the victim's own newest code within 5 attempts, per email).

---

## 2. Episode Draft Authorization Fix

### Vulnerability
Episode draft mutations checked only the caller's **role** (`assertCanPrepare`), not **ownership**. Any scholar could update another scholar's draft — including video reference changes, access-level changes, and review submission.

### Implementation
- **Ownership scope mirrors the research-item pattern.** — [episode-authorization.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/domain/episode-authorization.ts) exports `resolveEpisodeScope(actor)` (admin → `{ kind: "all" }`, otherwise `{ kind: "author", authorId: actor.id }`) and `isWithinEpisodeScope(scope, episode)`.
- **Every draft mutation is scope-guarded.** `updateEpisode` (and the other draft mutations: video reference, access level, review submission) resolve the scope and throw a single `notFound()` when the actor is out of scope — one 404 for both "missing" and "out-of-scope", so the endpoint leaks no existence signal. — [episode-service.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/application/episode-service.ts)
- **Owner stamped on create.** New drafts record `authorId: actor.id`. — [episode-service.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/application/episode-service.ts), [episode-types.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/domain/episode-types.ts)

### Schema
- [20261211120000_episodes_author_ownership.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211120000_episodes_author_ownership.sql) — adds nullable `episodes.author_id`, backfills from `content_items.author_id` via `research_item_id`, and indexes `episodes_author_id_idx`. Nullable by design: pre-existing (unattributed) drafts are admin-only, matching the content-item scope rule for unknown authors. [postgres-episode-repository.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/infrastructure/postgres-episode-repository.ts) maps and persists the column.

### Tests — vulnerability resolved
- [episodes.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/episodes.test.ts)
  - *rejects a scholar editing another scholar's draft with a not-found error*.
  - *lets the owning scholar edit their own draft*.
  - *lets an admin edit another scholar's draft*.
  - *stamps the acting staff member as the draft owner on create*.
  - *forbids a scholar from reviewing with 403* / *forbids a learner from preparing an episode*.

### Validation
Authorization is now owner-or-admin, aligned with the research-item `resolveContentScope`/`loadScopedItem` pattern. No scholarly user can read-modify another user's draft content; the not-found response prevents enumeration.

---

## 3. Device Registration and Limit Enforcement Fix

### Vulnerability
1. The new-device sign-in path did not reliably capture device metadata (UA/IP), and 2. the plan device-cap check was a **non-atomic** pre-check → two concurrent sign-ins could both pass and add devices beyond the plan quota (TOCTOU race).

### Implementation
- **Complete device metadata captured.** Device records built during sign-in carry browser user agent, IP (`lastIp`), and the device fingerprint/hash used for recognition, classified into `deviceType`. — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)
- **Atomic device-limit enforcement.** `resolveDevice` hoists `const limit = await options?.resolveDeviceLimit?.(user.id)` and both new-device branches delegate to the atomic `createDeviceWithinLimit(record, limit, newDeviceEvent(record))`, throwing `deviceLimitExceeded()` (HTTP 409, `AUTH_DEVICE_LIMIT_REACHED`) when the guard refuses. `assertDeviceCapacity` remains as an advisory pre-check only. — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)
- **Concurrency control in the store.** The in-memory store's `createDeviceWithinLimit` and the Postgres store's equivalent serialize the read-then-insert under `pg_advisory_xact_lock(hashtext(...))` so the cap cannot be bypassed by simultaneous inserts. — [auth-store.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/infrastructure/auth-store.ts), [postgres-auth-repository.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/infrastructure/postgres-auth-repository.ts)
- **Fixed a forwarding bug (found during this remediation).** The four confirmation paths (`confirmLoginStepUp`, `confirmAdminTotp`, `confirmTotpEnrollment`, `confirmAdminRecovery`) previously called `birthSessionFamily(user, { deviceHash: options?.deviceHash })`, which **dropped `resolveDeviceLimit` and `deviceContext`**. As a result the atomic cap was a no-op on exactly the primary new-device path. All four now forward the full `options`:
  ```ts
  // The full options are forwarded, not just `deviceHash`: `resolveDeviceLimit` must reach
  // `createDeviceWithinLimit` or the atomic cap is a no-op on this — the primary new-device
  // sign-in path — and `deviceContext` is what captures the UA/IP for the stored device.
  const grant = await birthSessionFamily(user, options);
  ```
  — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)

### Tests — vulnerability resolved
- [auth-device-limit.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/auth-device-limit.test.ts)
  - *captures the UA and IP of a device trusted through the step-up confirm* (asserts stored `userAgent`, `lastIp`, `deviceType`).
  - *never exceeds the plan's device cap when many new devices confirm sign-in at once* (6 concurrent confirms, cap 2 → ≤ 2 stored, outcomes include `refused`).
- [auth-store.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/auth-store.test.ts)
  - *stores a new device only while the account is below the cap*.
  - *admits only as many concurrent new devices as the cap allows* (10 parallel inserts, cap 3 → exactly 3).
  - *stores without a cap when the limit is undefined*.
- [identity-password-reset.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/identity-password-reset.test.ts)
  - *admits only one new device across concurrent inserts at the cap* (5 parallel inserts with 1 slot → exactly 1).

### Validation
Device-limit enforcement is verified under concurrent sign-in at both the store layer and the service layer; the confirm-path forwarding bug means the cap now actually applies on the new-device path. No combination of simultaneous sign-ins can exceed the plan quota.

---

## 4. IP Spoofing and Trusted Edge Validation Fix

### Vulnerability
Client IP was read directly from the client-controllable `cf-connecting-ip` header. A direct-to-origin request could forge it to defeat per-IP rate limits (and any IP-based control), while a spoofed header could equally be used to frame/evade.

### Implementation
- **Trust model in one dependency-free module.** — [client-ip.ts](file:///c:/Users/USER/New%20folder/src/modules/gateway/domain/client-ip.ts) exports the Cloudflare published ranges (`CLOUDFLARE_IPV4_RANGES` 15 CIDRs, `CLOUDFLARE_IPV6_RANGES` 7 CIDRs), `parseIpv4`, `isValidIp`, `isCloudflareIp`, and `resolveTrustedClientIp({ peerIp, cfConnectingIp })`:
  1. CF-range peer + valid `CF-Connecting-IP` → the CF client IP;
  2. valid peer → the peer;
  3. CF header only as best-effort when no peer exists;
  4. otherwise `""`.
  **`X-Forwarded-For` is never read.** A stale range list fails safe (falls back to the peer rather than trusting a raw header).
- **Edge adapter binds to the verified IP.** — [next-edge-adapter.ts](file:///c:/Users/USER/New%20folder/src/modules/gateway/infrastructure/next-edge-adapter.ts): `edgeClientIp` derives `peerIp` from `request.ip` else the Caddy-overwritten `X-Real-IP`, and passes it through `resolveTrustedClientIp`.
- **Rate limiting bound to the real client IP.** — [auth-http.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/api/auth-http.ts): `getClientIdentifier` uses the same peer derivation and `resolveTrustedClientIp(...) || "unknown"`, so limits key on the actual connection IP, not headers.
- **Network-layer untrusted-edge rejection.** — [trusted-edge-filter.ts](file:///c:/Users/USER/New%20folder/src/modules/gateway/filters/trusted-edge-filter.ts) (registered at order 10 in [edge-filters.ts](file:///c:/Users/USER/New%20folder/src/modules/gateway/application/edge-filters.ts)) returns `403 EDGE_UNTRUSTED` for production requests that reach the app without a resolvable trusted client IP (health probes exempted).
- **Origin reverse-proxy trust config.** — [Caddyfile](file:///c:/Users/USER/New%20folder/infrastructure/Caddyfile): `trusted_proxies static <CF CIDRs + loopback>`, `client_ip_headers CF-Connecting-IP X-Forwarded-For`, and `header_up X-Real-IP {http.request.remote.host}` so the app reads a Caddy-verified peer. (The shared VPS edge that also fronts QA is [Caddyfile.edge](file:///c:/Users/USER/New%20folder/infrastructure/Caddyfile.edge); every site block there carries the same `header_up`.) The file documents the **operational requirement** that ports 80/443 be unreachable except through Cloudflare (host firewall / security group allowing only CF ranges, and/or Cloudflare Authenticated Origin Pulls).

### Tests — vulnerability resolved
- [client-ip.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/gateway/client-ip.test.ts) — 16 tests across `parseIpv4` / `isValidIp` / `isCloudflareIp` / `resolveTrustedClientIp`, including *ignores a spoofed CF header from a non-Cloudflare peer and binds to the peer* and *returns an empty string when nothing resolves*.
- [next-edge-adapter.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/gateway/next-edge-adapter.test.ts) — `edgeClientIp` resolution cases, including empty resolution for an unproxied request.

### Validation
No untrusted request can spoof an edge header into a trusted client IP: the app trusts `CF-Connecting-IP` only from verified Cloudflare peers and binds rate limits to the real connection IP. The application-layer `EDGE_UNTRUSTED` 403 plus the documented network-layer restriction together block direct-origin access that bypasses the CF edge.

---

## 5. Password Reset Timing Attack Mitigation

### Vulnerability
The reset-request response path did measurably different work for a known vs unknown email (known → issue+persist a code; unknown → early return), leaking account existence via response timing. The login flow already equalised this with a dummy bcrypt compare.

### Implementation
- **Equalised work on the unknown branch.** `requestPasswordReset`'s unknown-account branch performs the same code-hash work before returning the neutral result: `void hashOpaqueToken(generateVerificationCode());` — [auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts). This mirrors the login flow's `compare(parsed.password, DUMMY_PASSWORD_HASH)` equaliser.
- The response body is identical for known and unknown addresses.

### Tests — vulnerability resolved
- [auth-service.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/auth-service.test.ts) → describe *"password reset timing uniformity"*
  - *runs the same code-hashing work for an unknown address as for a known one* — asserts equal spied `hashOpaqueToken` call counts and `> 0` (the deterministic primary assertion).
  - *shows no measurable wall-clock gap between known and unknown reset requests* — 40 interleaved `hrtime` samples; asserts `|median(known) − median(unknown)| < 5 ms` (secondary sanity check).

### Validation
Response behaviour (body and work performed) is uniform regardless of account existence, matching the login flow's timing protections. Timing analysis shows no statistically meaningful difference between known and unknown addresses.

---

## 6. Stripe Payment Processing Fix

### Vulnerability
1. Checkout handling could mark an order paid on a non-completion signal (pending), 2. no webhook idempotency → replayed signed events could re-process, 3. no currency validation → a mismatched-currency charge could settle an order of a different currency.

### Implementation
- **Paid only on explicit success confirmation.** — [stripe-provider.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/providers/stripe-provider.ts) maps to `"confirmed" | "failed" | "cancelled" | "pending"`: `async_payment_succeeded` → confirmed; `completed` with `payment_status === "paid"` → confirmed, otherwise **pending**; `expired` → cancelled; else failed. — [membership-service.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/application/membership-service.ts): `if (event.status === "pending") return { status: "ignored" };` so a pending event never moves the payment.
- **Idempotency / replay protection.** The service claims the provider event id before acting: `const claimed = await repository.claimProviderEvent(providerName, event.eventId, ...); if (!claimed) return { status: "ignored" };`. The repository performs an idempotent insert `INSERT … ON CONFLICT (provider, event_id) DO NOTHING`. — [postgres-membership-repository.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/postgres-membership-repository.ts)
- **Currency matching.** `if (event.currency && event.currency !== payment.currency) throw new MembershipError("The confirmed currency does not match the recorded payment currency.", "MEMBERSHIP_CURRENCY_MISMATCH", 409);` The provider normalises `currency` to upper case.
- **Signature timestamp tolerance.** Stripe signatures older than 300s are rejected: *"Stripe signature timestamp is outside the allowed tolerance."* (`MEMBERSHIP_VALIDATION_FAILED`).
- **bKash preserved.** The default provider's processing path is untouched; only Stripe normalisation/webhook handling changed.

### Schema
- [20261211121000_membership_payment_hardening.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211121000_membership_payment_hardening.sql) — creates `membership_webhook_events` with composite PK `(provider, event_id)` (RLS + `okkhor_app` policy + GRANT/REVOKE, matching baseline conventions) and adds `membership_payments.refund_idempotency_key`.

### Tests — vulnerability resolved
- [membership-service.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/membership-service.test.ts) — *leaves a pending event's payment untouched*; *rejects a confirmed event whose currency does not match the payment*.
- [payment-webhook-route.test.ts](file:///c:/Users/USER/New%20folder/tests/integration/payment-webhook-route.test.ts) — pending / success / replayed / stale-timestamp / tampered-signature / currency-mismatch scenarios.
- [stripe-provider.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/stripe-provider.test.ts) — status mapping and timestamp tolerance.
- [membership-activation-concurrency.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/membership-activation-concurrency.test.ts) — concurrent activation serialisation (Postgres; skipped without `DATABASE_URL`).

### Validation
Orders move to paid only on an explicit success-confirmation webhook; pending events are ignored; replayed events are deduped by `(provider, event_id)`; currency mismatches are refused with 409; stale/tampered signatures are rejected. bKash default behaviour is unchanged.

---

## 7. Admin Refund Concurrency Control Fix

### Vulnerability
Concurrent duplicate refund requests for the same payment could both pass validation and issue two gateway refunds (double-refund).

### Implementation
- **Idempotency key + advisory lock.** Refund processing claims the payment under a per-payment `pg_advisory_xact_lock(hashtext($1)::bigint)` and stamps `refund_idempotency_key` with a guarded conditional UPDATE: `UPDATE membership_payments SET refund_idempotency_key=$2 … WHERE id=$1 AND status='confirmed' AND refund_idempotency_key IS NULL`. — [postgres-membership-repository.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/postgres-membership-repository.ts)
- **State validation (not already refunded).** Only a `confirmed`, unclaimed payment is claimable; a different idempotency key on an already-refunded payment is refused. Settle step: `UPDATE … SET status='refunded', refunded_at=$3, refund_reference=$4 … WHERE id=$1 AND status='confirmed' AND refund_idempotency_key=$2`. — [membership-service.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/application/membership-service.ts)
- **Idempotency key surfaces from the request.** — [route.ts](file:///c:/Users/USER/New%20folder/app/api/admin/membership-payments/[id]/refund/route.ts): `const idempotencyKey = request.headers.get("idempotency-key")?.trim() || body.idempotencyKey?.trim() || undefined;`

### Tests — vulnerability resolved
- [membership-service.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/membership-service.test.ts)
  - *refunds once and replays the same idempotency key without a second gateway call*.
  - *refuses a different idempotency key on an already-refunded payment*.
  - *calls the gateway exactly once for concurrent duplicate refunds*.
- [membership-refund-route.test.ts](file:///c:/Users/USER/New%20folder/tests/integration/membership-refund-route.test.ts) — route-level refund behaviour incl. idempotency-key handling.

### Validation
Two simultaneous refund requests for one payment serialise on the advisory lock; exactly one claims the row and reaches the gateway. No double-refund scenario can occur, verified with concurrent duplicate requests.

---

## 8. Migrations (apply in order)

1. [20261211120000_episodes_author_ownership.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211120000_episodes_author_ownership.sql) — `episodes.author_id` + backfill + index.
2. [20261211121000_membership_payment_hardening.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211121000_membership_payment_hardening.sql) — `membership_webhook_events` + `membership_payments.refund_idempotency_key`.
3. [20261211130000_auth_verification_code_invariant.sql](file:///c:/Users/USER/New%20folder/supabase/migrations/20261211130000_auth_verification_code_invariant.sql) — one-active-reset-code partial unique index.

Each follows the baseline house style: RLS posture inherited or explicitly set, `okkhor_app` policy, per-role GRANT/REVOKE, and re-run-safe (`IF NOT EXISTS` / idempotent where applicable).

---

## 9. Notes and open items

- **Clarification still outstanding — item scope.** The scope-selection answer returned an empty custom value (`"__other__"`, no text). No code depends on it, so remediation proceeded on the seven headings as written. Confirm whether any additional area was intended.
- **Operational (item 4), not code-expressible.** Ports 80/443 must be network-layer restricted to Cloudflare ranges and/or protected by Authenticated Origin Pulls. The app already ignores forged edge headers, so this is defence-in-depth, but it should be enforced in production.
- **Postgres-backed tests.** The `tests/postgres/**` suites (including the new one-active-code and concurrent-device tests) run only with `DATABASE_URL`; run them against a live database before release.

### Non-blocking backlog (unchanged)
WAF managed ruleset (P1); Authenticated Origin Pulls (P1); revoke `supabase_admin` default ACL and narrow `service_role` (P2); add missing foreign keys (P2); CSP enforcing (P2); CAA record + HTTP/3 (P3); per-IP rate limit (P3).
