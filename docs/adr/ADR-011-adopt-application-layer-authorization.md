# ADR-011: Adopt Application-Layer Authorization over a Single Privileged Database Role

- Status: `Accepted`
- Date: `2026-12-04`
- Owners: `Engineering Lead`
- Deciders: `Engineering Lead`, `Founding Product Team`
- Related Tickets: `SP1 authorization hardening, security audit 2026-12-04`
- Supersedes:
- Superseded By:

## Context

The `Okkhor` data layer runs on a single PostgreSQL database. Row Level Security (RLS) is **enabled** on the business tables, but the policies are intentionally permissive: the application role `okkhor_app` is granted `USING (true)` for reads and `WITH CHECK (true)` for writes, while the Supabase `anon` and `authenticated` roles are revoked. In practice this means RLS adds no per-request filtering for the application — it exists only to deny any non-application role that might otherwise reach the database through the Supabase surface.

At the same time, the repositories do **not** run through a request-scoped connection. Infrastructure code (e.g. `src/modules/content/infrastructure/postgres-content-repository.ts`) calls `pool.query(...)` directly against a shared pool. There is no `SET LOCAL` session context, no `AsyncLocalStorage` request binding, and no transaction wrapper that would carry an authenticated principal down to the database. Consequently, a database-level policy has no principal to filter against: even if the policies were strict, the connection is the same privileged `okkhor_app` for every request.

A 2026-12-04 security audit recorded a **Medium** finding (spec §6.3) against this arrangement: scoping was previously enforced ad hoc at call sites — for example, a page would fetch every content item via `listItems()` and then `.filter((item) => item.authorId === memberId)` in application code. That pattern is fragile: a single missed `.filter()` discloses another author's rows, and the authorization rule lives in the caller rather than in the data-access contract.

The question this ADR settles is **where authorization is authoritative**: in the database (RLS with per-request identity) or in the application layer (a single privileged role plus explicit, centralized scoping).

## Decision

Adopt **application-layer authorization as authoritative, running against a single privileged database role**, and centralize the scoping rule in a reusable, tested helper.

This means:

- RLS remains enabled on the business tables with the current permissive policies for `okkhor_app`; it is a **defense against non-application database roles**, not the primary authorization mechanism.
- The application enforces scope explicitly, in the application/domain layers, not in SQL. The canonical helper is `ContentScope` and its companions `resolveContentScope(actor)` / `isWithinScope(scope, item)` in `src/modules/content/domain/content-access.ts`.
- Read paths that can return more than one row accept a `ContentScope` and apply it inside the repository/service (`listItems(scope: ContentScope)`), so a caller cannot forget to filter.
- Single-item reads funnel through one scoped loader (`loadScopedItem`), so **"missing" and "out of scope" are indistinguishable** — both return `CONTENT_ITEM_NOT_FOUND` / HTTP 404. This removes the existence-disclosure oracle that a distinct `403` would create.
- The resolved scope is always derived from the authenticated actor: administrators resolve to `{ kind: "all" }`; everyone else resolves to `{ kind: "author", authorId }`.

This decision applies to:

- every module's read/write path that serves user-scoped data
- new read helpers: each must accept an actor (or be public-by-design)

This decision does not apply to:

- infrastructure that must reach the database as the privileged role (migrations, pools, health checks)
- future multi-tenant deployments, which would change the calculus (see Exit criteria)

It is **mandatory** for application code and is not expected to be temporary; only its exit criteria are time-bound.

## Decision Drivers

- **Correctness and least privilege** — the authorization rule must live in one place, not in every caller
- **Simplicity** — no per-request connection plumbing, transactions, or `AsyncLocalStorage` binding across all repositories
- **Maintainability** — a helper plus a test suite is easier to reason about and review than scattered policy SQL
- **Delivery speed** — the fix is proportionate to a Medium finding and lands without reworking the pool layer
- **Reliability** — the shared pool stays simple; no long-lived transactions or leaked session state between requests
- **Performance** — no extra round-trips to `SET LOCAL` on every query
- **South Asian infrastructure reality** — fewer moving parts in the data path is easier to operate on modest hosting

## Options Considered

### Option A

- Description: Enforce strict RLS with per-request identity — wrap every request in a transaction, `SET LOCAL` the principal (via `AsyncLocalStorage`), and rewrite policies to read `current_setting('app.user_id')` / role claims
- Pros:
  - authorization is enforced in one layer (the database) regardless of caller
  - strongest defense-in-depth: even a raw SQL path is filtered
- Cons:
  - requires wrapping every read in a transaction and an `AsyncLocalStorage` context, and threading the principal through the pool
  - all repository call sites must be reshaped; the failure mode is subtle (a missing wrapper silently degrades to zero rows or full rows)
  - broad, risky change touching every module — disproportionate to a Medium finding (spec §6.3)
  - harder local testing; RLS policies become part of the unit-test surface

### Option B (chosen)

- Description: Keep RLS enabled but permissive for the single privileged role; make the application layer authoritative via a reusable `ContentScope` helper, repository-level scoping (`listItems(scope)`), and a scoped single-item loader that unifies 404 for missing and out-of-scope
- Pros:
  - authorization rule is centralized and unit-testable independent of the database
  - callers cannot forget to filter: scoping is part of the data-access contract
  - no per-request connection or transaction plumbing; the pool stays simple
  - no existence-disclosure oracle (404, never 403, for non-owners)
  - small, reviewable diff proportionate to the finding
- Cons:
  - a raw SQL path that bypasses the service layer is not automatically filtered (mitigated by the review checklist item)
  - RLS provides no meaningful per-user filtering in production today
  - every new read helper carries an obligation to accept an actor

