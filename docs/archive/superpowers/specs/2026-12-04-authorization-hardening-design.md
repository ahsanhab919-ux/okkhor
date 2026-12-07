# Okkhor Authorization Hardening (SP1) — Design

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** remediate the authorization findings from the 2026-12-04 security audit — **M1** (cross-author
  draft disclosure / IDOR), **M2** (role escalation via the registration schema), **M3** (permissive RLS —
  decision + compensating controls), **L6** (no root admin gate), **L7** (edge middleware does not check
  role). Code changes are **not** part of this document; it is the design that the implementation plan
  will follow.

> Source report: `docs/security/2026-12-04-security-audit-report.md`
> Predecessor spec: `docs/superpowers/specs/2026-12-04-security-audit-design.md`

## 1. Problem

The audit found no Critical or High issue for the stated threat model, but four Medium findings plus two
Low findings share one root cause: **authorization is enforced at many separate points with no single
choke point**, over a database whose RLS policies are intentionally permissive
(`USING (true)` / `WITH CHECK (true)` for `okkhor_app`). Concretely:

- **M1** — `listContentItems()` and `getContentItem(id)` (`src/modules/content/application/content-service.ts`)
  return items of **any** author and **any** status to any caller. `app/studio/page.tsx` renders the list
  unfiltered and `app/studio/[id]/page.tsx` loads any id into the editor, so a `scholar` can read every
  other author's unreleased drafts. Writes are already owner-or-admin, so this is a read disclosure.
  `app/profile/page.tsx` already filters by author — the correct pattern exists but was not applied
  uniformly.
- **M2** — `registrationSchema.roles` (`src/modules/identity/domain/auth-schemas.ts`) accepts
  `admin`; `registerUser()` writes `parsed.roles` verbatim. The **only** thing preventing self-assigned
  admin today is the route-level override (`{ ...body, roles: ["learner"] }`) in
  `app/api/auth/register/route.ts`. Any future call path without that override is free admin.
- **M3** — RLS is enabled on all 34 business tables but fully permissive, so a single application-layer
  miss is a full-data compromise. The DB provides no backstop.
- **L6** — there is no `app/admin/layout.tsx`; each admin page re-implements its own gate and renders a
  "Restricted" shell instead of redirecting.
- **L7** — the edge middleware verifies JWT *presence* for `/admin/*` but not the `admin` role.

## 2. Goals

1. **M1:** make all authoring reads actor-scoped through a single reusable helper, so a non-admin author
   can never read another author's non-published content, and the rule lives in one place.
2. **M2:** make it impossible to create a user with self-assigned roles except through an explicit,
   trusted provisioning path — the invariant lives with the business rule, not a caller's override.
3. **M3:** record the app-layer-authorization decision in an ADR and back it with compensating controls
   (repository-level scoping + tests), instead of a per-request DB session-context refactor.
4. **L6/L7:** establish a single root admin gate (redirect) plus an edge role check, keeping the existing
   per-page checks as defense-in-depth.

## 3. Non-goals

- **MFA / real OTP / phone-email verification** (M4, L5, L10, L12, L13) — deferred to **SP2**.
- **Discipline-category catalog** (I1) — deferred to **SP3**.
- **Transport/input hardening** (L1 CSP, L2 CSRF, L3 XFF, L4 timing-safe compare, L8 un-zod'd route,
  L9 tag length, L11 media content-type) — deferred to **SP4**.
- **A database RLS rewrite** (per-request `SET LOCAL` session context across all repositories) — explicitly
  rejected for this threat model (see §6.3 and ADR-011).
- **Backward-compatibility shims** — Okkhor has no external API consumers; interfaces change directly.

## 4. Decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | Structure as **SP1 first**, other workstreams get their own spec/plan later | Four independent subsystems; keep each spec implementable in one plan |
| D2 | Authorization stays **application-layer authoritative**; no DB RLS rewrite | Existing `pg` pool + direct `pool.query` calls make per-request session context an invasive, high-risk refactor for a Medium finding (see ADR-011) |
| D3 | M1 fixed via a **reusable scoped-access helper** (`ContentScope` + `resolveContentScope` + `isWithinScope`) | One choke point; future helpers cannot silently repeat the mistake |
| D4 | **Split registration from provisioning**: self-service creates `learner` only; a trusted `provisionUser` sets roles | The invariant lives with the business rule; no caller-discipline dependency |
| D5 | **Root admin gate + edge role check**; "Restricted" shell becomes a redirect | Consistency + defense-in-depth; matches audit L6/L7 |
| D6 | Record the RLS decision in **ADR-011** with tests as the compensating control | Makes the intentional choice explicit and reviewable |

## 5. Threat model (SP1 scope)

- **Adversary A — authenticated `scholar`:** must not read another author's drafts (M1), must not
  self-assign a role (M2).
