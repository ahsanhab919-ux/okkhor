# Okkhor Security Audit — Authentication, Admin Panel, Content Management & Platform Control

- **Date:** 2026-12-04
- **Status:** Approved — 2026-12-04
- **Author:** brainstorming session (user-directed)
- **Scope:** a **static source-level** security audit producing a **findings report only** across four
  components — (1) the authentication system, (2) admin-panel access control, (3) admin-panel content
  management, and (4) platform-wide archive/config control. No code changes, no live probing.

## 1. Problem

Okkhor reaches production without an independent security review of its most privileged surfaces.
The platform enforces all authorization in the application layer (`src/modules/*/domain/*-authorization.ts`)
over a database whose RLS policies are placeholders (`USING (true)` / `WITH CHECK (true)`), so any gap
in a route handler, layout, or middleware check is directly exploitable. The four components in scope
are the highest-value targets: compromise of authentication or an admin surface yields full control of
the archive and platform configuration.

The codebase has never been reviewed end-to-end against a threat model. Candidate weaknesses were
observed during reconnaissance (§11) but none are graded, evidenced, or prioritized. This audit
converts that reconnaissance into a severity-ranked report with exact file references and exploit paths.

## 2. Goals

1. A severity-ranked findings report covering the four requested components.
2. Every finding cites an exact `file:line` and a plausible, step-by-step exploit path consistent with
   the threat model (§5).
3. Cross-cutting root causes are identified, not just individual symptoms (e.g. authorization
   duplicated per page with no root admin layout; app-layer-only authorization over permissive RLS).
4. Positive controls that are correctly implemented are recorded, so the report is balanced.
5. Confidence is explicit: each finding is graded for reachability, and anything unverifiable by static
   reading is downgraded to a hardening note rather than asserted as a vulnerability.

## 3. Non-goals

- **Remediation / code changes.** Out of scope; the deliverable is findings only. Fixes, if wanted,
  go through a separate `writing-plans` cycle after the report.
- **Live / dynamic testing.** No probing of `qa.okkhor.io` or any running environment, no authenticated
  admin walkthrough, no DAST/fuzzing.
- **Dependency / supply-chain scanning** (`npm audit`, SCA, SBOM) — not read from source review.
- **Infrastructure configuration audit** — Cloudflare zone/WAF/cache, Doppler secrets governance, R2
  bucket policy, Postgres server hardening, network/TLS posture.
- **Insider/admin-misuse and compromised-credential scenarios** as primary findings (recorded only as
  hardening notes).
- **Performance, accessibility, SEO, i18n.**

## 4. Decisions log

| # | Decision | Chosen |
|---|----------|--------|
| 1 | Deliverable | Findings report only (no fixes) |
| 2 | Audit depth | Static source review (no live probing) |
| 3 | Threat model | External unauthenticated + authenticated privilege escalation |
| 4 | Methodology | A+B hybrid — component-structured review with attack-path severity |
| 5 | Severity scale | Critical / High / Medium / Low / Info (impact × exploitability × reachability) |
| 6 | Artifact location | `docs/superpowers/specs/2026-12-04-security-audit-design.md` on `development` |

## 5. Threat model & trust boundary

Two adversaries drive severity:

1. **Unauthenticated external attacker** — reaches any public route/API, holds no session cookie.
2. **Authenticated low-privilege user** — holds a valid `learner` or `scholar` session and attempts to
   reach `admin`-only functionality, modify another user's data, or read data outside their scope.

Roles are `learner | scholar | admin` (`src/modules/identity/domain/auth-types.ts:1`). The trust
boundary is *cross-role and cross-user* reach. **Insider/admin misuse** and **compromised-admin-credential**
risks (session theft, CSRF, absent MFA) are recorded as hardening notes, not graded as primary findings —
though any control that also raises external exploitability is graded normally.

## 6. Methodology (A+B hybrid)

For each of the four components:

- **Inventory** the code paths — routes (`app/api/**`), pages/layouts (`app/admin/**`,
  `app/(okhor)/**`), middleware (`middleware.ts`), domain authorization predicates, application
  services, and schemas.
- **Identify the trust boundary** the path is supposed to enforce (unauthenticated → authenticated,
  lower role → admin, user → other user).
- **Check controls** per component against an OWASP-aligned checklist: authentication, session
  management, authorization, CSRF, input validation, file upload, rate limiting, security headers,
  secret handling, and RLS.
- **Trace each candidate gap to an exploit path** — a concrete attacker sequence — to set severity by
  *reachability* rather than by checklist presence. Gaps that cannot be reached by adversary 1 or 2 are
  recorded as hardening notes.

The report skeleton is component-structured (§7); severity is assigned from the attack-path analysis.

## 7. Report structure

- Executive summary + risk counts by severity
- Cross-cutting root causes
- **Section 1 — Authentication:** credential validation (bcrypt, password policy, user-enumeration
  protection), registration/login/logout, session model (access/refresh cookies, `auth_sessions`,
  refresh rotation + grace), password reset, MFA status, rate limiting, and common authn
  vulnerabilities (session fixation, token replay, enumeration).
- **Section 2 — Admin panel access control:** route/layout gating, middleware + edge checks, role
  predicates, non-admin reachability of restricted pages and APIs, and the "restricted vs redirect"
  behavior.
