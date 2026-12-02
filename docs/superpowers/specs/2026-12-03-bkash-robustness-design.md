# Spec: bKash Payment Robustness — Money-Safety, Resilience, Refunds & Observability

- **Status:** Draft for review
- **Date:** 2026-12-03
- **Source of intent:** Brainstorming session — "what else we should check and implement to make the bKash implementation more robust" (scope decision: **All of the above, one spec**).
- **Related ADRs:** `ADR-001` (modular monolith), `ADR-002` (Next.js App Router), `ADR-004` (PostgreSQL as source of truth), `ADR-005` (Redis for cache & ephemeral state), `ADR-008` (calendar-aware predictive operations — the recurring-job runner).
- **Related docs:** [payments-slice.md](../../architecture/payments-slice.md) (the admin revenue ledger, a **separate** module), [api-contracts.md](../../architecture/api-contracts.md), [data-models.md](../../architecture/data-models.md), [2026-12-02-phase-one-launch-design.md](2026-12-02-phase-one-launch-design.md) §4.1 (the original commerce design).
- **Supersedes:** none. **Extends** `2026-12-02-phase-one-launch-design.md` §4.1 by hardening the bKash slice that spec introduced.

## 1. Purpose

The bKash tokenized checkout flow works end-to-end today — a sandbox payment was driven through Chrome, the callback verified server-to-server, and `membership_payments` transitioned `pending → confirmed` with a live `memberships` row. That happy path is proven.

This spec hardens the money path around it. The design assumes **every step can fail**: the customer's browser never returns, bKash times out, the process dies between two writes, a sandbox credential leaks into production, a member asks for their money back, and an operator needs to answer "what happened to this payment?". The goal is a bKash integration that is **safe with money, resilient to a flaky gateway, honest about the environment it runs in, and auditable** — delivered as six independently shippable increments (§6).

The scope decision taken during brainstorming was **All of the above, one spec**: money-safety (reconciliation + atomicity), gateway resilience, and security/refunds/observability are each in scope, but each lands as its own thin, reversible increment rather than one big-bang change.

## 2. Current state and gaps (evidence-backed)

The existing slice is:

- `src/modules/membership/application/membership-service.ts` — `startCheckout(...)` writes a `pending` payment **before** calling the gateway; `activateFromProviderEvent(...)` is the idempotent activation (unknown ref → `ignored`, already `confirmed` → `already_confirmed`, amount mismatch → `MEMBERSHIP_AMOUNT_MISMATCH`/409) that **writes the payment and the membership as two separate, non-transactional updates**.
- `src/modules/membership/infrastructure/providers/bkash-provider.ts` — `post<T>()` wraps `fetch` with **no timeout and no retry**; a transport throw becomes `MEMBERSHIP_PROVIDER_INVALID`/502. The token cache is an **in-memory `Map`** keyed per credential set. `parseWebhook` trusts only the server-to-server `/execute` (falling back to `/payment/status`).
- `src/modules/membership/infrastructure/postgres-membership-repository.ts` — plain `INSERT`/`UPDATE` statements; **no transactions and no row locking**.
- `app/api/payments/checkout/route.ts` (POST) and `app/api/payments/webhooks/[provider]/route.ts` (POST server webhook + GET redirect callback, bKash-only).
- `app/settings/billing/page.tsx` + `src/modules/membership/ui/billing-screen.tsx` — the billing surface, which **never reads the `?status=success|failed|cancelled` query param** the gateway redirects with.