### Option C

- Description: Leave scoping ad hoc at call sites (the pre-audit status quo), relying on each page to filter after fetching
- Pros:
  - zero structural change
- Cons:
  - a single missed filter discloses another author's data
  - the rule is duplicated and drifting across callers
  - no single place to test or review authorization
  - directly contradicts the audit finding

## Why This Decision Was Chosen

Option B satisfies the finding at the layer where the identity actually exists. Because the application connects as one privileged role with no request-scoped identity, strict RLS (Option A) would require inventing that identity — a transaction + `AsyncLocalStorage` apparatus across all repositories — to protect against a Medium risk. That is disproportionate and introduces a worse failure mode (a forgotten wrapper is silent). Option C leaves the rule scattered and unverifiable.

Centralizing the rule in `ContentScope` makes authorization testable without a database, makes the data-access contract self-describing (`listItems` takes a `scope`), and makes the non-disclosure behavior uniform (404 for both missing and out-of-scope). The safety property is measured, not asserted: `tests/unit/content-access.test.ts` pins the scope truth table, and the scoped-read integration suites prove cross-author items are hidden.

## Consequences

### Positive

- One authoritative, unit-tested scoping rule (`resolveContentScope` / `isWithinScope`) instead of per-caller filters.
- Read APIs are self-documenting: `listItems(scope: ContentScope)` cannot be called without a scope.
- Non-disclosure is uniform: a non-owner receives `CONTENT_ITEM_NOT_FOUND` / 404 for both a missing item and someone else's item.
- No new per-request connection, transaction, or context plumbing; the shared pool is unchanged.
- `registerUser` is self-service and always `learner`; privileged provisioning is a separate, non-route-reachable `provisionUser`, so roles cannot be self-assigned through the public surface.

### Negative

- Raw SQL that bypasses the service layer is not automatically scoped; this is mitigated by a review checklist item, not by the database.
- RLS currently provides no per-user filtering in production; a reader who assumes otherwise would be wrong.
- Every new multi-row read helper must accept an actor, or justify being public-by-design.
- Administrators receive `{ kind: "all" }`, so a mis-issued admin role is powerful by construction; role issuance must stay gated.

## Operational Impact

- **CI/CD:** No workflow change. The compensating controls are covered by the existing `tests` job (`tests/unit/content-access.test.ts`, the scoped-read integration suites).
- **Observability:** No change to logging or metrics. The behavior change from `403` to `404` on cross-author access is intentional and is asserted in the regression suite.
- **Maintenance:** New read helpers must follow the "accept an actor or be public-by-design" rule. The rule is enforced by review checklist, not tooling.
- **Incident response:** A suspected data-exposure incident is now diagnosable at one seam: confirm every read path in the affected module routes through a `ContentScope`-aware helper.
- **Team workflows:** Reviewers check the new checklist item on any PR that adds a read helper.

## Security and Compliance Impact

- **Data handling:** No new data flow; the change narrows what existing flows return.
- **Access control:** Application-layer authorization is authoritative; RLS is defense-in-depth against non-application DB roles only. Cross-author single-item reads return 404, so item existence is not disclosed.
- **Existence disclosure:** Removed for content items — missing and out-of-scope are indistinguishable.
- **Shared-device considerations:** Unaffected; this decision is server-side.
- **Regional compliance:** No change; no new storage or transfer.

## Rollout Plan

1. Introduce the `ContentScope` domain helper and its unit test (`tests/unit/content-access.test.ts`).
2. Migrate the content repository/service to take a scope: `listItems(scope)`, and a scoped `loadScopedItem` for single-item reads.
3. Migrate all `app/**` call sites to pass the acting actor; remove ad hoc `.filter(...)` scoping.
4. Split identity into `registerUser` (self-service, always learner) and `provisionUser` (trusted, explicit roles); migrate test fixtures accordingly.
5. Record this decision (this ADR).
6. Add the root admin gate and the edge admin-role check as separate, complementary controls.
7. No feature flag is used; the change is structural and lands behind the full quality gate.

## Validation and Success Metrics

- `tests/unit/content-access.test.ts` asserts the scope truth table (admin → all; non-admin → author; membership predicate).
- The scoped-read integration suites assert that a non-owner receives 404 for a single item and that authoring lists hide other authors' drafts.
- `npm run typecheck`, `npm run lint`, and `npm test` all exit 0.
- Registration via the public route yields `["learner"]` even when `roles` is supplied; provisioning persists the exact roles provided.

## Rollback or Exit Strategy

- Revert the authorization-hardening branch; because scoping is additive at the domain/service layer, reverting restores the prior call-site behavior.
- **Exit criteria (revisit this decision if either holds):** the platform adds **multi-tenant data**, or it introduces a **second database role** (e.g. a per-tenant or read-only role). Either condition would make database-level policies enforceable with a real principal, at which point strict RLS (Option A) should be re-evaluated.

## References

- `docs/archive/security/2026-12-04-security-audit-report.md` — the audit finding this ADR resolves (spec §6.3)
- `docs/archive/superpowers/specs/2026-12-04-authorization-hardening-design.md` — SP1 design spec
- `docs/archive/plans/2026-12-04-authorization-hardening.md` — the execution plan
- `src/modules/content/domain/content-access.ts` — the `ContentScope` compensating control
- `tests/unit/content-access.test.ts` — the scope truth-table test
- `docs/adr/ADR-001-adopt-modular-monolith.md` — module boundaries the scoping rule respects
- `docs/adr/ADR-004-adopt-postgresql-as-primary-source-of-truth.md` — the database this decision governs