- **Section 3 — Admin content management:** content CRUD, tags, media/image upload (presign → complete),
  publish/review transitions, disciple/discipline-related operations, and any content-modification
  capability reachable from the admin panel.
- **Section 4 — Platform control:** archive-system control (content listing/publication, categories),
  platform/overall configuration, admin task + role-grant endpoints, settings, and the validation
  boundaries guarding each administrative action.
- Appendix A — hardening notes (insider/admin-compromise, infra, supply chain)
- Appendix B — positive controls verified

## 8. Severity framework

| Severity | Reachability × impact |
|----------|----------------------|
| **Critical** | Reachable by an adversary in the threat model with no special conditions, leading to full platform/archive control or auth bypass. |
| **High** | Reachable privilege escalation, cross-user data access, or admin-function access with limited preconditions. |
| **Medium** | Real weakness requiring a precondition (specific config, timing, or chaining) or with bounded impact. |
| **Low** | Defense-in-depth gap or hardening item with marginal direct impact. |
| **Info** | Observation, design note, or product gap with no direct security impact. |

## 9. Finding template

Each finding uses:

```
ID · Title · Severity · Component · Affected files:lines ·
Description · Exploit path (attacker steps) · Evidence (quote/reference) ·
Recommended remediation · References
```

## 10. Deliverable & verification

- **Deliverable:** this spec plus the finalized findings report, committed to `development`.
- **Verification rule:** a finding is only graded Low or above if it has (a) an exact source reference
  and (b) a plausible exploit path for adversary 1 or 2. Otherwise it is demoted to a hardening note.

## 11. Preliminary findings register (candidates — to be confirmed & graded)

Observed during reconnaissance; each is re-verified against the §9 template during execution. Severity
shown is *provisional*.

| # | Component | Candidate finding | Reference | Prov. |
|---|-----------|-------------------|-----------|-------|
| P1 | Cross-cutting | No `Content-Security-Policy` header set | `next.config.ts` (headers block) | Med |
| P2 | Auth | CSRF check allows requests with **no** `Origin`/`Referer` | `middleware.ts` (~L22-124) | Med |
| P3 | Auth | `getClientIdentifier()` trusts the **rightmost** `x-forwarded-for` hop | `src/modules/identity/api/auth-http.ts` (~L12-85) | Med |
| P4 | Auth | No real MFA/2FA/TOTP — demo OTP compared client-side only | `src/modules/identity/ui/phone-auth-flow.tsx` (L20, L154) | Med |
| P5 | Auth | Rate limiting **fails open** on store outage | `src/modules/identity/application/auth-rate-limit.ts` (+ ephemeral-store) | Med |
| P6 | Auth | Refresh-token hash compared with `===` (non-constant-time) | `src/modules/identity/application/auth-service.ts` (~L357) | Low |
| P7 | Auth | Hardcoded dev JWT fallback secret | `src/modules/identity/domain/auth-config.ts` (L4-29) | Info (dev-only) |
| P8 | Auth | No email/phone verification; moderate password policy | auth register/reset paths | Med/Low |
| P9 | Admin panel | No root `app/admin/layout.tsx` — every page must self-gate | `app/admin/**` | Med |
| P10 | Admin panel | Edge middleware checks JWT *presence* only — not admin role, not session revocation | `middleware.ts` (matcher) | Med |
| P11 | Admin panel | `admin-console` layout renders "Restricted" instead of redirecting non-admins | `app/(okhor)/admin-console/layout.tsx` (L29) | Low |
| P12 | Platform control | RLS policies fully permissive — authorization is app-layer only | `migrations/20261203160000_app_role_policies.cjs` | Med |
| P13 | Content mgmt | `listContentItems()` returns all items incl. drafts with **no** auth check | `src/modules/content/application/content-service.ts` (~L279) | Med |
| P14 | Content mgmt | Client-declared media `Content-Type` never verified against object bytes | `src/modules/media/application/media-service.ts` (~L86-106) | Med |
| P15 | Content mgmt | `tags` array has no per-tag length cap | `src/modules/content/domain/content-schemas.ts` (~L11) | Low |
| P16 | Platform control | `POST /api/episodes/publishers` manually validates `body.userId`, **no zod** | `app/api/episodes/publishers/route.ts` (L13-36) | Low |
| P17 | Content mgmt | No discipline entity/table/CRUD — `discipline` is a free-text string | `src/modules/episodes/domain/episode-schemas.ts` (~L61) | Info |
| P18 | Content mgmt | `registrationSchema` still *accepts* a `roles` array (route overrides it) | `app/api/auth/register/route.ts` (L16) + schema | Low |

Positive controls already observed (to be confirmed in Appendix B): forced `roles:["learner"]` on
registration; dummy-hash comparison for user-enumeration resistance; refresh rotation with a 30 s grace;
session-revocation check in `getSessionFromAccessToken()`; role-grant/revoke requiring an `admin` actor;
upload content-type allow/deny list; object-key path-traversal sanitization; per-module admin predicates
on admin pages and task/role APIs; security headers (`nosniff`, `X-Frame-Options`, HSTS, Referrer-Policy,
Permissions-Policy).