| # | Gap | Evidence | Consequence |
|---|---|---|---|
| G1 | **The bKash `paymentID` is never persisted** | `createCheckout` reads `payload.paymentID` but returns only `bkashURL`; `merchantInvoiceNumber` (= our `providerReference`) is the only identifier stored | Reconciliation and refund are **impossible** — neither can address a payment at bKash without its `paymentID` |
| G2 | **Activation is not atomic** | `activateFromProviderEvent` calls `updatePayment(...)` then `upsertMembership(...)` as two statements, no transaction | A crash / concurrent duplicate between the writes leaves a `confirmed` payment with **no membership** (paid, no access) or vice-versa |
| G3 | **A lost callback loses the membership** | The only path to activation is the browser redirect to our webhook route | If the browser closes after paying, the customer is charged and **never confirmed** |
| G4 | **No gateway timeout or retry** | `post<T>()` calls `fetch` with no `AbortController` and no retry | A slow/hung bKash connection pins a request until the platform kills it; a transient 5xx fails the user's checkout permanently |
| G5 | **Token state is per-process and unshared** | `tokenCache` is a module-level `Map` | Multi-node deployments grant a token per node; a stale token surfaces as an unhandled 401 |
| G6 | **No environment guard** | `resolveProviderName()` reads `MEMBERSHIP_PAYMENT_PROVIDER ?? "bkash"`; nothing checks the base URL against `NODE_ENV` | **Sandbox credentials in production = real checkout against a fake gateway** (or live credentials echoed into logs) |
| G7 | **No refund path** | No `refund` method on the provider port; `status='refunded'` exists in the schema but is unreachable | A refund can only be done by hand in bKash's dashboard; our books and bKash's diverge |
| G8 | **No payment observability** | Payment code emits no logs | During an incident there is no trail of token grants, gateway calls, or activation decisions |

**Two facts that shape the design:**

1. G1 means **both** reconciliation and refund require a **schema change** to persist the gateway's identifiers. This is increment 1 and everything else depends on it.
2. G2 means activation currently has a **real concurrency race** on Postgres; "atomic activation" is not a nice-to-have.

## 3. Decisions taken

| # | Decision | Rationale |
|---|---|---|
| D1 | **All of the above, one spec** — six thin increments. | User decision. Each increment is independently shippable and reversible. |
| D2 | **Reconciliation is opportunistic on the billing page and member-opt-in** — no background job. | User decision (refined). In Bangladesh members reconcile bKash payments manually, so a silent automatic check on every billing view is culturally wrong; the member turns it on. Zero new infrastructure; the recurring-job runner (`ADR-008`) remains available if a backstop is ever needed. |
| D3 | **Refund via an admin-initiated bKash refund API.** | User decision. The provider port gains a `refund()` operation; access is admin-gated. |
| D4 | **Hard-fail on prod + sandbox (and on live creds in non-prod).** | User decision. A misconfiguration must refuse to start, never silently transact. |
| D5 | **Timeouts + retry + refresh-on-401.** | User decision. Per-operation retry policy; read-safe calls retry, `/create` never does. |
| D6 | **Structured `console` logs, no logger library.** | User decision. Matches the repo's `[module]`-prefixed `console.*` convention. |
| D7 | **In-place thin increments.** | User decision. Add to the existing `membership` module; no new module, no reshuffle. |
| D8 | **No refund policy is modelled on another service.** | User decision (supersedes the earlier Bongo-streaming borrow). Bangladesh has no refund-policy framework; copying a foreign policy would misrepresent the product. See §4.7. |
| D9 | **No published refund policy page.** | User decision. The customer cannot be pointed at a policy that has no legal grounding here; refunds are handled by support. See §4.7. |
| D10 | **Refunds are deliberate, admin-initiated actions.** The operator chooses whether a refund also revokes access. | User decision. The refund API takes a `revokeAccess` flag; the required `reason` is forwarded to the gateway as the audit trail. |
| D11 | **Ship a read-only admin listing page** for membership payments. | User decision. Operators need to see the payments the refund/reconcile logic acts on. |
| D12 | **VAT-on-top (15%) and bKash/Nagad wallet rounding are documented open decisions only** — not implemented in this spec. | User decision. Pricing/finance concerns; recorded in §8. |
| D13 | **The reconcile opt-in is a saved member preference** (`autoReconcilePayments`, default OFF). | User decision. The member's choice persists across visits; the billing page never silently reconciles. |

## 4. Design

### 4.1 Increment map

| # | Increment | Depends on | Ships |
|---|---|---|---|
| 1 | **Persist gateway identifiers** (migration + repo methods + provider port) | — | The foundation for 4, 5, 6 |
| 2 | **bKash resilience + structured logs** | 1 (logging only) | Timeout, retry, refresh-on-401, `[payments]` logs |
| 3 | **Atomic activation** | — | Transactional activation; no paid-but-no-access |
| 4 | **Reconcile-on-billing (member opt-in)** | 1, 2 | Recovers lost callbacks **only when the member opted in** (§4.5) |
| 5 | **Admin list + bare admin refund** | 1, 2 | The read-only operator ledger and the refund rail (§4.6) |
| 6 | **Environment guard** | — | Refuses sandbox-in-prod / live-in-dev |