- **Adversary B — unauthenticated / non-admin:** must not reach admin surfaces (L6, L7).
- **Adversary C — authenticated `learner`:** unchanged; still cannot reach `/studio` (role-gated) or admin
  surfaces.
- **Recorded, not addressed here:** insider admin-compromise, DB credential theft (M3 is the blast-radius
  note), and the identity/OTP gaps (SP2).

## 6. Design

### 6.1 Actor-scoped content reads (M1)

**New domain helper** — `src/modules/content/domain/content-access.ts`:

```ts
export type ContentScope = { kind: "all" } | { kind: "author"; authorId: string };

export function resolveContentScope(actor: ContentAuthor): ContentScope;
// admin -> { kind: "all" }; otherwise -> { kind: "author", authorId: actor.id }

export function isWithinScope(scope: ContentScope, item: ResearchItem): boolean;
// "all" -> true; "author" -> item.authorId === scope.authorId
```

**Repository change** — `ContentRepository` (`src/modules/content/domain/content-types.ts`):

- `listItems(): Promise<ResearchItem[]>` → **`listItems(scope: ContentScope): Promise<ResearchItem[]>`**.
- `getItemById(id)` is **unchanged** (low-level fetch); the service applies the predicate.

Implementations:
- `src/modules/content/infrastructure/postgres-content-repository.ts` — add
  `WHERE author_id = $1` when `scope.kind === "author"`.
- `src/modules/content/infrastructure/content-store.ts` — filter the in-memory map by author.

**Service change** — `src/modules/content/application/content-service.ts`:

- `listContentItems(actor: ContentAuthor)` → `repo.listItems(resolveContentScope(actor))`.
- `getContentItem(actor: ContentAuthor, id: string)` → private `loadScopedItem(actor, id)`:
  `repo.getItemById(id)`; if `undefined` **or** `!isWithinScope(scope, item)` →
  `throw new ContentError("Research item not found.", "CONTENT_ITEM_NOT_FOUND", 404)` (not-found, never
  403 — no existence disclosure).
- All other single-item authoring reads (`updateContentItem`, `reviewContentItem`, `correctPublishedNotes`)
  funnel through `loadScopedItem` so the predicate is the single choke point.
- Public reads (`listPublishedItems`, `getPublishedItem`, `getPublishedItemsByIds`, …) are **unchanged**.

**Why two enforcement points (repository filter for list, service predicate for single-get):** bulk listing
must not depend on a caller remembering to filter, so the SQL/store filter is mandatory; single-item reads
need to distinguish not-found semantics, so the domain predicate is applied in the service. Both are driven
by the same `ContentScope` type, so the rule cannot drift.

### 6.2 Registration vs provisioning (M2)

- `src/modules/identity/domain/auth-schemas.ts`: **remove `roles`** from `registrationSchema` (and from
  `RegistrationInput`).
- `src/modules/identity/application/auth-service.ts`:
  - `registerUser(input)` — self-service; always writes `roles: ["learner"]`.
  - **New** `provisionUser(input: ProvisionUserInput)` — the only creator that accepts explicit `roles`
    (validated against the role enum); returns the same success shape as `registerUser`. Not reachable from
    any route handler; used by tests and seeds.
- `app/api/auth/register/route.ts`: drop the `{ ...body, roles: ["learner"] }` override — the schema is now
  the boundary. Leave a one-line comment noting the removal.
- `scripts/bootstrap-admin.ts` is **unaffected** (it uses the repository directly, not `registerUser`).
- `grantUserRole` / `revokeUserRole` (admin-only, already guarded) remain the runtime path for assigning
  roles to existing users.

### 6.3 RLS decision + compensating controls (M3)

Keep the RLS policies as they are (`migrations/20261203160000_app_role_policies.cjs`), and record the
decision in a new **`docs/adr/ADR-011-adopt-application-layer-authorization.md`** following
`docs/adr/ADR_TEMPLATE.md`. The ADR states:

- Authorization is enforced in the application/service layer over a single privileged DB role
  (`okkhor_app`); RLS is enabled but intentionally permissive, and Supabase `anon`/`authenticated` are
  revoked.
- Why not per-request RLS: repositories call `pool.query` directly (no request-scoped connection), so
  session context would require wrapping every read in an `AsyncLocalStorage` + transaction — a large,
  risky refactor disproportionate to the finding.