Each increment is independently mergeable; 2–6 do not require each other except where the "depends on" column says so.

### 4.2 Increment 1 — Persist gateway identifiers

**Migration** (append a new `migrations/YYYYMMDDHHMMSS_membership_payment_gateway_ids.cjs`, kebab-case, `single-transaction: true`, working `down`):

```sql
ALTER TABLE public.membership_payments
  ADD COLUMN gateway_payment_id text,
  ADD COLUMN gateway_trx_id text,
  ADD COLUMN refunded_at timestamptz,
  ADD COLUMN refund_reference text,
  ADD CONSTRAINT membership_payments_refunded_check
    CHECK (refunded_at IS NULL OR status = 'refunded');

CREATE INDEX membership_payments_gateway_payment_id_idx
  ON public.membership_payments (gateway_payment_id);
CREATE INDEX membership_payments_status_created_idx
  ON public.membership_payments (status, created_at DESC);
```

- `gateway_payment_id` — bKash's `paymentID` (`TR0011…`) — **G1's fix**; indexed so `/payment/query` and `/payment/refund` can address a payment.
- `gateway_trx_id` — bKash's `trxID`, recorded on confirmation for support and for the admin list page.
- `refunded_at` / `refund_reference` — the refund's own trail (§4.7).
- The `(status, created_at DESC)` index supports reconciliation's "stale pending" scan (§4.5).
- `refunded_at` obeys the existing `membership_payments_applied_check`/`confirmed_term_check` — a refunded row must have been `confirmed` and must carry `access_days`, so refunds only ever apply to real payments.

**Domain** (`src/modules/membership/domain/membership-types.ts`) — add to `MembershipPayment`:

```ts
gatewayPaymentId?: string;
gatewayTrxId?: string;
refundedAt?: string;
refundReference?: string;
```

**Repository port** (`MembershipRepository`) — add:

| Method | Contract |
|---|---|
| `getPaymentById(id)` | Return one payment by our surrogate id, or `undefined` |
| `setGatewayPaymentId(id, gatewayPaymentId)` | Stamp bKash's `paymentID` on the row after `/create` |
| `listPendingPaymentsByUser(userId)` | `pending` payments for one member, newest first — reconciliation input |
| `listStalePendingPayments(olderThan)` | `pending` payments created before `olderThan` — reconciliation / operator input |

Implement in **both** the in-memory store and the Postgres repository, mirroring the existing pair.

**Provider port** (`src/modules/membership/domain/payment-provider.ts`) — add **optional** methods (so a provider can decline them):

```ts
export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent>;
  queryPayment?(gatewayPaymentId: string): Promise<NormalizedEvent>;      // 4.5
  refund?(request: RefundRequest): Promise<RefundResult>;                 // 4.7
}

export type RefundRequest = {
  gatewayPaymentId: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  reason: string;
};

export type RefundResult = {
  providerReference: string;
  refundReference: string;   // bKash's trxID for the refund
  amountMinor: number;
  status: "refunded";
};
```

`CheckoutResult` gains a required `gatewayPaymentId` field — `createCheckout` already receives bKash's `paymentID` from `/create`, it just discards it today (G1):

```ts
export type CheckoutResult = { url: string; providerReference: string; gatewayPaymentId: string };
```

`startCheckout(...)` then calls `setGatewayPaymentId(paymentId, result.gatewayPaymentId)` immediately after `/create` returns, which is what makes `/execute` → `queryPayment` → `refund` addressable.

### 4.3 Increment 2 — bKash resilience + structured logs

All changes are confined to `bkash-provider.ts` and a new `payment-log.ts`.

**Timeout.** Every gateway call runs under an `AbortController` with a configurable deadline (`BKASH_HTTP_TIMEOUT_MS`, default `10000`). An aborted call throws a `MembershipError` ("bKash timed out.", `MEMBERSHIP_PROVIDER_INVALID`, 502) — never an unhandled `AbortError`.

**Retry policy** (per operation — the crucial distinction is *read-safety*):

| Operation | Retried? | Policy |
|---|---|---|
| `/token/grant` | **Yes** | ≤ 3 attempts, exponential backoff + jitter, on transport error / 429 / 5xx |
| `/payment/status`, `/payment/query` | **Yes** | ≤ 3 attempts — read-only, safe to repeat |
| `/payment/refund` | **Yes** | ≤ 3 attempts — idempotent per bKash `paymentID`; a duplicate refund request is rejected, not double-refunded |
| `/create` | **Never** | Not idempotent — a retried create could open two payment sessions |
| `/execute` | **Once (transport only)** | One transport-level retry, then fall back to `/payment/status` (existing behaviour) |

Backoff is `base * 2^n` with jitter (`base = 300 ms`), capped at the timeout budget. A non-retryable 4xx is surfaced immediately.

**Refresh-on-401.** If an authed call returns 401 (stale/revoked token), the provider **drops the cached token, grants a fresh one, and retries the call exactly once**; a second 401 is surfaced as `MEMBERSHIP_PROVIDER_INVALID`. The in-memory token cache is retained (increment 2 does **not** introduce shared token storage — that is noted as an open decision in §7).

**Structured logs.** New `src/modules/membership/infrastructure/payment-log.ts`:

```ts
type PaymentLogEvent =
  | "checkout_start" | "checkout_created" | "gateway_call"
  | "gateway_retry" | "token_granted" | "token_refreshed"
  | "activation" | "reconcile" | "refund_requested" | "refund_settled";

export function logPaymentEvent(event: PaymentLogEvent, fields: Record<string, unknown>): void
```

Each call reads a `[payments]`-prefixed single line (`console.info`, or `console.error` with a `level: "error"` field) carrying `{ event, provider, providerReference?, gatewayPaymentId?, outcome, attempt?, durationMs?, ... }`. **Never logged:** app secrets, the bearer token, the customer's full phone number (log a masked tail only). The sink is `console` — a structured logger library is out of scope per D6.

### 4.4 Increment 3 — Atomic activation

**The bug.** `activateFromProviderEvent` performs `updatePayment(confirmed)` and `upsertMembership(...)` as two independent statements. On Postgres a crash or a duplicate delivery between them can leave a `confirmed` payment with no membership (member paid, got nothing) or an orphan membership.

**The fix.** Add a transaction helper to the platform layer and route activation through it:

```ts
// src/modules/platform/infrastructure/postgres-config.ts
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>
```

`activateFromProviderEvent` becomes: within **one** `withTransaction`:

1. `SELECT … FROM membership_payments WHERE provider = $1 AND provider_reference = $2 FOR UPDATE` — **lock the payment row**. This serialises concurrent duplicate deliveries of the same event.
2. Re-check status **inside the lock**: `confirmed` → return `already_confirmed` (idempotent, unchanged externally); `refunded` → return `ignored`; non-confirmed → `failed`/`cancelled`; amount mismatch → throw before writing.
3. Compute the access window (`computeAccessWindow` — extend if still active, else start now).
4. `UPDATE membership_payments SET status='confirmed', confirmed_at=…, access_applied_at=…, gateway_trx_id=…` and `INSERT … ON CONFLICT (user_id) DO UPDATE` on `memberships` — **same transaction**.

The in-memory repository keeps its current single-threaded semantics (the test driver needs no lock); the Postgres repository gains transactional activation. A **`SELECT … FOR UPDATE`** is the same pattern the media-transcode queue already uses (`FOR UPDATE SKIP LOCKED`).

**No schema change** — increment 3 uses only increment-1's columns (`gateway_trx_id`).

### 4.5 Increment 4 — Reconcile-on-billing (member opt-in)

**The bug (G3).** If the browser closes after paying, the callback never reaches our webhook route and the payment stays `pending` forever.

**The fix.** A best-effort reconcile pass on the billing page that runs **only when the member has switched the setting on**. The pass itself:

```ts
// src/modules/membership/application/membership-service.ts
export async function reconcilePendingPaymentsForUser(userId: string): Promise<number>
```

1. `listPendingPaymentsByUser(userId)`; return `0` fast when the list is empty (the common case — **no gateway call for healthy members**).
2. For each pending payment **that has a `gatewayPaymentId`** and is older than a small floor (e.g. 60 s, so a payment mid-checkout is not disturbed): call `provider.queryPayment(gatewayPaymentId)`.
3. Feed the returned `NormalizedEvent` through the **same** `activateFromProviderEvent` path — so activation, idempotency, amount checks, and atomicity are all reused, never duplicated.
4. Only `confirmed`/`failed`/`cancelled` results transition the payment; "still pending at bKash" leaves it untouched.