- **Compensating controls:** the `ContentScope` helper (SP1), repository-level scoping, an integration
  test suite that asserts privileged reads are scoped, and a documented review checklist item ("new read
  helper must accept an actor or be public-by-design").
- **Exit criteria:** revisit if the platform adds multi-tenant data or a second DB role.

### 6.4 Admin gate (L6 / L7)

- **New** `app/admin/layout.tsx` (server component): resolve the viewer; if none →
  `redirect("/auth?next=/admin")`; if the viewer is not `admin` → `redirect("/auth")`; else render
  `children`. It gates only (no shell) to avoid double-chrome with the existing per-page shells.
- `app/(okhor)/admin-console/layout.tsx`: replace the "Restricted" notice (L39–69) with the same redirect
  behaviour (keep the layout file).
- `middleware.ts`: for `/admin/:path*` and `/admin-console/:path*`, after JWT verification require the
  `admin` role claim; else redirect to `/auth`. Add a comment documenting that the edge sees the JWT only
  (no revocation check) and that the server-side gate remains authoritative.
- Existing per-page and sub-layout predicates (`canModerate`, `canReview`, `canCurate`, `canManageMedia`,
  `canManagePayments`, `canManageCommunications`, `canManageVideo`, `roles.includes("admin")`) are retained
  as defense-in-depth. All `/admin/*` and `/admin-console/*` pages require `admin`, so a blanket gate is
  correct (verified: no page in those trees is open to a non-admin role).

## 7. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Domain | `src/modules/content/domain/content-access.ts` | **new** — `ContentScope`, `resolveContentScope`, `isWithinScope` |
| Types | `src/modules/content/domain/content-types.ts` | `listItems(scope)` signature |
| Infra | `src/modules/content/infrastructure/postgres-content-repository.ts` | scope filter in `listItems` |
| Infra | `src/modules/content/infrastructure/content-store.ts` | scope filter in `listItems` |
| App | `src/modules/content/application/content-service.ts` | actor-scoped `listContentItems` / `getContentItem` + `loadScopedItem` |
| Domain | `src/modules/identity/domain/auth-schemas.ts` | drop `roles` from `registrationSchema` |
| App | `src/modules/identity/application/auth-service.ts` | `registerUser` learner-only; **new** `provisionUser` |
| Route | `app/api/auth/register/route.ts` | drop roles override |
| UI | `app/admin/layout.tsx` | **new** root admin gate (redirect) |
| UI | `app/(okhor)/admin-console/layout.tsx` | "Restricted" shell → redirect |
| Edge | `middleware.ts` | admin-role check for admin paths |
| Docs | `docs/adr/ADR-011-adopt-application-layer-authorization.md` | **new** ADR |

**Call sites to update** for the `listContentItems` / `getContentItem` signature:
`app/studio/page.tsx`, `app/studio/[id]/page.tsx`, `app/profile/page.tsx` (removes its manual `.filter`),
`app/(okhor)/scholar-os/{repository,revenue,analytics}/page.tsx`, `app/admin/{page,content,analytics,ai}/page.tsx`,
`app/api/content/items/summarize-on-submit.ts`, plus affected tests.

## 8. Testing & verification

- `tests/unit/content-access.test.ts` — **new**: `resolveContentScope` / `isWithinScope` truth table.
- `tests/unit/content-authoring.test.ts` — extend: scholar B cannot read scholar A's draft; admin reads all.
- `tests/integration/studio-pages.test.tsx` — extend: a scholar's Studio lists only their own items;
  `/studio/<other-author-id>` renders not-found.
- `tests/unit/auth-registration.test.ts` — **new**: `registerUser` ignores any `roles`; `provisionUser` sets
  them; the public register route produces only `learner`.
- `tests/integration/admin-overview-page.test.tsx` + `tests/integration/auth-middleware.test.ts` — extend:
  non-admin redirected from `/admin`; edge rejects a non-admin token on `/admin/*`.
- `tests/postgres/postgres-repositories.test.ts` — extend: `listItems(authorScope)` returns only that
  author's rows.
- **Gate:** `npm run typecheck && npm run lint && npm test` all green.

## 9. Risks & rollout

- **Signature churn:** `listContentItems`/`getContentItem` change touches ~10 call sites plus tests —
  mechanical and compiler-guided.
- **Edge role check false negatives:** a token minted before a role grant lacks `admin` for up to the
  15-minute access-token TTL. Acceptable; documented in the middleware comment.
- **UX change:** admin paths now *redirect* instead of rendering "Restricted". Intended (audit L6).
- **No feature flag:** internal app, no external consumers; ship directly on `development`.

## 10. Follow-ups (separate specs)

- **SP2 — Identity hardening & real OTP/MFA:** server-side SMS OTP via the existing notification channel,
  mandatory admin MFA, phone/email verification (M4, L5, L10, L12, L13).
- **SP3 — Discipline catalog:** discipline entity/table/admin CRUD/membership (I1).
- **SP4 — Input/transport hardening:** CSP, CSRF strictness, XFF, timing-safe compare, zod on the publisher
  route, tag length, media content-type (L1–L4, L8, L9, L11).