**The opt-in (D2, D13).** In Bangladesh members reconcile bKash payments manually, so a silent automatic check on every billing view is culturally wrong. The behaviour is a **saved member preference** — `MemberPreferences.autoReconcilePayments`, persisted per member in `member_preferences` (migration `add_member_auto_reconcile`), **default OFF**, surfaced as a toggle in the Settings workbench ("Automatic payment check", English **and** Bangla).

Wiring: `app/settings/billing/page.tsx` (a server component) reads `getPreferences(viewer.actor)` and calls `reconcilePendingPaymentsForUser(viewer.user.id)` **only when `preferences.autoReconcilePayments` is true**, before `getMembershipState(...)`. It is wrapped so a **gateway failure never breaks the page** — the reconcile is best-effort and logs an outcome, it does not throw into the render.

**No background job** (D2). The recurring-job runner is left untouched. If a backstop is ever required, `listStalePendingPayments(...)` (increment 1) is the ready input for a future scheduled job — explicitly deferred (§8).

### 4.6 Increment 5 — Admin list + bare admin refund

**Service.** Two admin-only operations in the membership service, guarded by a shared `requireAdmin`:

```ts
function requireAdmin(actor: MembershipActor): void;   // throws MEMBERSHIP_FORBIDDEN/403

export async function listMembershipPayments(
  actor: MembershipActor,
  options?: { limit?: number; status?: MembershipPaymentStatus },
): Promise<MembershipPayment[]>;

export async function refundMembershipPayment(
  actor: MembershipActor,                 // { id, roles }
  paymentId: string,
  options: { reason: string; revokeAccess: boolean },
): Promise<MembershipPayment>;
```

`listMembershipPayments` returns the ledger most-recent-first (every payment regardless of status, default limit 100, optional status filter) — the operator surface.

`refundMembershipPayment`:

1. **Authorize** — `requireAdmin(actor)`; otherwise `MEMBERSHIP_FORBIDDEN`/403.
2. Load the payment by id; unknown → `MEMBERSHIP_NOT_FOUND`/404.
3. Require `status === "confirmed"` **and** a `gatewayPaymentId` **and** a `providerReference`; otherwise `MEMBERSHIP_VALIDATION_FAILED`/400 (you cannot refund what was never paid).
4. Resolve the provider; a provider without `refund()` → `MEMBERSHIP_PROVIDER_INVALID`/400.
5. Call `provider.refund({ gatewayPaymentId, gatewayTrxId, providerReference, amountMinor, currency, reason })`.
6. In **one** `transactPayment`: set `status='refunded'`, `refunded_at=now()`, `refund_reference=<bKash trxID>`; and **iff `revokeAccess`** set `memberships.revoked_at = now()` for the member.

**No classifier, no policy page (D8/D9/D10).** There is **no** `refund-policy.ts`, no `classifyRefund`/`RefundException` union, and no published `/refund-policy` page. Bangladesh has no refund-policy framework, so the Bongo-streaming "no refunds + five exceptions" model does not fit this market: the operator decides deliberately, the required `reason` is forwarded to bKash, and the gateway records it.

**Route.** `POST /api/admin/membership-payments/[id]/refund` — resolves the session actor, passes `{ id, roles }` to the service (the pattern used by `app/api/admin/tasks/route.ts`), body `{ reason, revokeAccess }`, returns `{ payment }` with `200`. Errors: 401 (`AUTH_UNAUTHORIZED`), 403 (`MEMBERSHIP_FORBIDDEN`), 404 (`MEMBERSHIP_NOT_FOUND`), 400 (`MEMBERSHIP_VALIDATION_FAILED`), 502 (`MEMBERSHIP_PROVIDER_INVALID`).

**Admin list page.** `app/admin/membership-payments/page.tsx` — a server component using the existing `community-session` viewer helper and the `admin` gate, rendering the read-only roster produced by `listMembershipPayments(actor, { limit: 100 })`. Each row shows: date, member, plan, amount, status, `providerReference`, `gatewayTrxId`, and — on a `confirmed` row only — a **Refund** control (client island `membership-payments-console.tsx`) that posts `{ reason, revokeAccess }` to the refund route. `/admin/page.tsx` gains a link (presentation only). Covered by the existing `/admin/:path*` middleware matcher — **no middleware change**.

### 4.7 Increment 5 — Refund stance (no policy model, no published page)

This section **supersedes** the earlier Bongo-streaming-modelled refund policy (and decisions D8/D9). Bangladesh has no refund-policy framework, so Okkhor does **not** publish a refund policy page and the code carries **no** classification of "refundable" vs. "non-refundable".

- **Refunds are deliberate exceptions, handled by support.** A customer contacts support; an admin issues the refund through the API (§4.6); bKash returns the money to the original wallet (same gateway).
- **The operator supplies the reason.** The `reason` string is required and forwarded to bKash; it is the audit trail. There is no fixed category list.
- **Effect on access:** an approved refund revokes access **iff the admin sets `revokeAccess`** (D10) — `memberships.revoked_at`.
- **No published copy.** Because there is no legal framework to anchor a "no refunds" statement, no `/refund-policy` page ships; the support process is the contract.

### 4.8 Increment 6 — Environment guard

New `src/modules/membership/infrastructure/config-guard.ts`:

```ts
export function assertBkashEnvironment(
  config: { baseUrl: string },
  env: { nodeEnv: string },
): void;
```

Rules:

| Condition | Result |
|---|---|
| `nodeEnv === "production"` **and** `baseUrl` contains `sandbox` | **Throw** — refuse to start ("sandbox bKash credentials in production") |
| `nodeEnv !== "production"` **and** `baseUrl` is a **live** bKash host (no `sandbox`) | **Throw** — refuse to start ("live bKash credentials outside production") |
| otherwise | pass |

Wired into two places so it cannot be bypassed: `instrumentation.ts` (fail fast at boot) **and** the provider selector that builds the bKash provider (fail at construction). D4 = **hard fail**, not a warning.

### 4.9 Increment 2/6 — Observability surface

`payment-log.ts` (§4.3) is the single logging surface. The events it emits give an incident responder the full trail: `checkout_start` → `checkout_created` → `gateway_call`/`gateway_retry` → `token_granted`/`token_refreshed` → `activation` → `reconcile` → `refund_requested`/`refund_settled`. The admin list page (§4.6) is the human-readable counterpart to these logs.

## 5. Acceptance criteria

1. A bKash `paymentID` and `trxID` are persisted on the membership payment and are visible on the admin list page. **(G1)**
2. A duplicate activation event, delivered concurrently, results in **exactly one** confirmed payment and **exactly one** membership — never a confirmed payment without access. **(G2)**
3. A payment whose browser never returns is **recovered** on the next visit to `/settings/billing` via `queryPayment` — **only when the member has switched the automatic check on** — without a background job. **(G3, D2, D13)**
4. A hung/slow bKash call aborts at the configured timeout; a transient 5xx on a read-safe call is retried; `/create` is never retried. **(G4)**
5. A stale token (401) triggers a single refresh-and-retry, then succeeds or fails cleanly. **(G5)**
6. Starting the app with sandbox creds in production, or live creds outside production, **fails fast**. **(G6)**
7. An admin can refund a confirmed payment; the payment becomes `refunded` with a `refund_reference`; access is revoked iff `revokeAccess` was set; the money returns via bKash. **(G7, §4.6)**
8. Every gateway interaction and activation decision emits one `[payments]` structured log line; no secret and no unmasked phone number appears in any line. **(G8)**
9. The admin ledger lists every membership payment, most-recent-first, with `paymentID`/`trxID` visible, and refuses non-admin actors (403). **(D11)**

## 6. Delivery order (thin increments)

1. **Persist gateway ids** — migration + domain + repo methods + provider port (§4.2). *Foundation.*
2. **Resilience + logs** — timeout, retry, refresh-on-401, `payment-log.ts` (§4.3, §4.9). *Depends on 1 for logging only.*
3. **Atomic activation** — `withTransaction` + `activatePayment` with `FOR UPDATE` (§4.4). *Independent.*
4. **Reconcile-on-billing (member opt-in)** — `autoReconcilePayments` preference (migration + settings) + `reconcilePendingPaymentsForUser` + gated billing wiring (§4.5). *Depends on 1, 2.*
5. **Admin list + bare admin refund** — `requireAdmin`, `listMembershipPayments`, `refundMembershipPayment`, route, admin page (§4.6). *Depends on 1, 2.*
6. **Environment guard** — `assertBkashEnvironment` + wiring (§4.8). *Independent.*

## 7. Testing plan

- **Unit (provider)** — extend `tests/unit/bkash-provider.test.ts`: timeout aborts; a read-safe call retries on 5xx and succeeds; `/create` does **not** retry; a 401 triggers exactly one refresh-and-retry; retry budget is bounded.
- **Unit (membership service)** — extend `tests/unit/membership-service.test.ts`: `activateFromProviderEvent` is idempotent and computes the window correctly; `listMembershipPayments` rejects non-admins (403) and returns the ledger most-recent-first (with status filter); `refundMembershipPayment` rejects non-admins (403), unknown ids (404), non-confirmed payments (400), and sets `refunded_at`/`refund_reference`; `revokeAccess` toggles `revoked_at`; `reconcilePendingPaymentsForUser` recovers a stale pending payment and leaves a still-pending one untouched.
- **Unit (settings)** — extend `tests/unit/settings.test.ts`: `autoReconcilePayments` defaults to `false` and round-trips through `updatePreferences`.
- **Integration (settings page)** — `tests/integration/settings-pages.test.tsx`: the workbench renders the "Automatic payment check" toggle `off` by default.
- **Postgres (concurrency)** — new `tests/postgres/membership-activation-concurrency.test.ts`: two concurrent activations of the same `providerReference` produce one confirmed payment and one membership (**this is the increment-3 proof**; it needs a real Postgres, like the existing `test:postgres` suite).
- **Integration (routes)** — new `tests/integration/membership-refund-route.test.ts`: `401`/`403`/`404`/`400`/`200` paths; a refund sets `status='refunded'`. Extend `payment-webhook-route.test.ts` for the reconcile path.
- **Unit (config guard)** — new `tests/unit/config-guard.test.ts`: sandbox-in-prod throws; live-in-dev throws; matching pairs pass.
- **Integration (migration)** — the gateway-ids migration `up` adds the four columns + two indexes, `down` removes them.

## 8. Risks and open decisions

| Risk / decision | Note |
|---|---|
| **Shared token storage across nodes** | Increment 2 keeps the in-memory token cache. Multi-node deployments will grant a token per node; refresh-on-401 makes this **correct but slightly chatty**. Moving the token to Redis (`ADR-005`) is a follow-up if token churn becomes material — **explicitly deferred**. |
| **Reconcile cost on the billing page** | Empty-pending payments cost nothing (fast return). A member with many stale pendings pays one `queryPayment` per payment; the 60 s floor and a small cap bound this. |
| **Reconcile is opt-in** | The billing page does **not** reconcile unless `autoReconcilePayments` is on (default OFF). A member who never opens Settings gets no automatic repair — by design (D2/D13); the payment still activates the moment the callback arrives. |
| **Refunds have no policy anchor** | With no published policy (D8/D9), every refund is a judgement call. Mitigated by admin-only access and a required `reason` recorded at bKash; a careless admin could still refund a healthy payment. |
| **VAT and wallet rounding not modelled** | Bongo adds 15% VAT on top and rounds bKash/Nagad charges down on promotional discounts. Okkhor does neither in this spec (D12); recorded as open product/finance decisions. |
| **`/payment/refund` idempotency** | The retry policy assumes bKash rejects a duplicate refund rather than double-refunding. To be confirmed against bKash docs during implementation; the plan must add an explicit guard (never retry on an ambiguous non-network failure). |
| **`instrumentation.ts` boot guard timing** | The guard must run where the bKash config is actually loaded (Docker Compose / Doppler-injected env). Verified in the plan. |

## 9. Explicitly out of scope

A background reconciliation job (`ADR-008` runner) — deferred per D2; the `listStalePendingPayments` input is left ready. A shared/distributed bKash token store. A member-facing self-service refund request flow (refunds are admin-initiated per D3/D10). A published refund policy page or any coded refund-classification model (D8/D9). A refund of the **admin revenue ledger** (`payments` module) — that is a separate, manual book of record. Multi-currency or non-BDT checkout. A partial-refund amount API (v1 refunds the full amount). Automated payout reconciliation against a bKash settlement report.
