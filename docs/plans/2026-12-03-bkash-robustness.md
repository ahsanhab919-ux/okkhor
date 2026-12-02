# Plan: bKash Payment Robustness — Money-Safety, Resilience, Refunds & Observability

Source: `docs/superpowers/specs/2026-12-03-bkash-robustness-design.md` (commit `6c75da3`)
Created: 2026-12-03
Status: draft for review
Branch: `fix/cdn-r2-delivery`

## Summary

Six independently-shippable increments that harden the bKash slice the phase-one spec introduced,
without changing the happy path. Each increment is thin, reversible, and lands in the existing
`membership` module (`D7`):

1. **Persist gateway identifiers** — migration + domain + repository + provider port. The foundation
   that makes reconciliation and refund possible (`G1`).
2. **bKash resilience + structured logs** — timeout, per-operation retry, refresh-on-401, a
   `[payments]` log surface (`G4`, `G5`, `G8`).
3. **Atomic activation** — one transaction, row-locked, so a duplicate delivery can never leave a
   `confirmed` payment with no membership (`G2`).
4. **Reconcile-on-billing (member opt-in)** — a lost browser callback is repaired on the next
   `/settings/billing` visit **only when the member turned the setting on**, no background job
   (`G3`). In Bangladesh members reconcile with bKash manually, so the automatic check is a saved
   preference (default OFF), never silent (`D2` review).
5. **Admin list + bare admin refund** — a read-only admin ledger and an admin-only refund rail with
   no policy classifier (`G7`). Bangladesh has no refund-policy framework, so the operator decides
   deliberately and the gateway records the reason; there is no published policy page.
6. **Environment guard** — refuse to boot with sandbox credentials in production (or live creds
   outside it) (`G6`).

Delivery order and dependencies are the spec's §6. Acceptance criteria are the spec's §5; the
mapping to executable proofs is in **Acceptance-criteria → proof** below.

## Assessment — what exists today (evidence-backed)

| Area | State | Evidence |
|---|---|---|
| bKash `paymentID` | **Discarded** | `createCheckout` reads `payload.paymentID` only to validate, then returns `{ url, providerReference }` ([bkash-provider.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/providers/bkash-provider.ts#L110-L134)) |
| Activation atomicity | **None** | `updatePayment(...)` + `upsertMembership(...)` are two independent statements ([membership-service.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/application/membership-service.ts#L166-L179)) |
| Gateway timeout / retry | **None** | `post<T>()` calls `fetch` with no `AbortController`, no retry ([bkash-provider.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/providers/bkash-provider.ts#L61-L78)) |
| Provider port | `createCheckout` + `parseWebhook` only; no `queryPayment`/`refund` ([payment-provider.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/domain/payment-provider.ts)) |
| Repository port | 5 methods; no `getPaymentById`, no list, no transaction ([membership-types.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/domain/membership-types.ts#L48-L57)) |
| Platform transaction helper | **Absent** | [postgres-config.ts](file:///c:/Users/USER/New%20folder/src/modules/platform/infrastructure/postgres-config.ts) exposes pool + config only |
| Refund path | **Absent** | `status='refunded'` exists in the type union but nothing writes it |
| Observability | **None** | payment code emits no logs |
| Environment guard | **None** | selector reads `BKASH_BASE_URL` unchecked ([payment-provider-selector.ts](file:///c:/Users/USER/New%20folder/src/modules/membership/infrastructure/providers/payment-provider-selector.ts#L9-L25)) |
| Admin gate / list | `canManagePayments(roles)` exists; `/admin/payments` is the **revenue ledger** (separate `payments` module) — not membership payments | [payment-authorization.ts](file:///c:/Users/USER/New%20folder/src/modules/payments/domain/payment-authorization.ts), [app/admin/payments/page.tsx](file:///c:/Users/USER/New%20folder/app/admin/payments/page.tsx) |

## Files (whole-plan)

- **Create**
  - `migrations/20261203120000_membership_payment_gateway_ids.cjs`
  - `migrations/20261203130000_add_member_auto_reconcile.cjs`
  - `src/modules/membership/infrastructure/payment-log.ts`
  - `src/modules/membership/infrastructure/config-guard.ts`
  - `src/modules/membership/ui/membership-payments-console.tsx`
  - `app/api/admin/membership-payments/[id]/refund/route.ts`
  - `app/admin/membership-payments/page.tsx`
  - `tests/unit/config-guard.test.ts`
  - `tests/postgres/membership-activation-concurrency.test.ts`
  - `tests/integration/membership-refund-route.test.ts`
- **Modify**
  - `src/modules/membership/domain/membership-types.ts`
  - `src/modules/membership/domain/payment-provider.ts`
  - `src/modules/membership/domain/membership-errors.ts` *(only if a new code is needed — none is)*
  - `src/modules/membership/application/membership-service.ts`
  - `src/modules/membership/infrastructure/membership-store.ts`
  - `src/modules/membership/infrastructure/postgres-membership-repository.ts`
  - `src/modules/membership/infrastructure/providers/bkash-provider.ts`
  - `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`
  - `src/modules/membership/infrastructure/providers/stripe-provider.ts` *(CheckoutResult ripple)*
  - `src/modules/membership/infrastructure/providers/sslcommerz-provider.ts` *(CheckoutResult ripple)*
  - `src/modules/platform/infrastructure/postgres-config.ts`
  - `src/modules/settings/domain/settings-types.ts` *(inc 4: `autoReconcilePayments`)*
  - `src/modules/settings/domain/settings-config.ts` *(inc 4: default OFF)*
  - `src/modules/settings/domain/settings-schemas.ts` *(inc 4: PATCH schema)*
  - `src/modules/settings/infrastructure/postgres-settings-repository.ts` *(inc 4: column)*
  - `src/modules/settings/ui/settings-workbench.tsx` *(inc 4: toggle row)*
  - `src/modules/experience/i18n/messages/{en,bn}/settings.ts` *(inc 4: labels)*
  - `app/settings/page.tsx` *(inc 4: thread labels)*
  - `app/settings/billing/page.tsx`
  - `app/admin/page.tsx`
  - `instrumentation.ts`
  - `tests/unit/bkash-provider.test.ts`, `tests/unit/membership-service.test.ts`,
    `tests/unit/settings.test.ts`, `tests/integration/settings-pages.test.tsx`,
    `tests/postgres/membership-repository.test.ts`, `tests/integration/payment-webhook-route.test.ts`

## Decomposition

Each row is one increment (one mergeable PR). Files recur across increments only where the spec's
own delivery order demands it (noted with **↻**); the later increment edits the file the earlier
one produced.

| # | Increment | Files | Ships in |
|---|---|---|---|
| 1 | Persist gateway identifiers | migration, `membership-types.ts`, `payment-provider.ts`, `membership-store.ts` **↻**, `postgres-membership-repository.ts` **↻**, `stripe-provider.ts`, `sslcommerz-provider.ts`, `postgres-config.ts` **↻**, `bkash-provider.ts` **↻**, tests | inc 1 |
| 2 | Resilience + logs | `payment-log.ts`, `bkash-provider.ts` (supersedes inc-1 edit), `bkash-provider.test.ts` | inc 2 |
| 3 | Atomic activation | `postgres-config.ts` (`withTransaction`), `postgres-membership-repository.ts` (`transactPayment`), `membership-store.ts` (`transactPayment`), `membership-service.ts` (`activateFromProviderEvent`), new postgres concurrency test | inc 3 |
| 4 | Reconcile-on-billing (opt-in) | `membership-service.ts` (`reconcilePendingPaymentsForUser`), settings `autoReconcilePayments` (types/config/schema/store/workbench/i18n), `migrations/20261203130000_add_member_auto_reconcile.cjs`, `app/settings/page.tsx`, `app/settings/billing/page.tsx`, `tests/unit/settings.test.ts`, `tests/integration/settings-pages.test.tsx` | inc 4 |
| 5 | Admin list + bare refund | `membership-service.ts` (`refundMembershipPayment`, `listMembershipPayments`), refund route, `app/admin/membership-payments/page.tsx`, `membership-payments-console.tsx`, `app/admin/page.tsx`, tests | inc 5 |
| 6 | Environment guard | `config-guard.ts`, `payment-provider-selector.ts`, `instrumentation.ts`, `config-guard.test.ts` | inc 6 |

Increments 1, 3 and 6 have no cross-increment dependency; 4 depends on 1+2; 5 depends on 1+2.

## Two spec refinements this plan makes concrete

The spec flags both areas as "to confirm during implementation" (§8). This plan resolves them; the
type changes are minimal and are made in **Increment 1**'s port so later increments compile.

1. **`queryPayment` must express "still pending at bKash."** The spec's `NormalizedEvent.status` is
   `"confirmed" | "failed" | "cancelled"`, but reconciliation (§4.5 step 4) must *not* transition a
   still-pending payment. Widen the union to `"pending" | "confirmed" | "failed" | "cancelled"` and
   teach `activateFromProviderEvent` that `"pending"` is a no-op (`ignored`). Stripe/SSLCommerz never
   emit `"pending"`, so they are unaffected.
2. **bKash `/payment/refund` needs the original `trxID`, not our invoice.** Add `gatewayTrxId` to
   `RefundRequest` (the spec's shape omits it). The service passes `payment.gatewayTrxId`, which
   increment 1/3 persist at confirmation.

---

## Increment 1 — Persist gateway identifiers

**Goal.** Persist `gateway_payment_id`, `gateway_trx_id`, `refunded_at`, `refund_reference`; expose
the repository methods and provider-port surface every later increment needs.

### 1.1 Migration

File: `migrations/20261203120000_membership_payment_gateway_ids.cjs`

```js
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("membership_payments", {
    gateway_payment_id: { type: "text" },
    gateway_trx_id: { type: "text" },
    refunded_at: { type: "timestamptz" },
    refund_reference: { type: "text" },
  });

  // A refunded row must carry a refund timestamp — never a bare status flip.
  pgm.addConstraint("membership_payments", "membership_payments_refunded_check", {
    check: "refunded_at IS NULL OR status = 'refunded'",
  });

  pgm.sql(
    `CREATE INDEX membership_payments_gateway_payment_id_idx ON public.membership_payments (gateway_payment_id)`,
  );
  // Supports the reconciliation "stale pending" scan (increment 4).
  pgm.sql(
    `CREATE INDEX membership_payments_status_created_idx ON public.membership_payments (status, created_at DESC)`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS public.membership_payments_status_created_idx`);
  pgm.sql(`DROP INDEX IF EXISTS public.membership_payments_gateway_payment_id_idx`);
  pgm.dropConstraint("membership_payments", "membership_payments_refunded_check", { ifExists: true });
  pgm.dropColumns("membership_payments", [
    "gateway_payment_id",
    "gateway_trx_id",
    "refunded_at",
    "refund_reference",
  ]);
};
```

### 1.2 Domain types + provider port

File: `src/modules/membership/domain/membership-types.ts`

Add to `MembershipPayment` (keep the optional `?` — legacy rows have nulls):

```ts
  gatewayPaymentId?: string;
  gatewayTrxId?: string;
  refundedAt?: string;
  refundReference?: string;
```

Extend the actor with roles (increment 5 needs the admin gate; the field stays optional so the
existing `{ id }` callers keep compiling):

```ts
export type MembershipActor = { id: string; roles?: readonly string[] };
```

Extend `MembershipRepository` with the read/write/transaction surface (all later increments):

```ts
export interface MembershipRepository {
  createPayment(payment: MembershipPayment): Promise<void>;
  getPaymentById(id: string): Promise<MembershipPayment | undefined>;
  getPaymentByReference(
    provider: string,
    providerReference: string,
  ): Promise<MembershipPayment | undefined>;
  updatePayment(payment: MembershipPayment): Promise<void>;
  setGatewayPaymentId(id: string, gatewayPaymentId: string): Promise<void>;
  listPendingPaymentsByUser(userId: string): Promise<MembershipPayment[]>;
  listStalePendingPayments(olderThan: string): Promise<MembershipPayment[]>;
  listPayments(options: {
    limit: number;
    status?: MembershipPaymentStatus;
  }): Promise<MembershipPayment[]>;
  getMembership(userId: string): Promise<MembershipRecord | undefined>;
  upsertMembership(record: MembershipRecord): Promise<void>;
  setMembershipRevoked(userId: string, revokedAt: string): Promise<void>;
  /**
   * Runs `fn` against the payment identified by (provider, providerReference) inside one storage
   * unit of work. Postgres locks the row (`SELECT … FOR UPDATE`) and writes atomically (increment
   * 3); the in-memory store runs `fn` directly. The service owns the decision; the store owns
   * atomicity — so `activateFromProviderEvent` (increment 3) and `refundMembershipPayment`
   * (increment 5) are storage-agnostic.
   */
  transactPayment<T>(
    provider: string,
    providerReference: string,
    fn: (payment: MembershipPayment | undefined, tx: MembershipRepository) => Promise<T>,
  ): Promise<T>;
}
```

File: `src/modules/membership/domain/payment-provider.ts`

```ts
// Widen so `queryPayment` can say "still pending at the gateway" (see refinements above); carry the
// gateway's own transaction id (bKash `trxID`) so activation can persist it (`gatewayTrxId`).
export type NormalizedEvent = {
  providerReference: string;
  status: "pending" | "confirmed" | "failed" | "cancelled";
  amountMinor: number;
  currency: string;
  gatewayTrxId?: string;
};

// `gatewayPaymentId` is now required — every provider can supply its own id (bKash: paymentID,
// Stripe: session id, SSLCommerz: tran_id).
export type CheckoutResult = {
  url: string;
  providerReference: string;
  gatewayPaymentId: string;
};

export type RefundRequest = {
  gatewayPaymentId: string;
  gatewayTrxId: string; // bKash refunds address the original trxID
  providerReference: string;
  amountMinor: number;
  currency: string;
  reason: string;
};

export type RefundResult = {
  providerReference: string;
  refundReference: string; // bKash's refund trxID
  amountMinor: number;
  status: "refunded";
};

export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent>;
  queryPayment?(gatewayPaymentId: string): Promise<NormalizedEvent>; // increment 4
  refund?(request: RefundRequest): Promise<RefundResult>; // increment 5
}
```

### 1.3 Repositories

File: `src/modules/membership/infrastructure/membership-store.ts`

Refactor the two Map writes through a single `store()` helper and dedupe by id for the list reads:

```ts
function store(payment: MembershipPayment): void {
  payments.set(payment.id, payment);
  if (payment.providerReference) {
    payments.set(paymentKey(payment.provider, payment.providerReference), payment);
  }
}

function allPayments(): MembershipPayment[] {
  return [...new Map([...payments.values()].map((p) => [p.id, p])).values()];
}
```

`createPayment`/`updatePayment` call `store(payment)`. Add:

```ts
    async getPaymentById(id) {
      return payments.get(id);
    },
    async setGatewayPaymentId(id, gatewayPaymentId) {
      const payment = payments.get(id);
      if (payment) {
        store({ ...payment, gatewayPaymentId, updatedAt: new Date().toISOString() });
      }
    },
    async listPendingPaymentsByUser(userId) {
      return allPayments()
        .filter((p) => p.userId === userId && p.status === "pending")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async listStalePendingPayments(olderThan) {
      return allPayments()
        .filter((p) => p.status === "pending" && p.createdAt < olderThan)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async listPayments({ limit, status }) {
      return allPayments()
        .filter((p) => (status ? p.status === status : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    async setMembershipRevoked(userId, revokedAt) {
      const record = memberships.get(userId);
      if (record) {
        memberships.set(userId, { ...record, revokedAt, updatedAt: new Date().toISOString() });
      }
    },
    async transactPayment(provider, providerReference, fn) {
      // Single-threaded store: the callback runs against the live maps, no lock required.
      const self = getMemoryMembershipRepository();
      return fn(await self.getPaymentByReference(provider, providerReference), self);
    },
```

File: `src/modules/membership/infrastructure/postgres-membership-repository.ts`

- Widen the factory input from `Pool` to a `Queryable` so a transaction client can reuse it:

```ts
type Queryable = { query: Pool["query"] };
function createPostgresMembershipRepository(db: Queryable): MembershipRepository { /* … */ }
```

- Extend `PaymentRow` + `mapPaymentRow` with the four new columns
  (`gateway_payment_id`, `gateway_trx_id`, `refunded_at`, `refund_reference` → `toIso`/`?? undefined`).
- Extend the `updatePayment` `UPDATE` to also write
  `gateway_payment_id = $10, gateway_trx_id = $11, refunded_at = $12::timestamptz, refund_reference = $13`
  (activation writes `gateway_trx_id`; refund writes `refunded_at`/`refund_reference`).
- Add the new methods (same SQL shapes as the memory filters):

```ts
    async getPaymentById(id) {
      const { rows } = await db.query<PaymentRow>(`SELECT * FROM membership_payments WHERE id = $1 LIMIT 1`, [id]);
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },
    async setGatewayPaymentId(id, gatewayPaymentId) {
      await db.query(`UPDATE membership_payments SET gateway_payment_id = $2, updated_at = now() WHERE id = $1`, [id, gatewayPaymentId]);
    },
    async listPendingPaymentsByUser(userId) {
      const { rows } = await db.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE user_id = $1 AND status = 'pending' ORDER BY created_at DESC`,
        [userId],
      );
      return rows.map(mapPaymentRow);
    },
    async listStalePendingPayments(olderThan) {
      const { rows } = await db.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE status = 'pending' AND created_at < $1::timestamptz ORDER BY created_at ASC`,
        [olderThan],
      );
      return rows.map(mapPaymentRow);
    },
    async listPayments({ limit, status }) {
      const { rows } = status
        ? await db.query<PaymentRow>(
            `SELECT * FROM membership_payments WHERE status = $1 ORDER BY created_at DESC LIMIT $2`,
            [status, limit],
          )
        : await db.query<PaymentRow>(
            `SELECT * FROM membership_payments ORDER BY created_at DESC LIMIT $1`,
            [limit],
          );
      return rows.map(mapPaymentRow);
    },
    async setMembershipRevoked(userId, revokedAt) {
      await db.query(`UPDATE memberships SET revoked_at = $2::timestamptz, updated_at = now() WHERE user_id = $1`, [userId, revokedAt]);
    },
    async transactPayment(provider, providerReference, fn) {
      return withTransaction(async (client) => {
        const { rows } = await client.query<PaymentRow>(
          `SELECT * FROM membership_payments WHERE provider = $1 AND provider_reference = $2 FOR UPDATE`,
          [provider, providerReference],
        );
        const payment = rows[0] ? mapPaymentRow(rows[0]) : undefined;
        const tx = createPostgresMembershipRepository(client);
        return fn(payment, tx);
      });
    },
```

(`withTransaction` is added in increment 3 — in increment 1 the Postgres `transactPayment` can
temporarily delegate to the pool without a lock; increment 3 swaps it to `withTransaction`. If the
increments ship strictly in order, land `withTransaction` here instead and increment 3 only changes
`activateFromProviderEvent`.)

### 1.4 Provider ripple (`CheckoutResult.gatewayPaymentId`)

- `bkash-provider.ts` — `return { url: payload.bkashURL, providerReference: request.providerReference, gatewayPaymentId: payload.paymentID };`
- `stripe-provider.ts` — widen the response type to `{ id?: string; url?: string }`, require both, `return { url: payload.url, providerReference: request.providerReference, gatewayPaymentId: payload.id };`
- `sslcommerz-provider.ts` — SSLCommerz's `tran_id` *is* our reference; `return { url: payload.GatewayPageURL, providerReference: request.providerReference, gatewayPaymentId: request.providerReference };`
- `membership-service.ts` `startCheckout` — after `createCheckout`, stamp it:

```ts
  await getMembershipRepository().setGatewayPaymentId(paymentId, checkout.gatewayPaymentId);
```

- `tests/unit/membership-service.test.ts` `FAKE_PROVIDER.createCheckout` returns
  `{ url, providerReference, gatewayPaymentId: request.providerReference }`.
- `tests/unit/bkash-provider.test.ts` — the create assertion becomes
  `expect(result).toEqual({ url: "…", providerReference: "bkash-pay-1", gatewayPaymentId: "P1" })`.

### 1.5 Verify

```bash
npx vitest run tests/unit/membership-service.test.ts tests/unit/bkash-provider.test.ts
npm run typecheck
npm run test:postgres          # extend tests/postgres/membership-repository.test.ts to round-trip the new columns
```

Extend [membership-repository.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/membership-repository.test.ts)
with an assertion that `getPaymentById` reads back `gatewayPaymentId` after `setGatewayPaymentId`.

---

## Increment 2 — bKash resilience + structured logs

**Goal.** Every gateway call is bounded by a timeout, retried per read-safety, refreshed once on a
401, and logged on one `[payments]` surface.

### 2.1 Log surface

File: `src/modules/membership/infrastructure/payment-log.ts` (new)

```ts
export type PaymentLogEvent =
  | "checkout_start"
  | "checkout_created"
  | "gateway_call"
  | "gateway_retry"
  | "token_granted"
  | "token_refreshed"
  | "activation"
  | "reconcile"
  | "refund_requested"
  | "refund_settled";

/**
 * One `[payments]`-prefixed line per gateway interaction / decision (`D6`). Callers MUST NOT pass
 * app secrets, the bearer token, or an unmasked phone number — pass a masked tail only.
 */
export function logPaymentEvent(event: PaymentLogEvent, fields: Record<string, unknown>): void {
  const line = `[payments] ${JSON.stringify({ event, ...fields })}`;
  if (fields.level === "error") {
    console.error(line);
  } else {
    console.info(line);
  }
}
```

### 2.2 Provider rewrite

File: `src/modules/membership/infrastructure/providers/bkash-provider.ts`

- Add `timeoutMs?: number` to `BkashConfig`; resolve `const timeoutMs = config.timeoutMs ?? readTimeout();`
  where `readTimeout()` reads `BKASH_HTTP_TIMEOUT_MS` (default `10000`).
- Add an internal error carrying the HTTP status so `authed` can single out a 401:

```ts
class BkashHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "BkashHttpError";
  }
}

function toMembershipError(error: unknown): MembershipError {
  if (error instanceof MembershipError) return error;
  if (error instanceof BkashHttpError) {
    return new MembershipError(`bKash rejected the request (${error.status}).`, "MEMBERSHIP_PROVIDER_INVALID", 502);
  }
  return new MembershipError("bKash could not be reached.", "MEMBERSHIP_PROVIDER_INVALID", 502);
}
```

- Replace `post<T>` with a timeout-aware, retry-aware version. Retry policy is keyed by path (`D5`):

```ts
const RETRYABLE_PATHS = new Set(["/token/grant", "/payment/status", "/payment/query", "/payment/refund"]);
const MAX_ATTEMPTS = 3;
const BACKOFF_BASE_MS = 300;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number, cap: number): number {
  const base = BACKOFF_BASE_MS * 2 ** (attempt - 1);
  return Math.min(base + Math.floor(Math.random() * BACKOFF_BASE_MS), cap);
}

async function fetchOnce(path: string, body: unknown, headers: Record<string, string>): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(`${checkoutBase}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new MembershipError("bKash timed out.", "MEMBERSHIP_PROVIDER_INVALID", 502);
    }
    throw new MembershipError("bKash could not be reached.", "MEMBERSHIP_PROVIDER_INVALID", 502);
  } finally {
    clearTimeout(timer);
  }
}

async function post<T extends BkashEnvelope>(path: string, body: unknown, headers: Record<string, string>): Promise<T> {
  // `/create` is not idempotent — never retried. `/execute` is handled by `parseWebhook` (one
  // transport-level retry, then the status fallback), so it is not in RETRYABLE_PATHS either.
  const attempts = RETRYABLE_PATHS.has(path) ? MAX_ATTEMPTS : 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetchOnce(path, body, headers);
    } catch (error) {
      lastError = error;
      logPaymentEvent("gateway_call", { provider: "bkash", path, attempt, outcome: "transport_error", durationMs: Date.now() - startedAt, level: "error" });
      if (attempt < attempts) {
        logPaymentEvent("gateway_retry", { provider: "bkash", path, attempt, outcome: "retry" });
        await sleep(backoffMs(attempt, timeoutMs));
        continue;
      }
      throw error;
    }

    const durationMs = Date.now() - startedAt;
    if (response.ok) {
      logPaymentEvent("gateway_call", { provider: "bkash", path, attempt, outcome: "ok", durationMs });
      return (await response.json()) as T;
    }

    const retryableStatus = response.status === 429 || response.status >= 500;
    logPaymentEvent("gateway_call", { provider: "bkash", path, attempt, outcome: `http_${response.status}`, durationMs, level: "error" });
    if (attempt < attempts && retryableStatus) {
      logPaymentEvent("gateway_retry", { provider: "bkash", path, attempt, outcome: "retry", status: response.status });
      await sleep(backoffMs(attempt, timeoutMs));
      continue;
    }
    throw new BkashHttpError(response.status, `bKash rejected the request (${response.status}).`);
  }

  throw toMembershipError(lastError);
}
```

- `grantToken` converts its `post` failure and logs the grant:

```ts
    let payload: GrantResponse;
    try {
      payload = await post<GrantResponse>(
        "/token/grant",
        { app_key: config.appKey, app_secret: config.appSecret },
        { username: config.username, password: config.password },
      );
    } catch (error) {
      throw toMembershipError(error);
    }
    if (!payload.id_token) { /* unchanged */ }
    tokenCache.set(cacheKey, { token: payload.id_token, expiresAt: Date.now() + ttlMs - TOKEN_SAFETY_MS });
    logPaymentEvent("token_granted", { provider: "bkash", outcome: "ok" });
    return payload.id_token;
```

- `authed` gains refresh-on-401 (`D5`):

```ts
  async function authed<T extends BkashEnvelope>(path: string, body: unknown): Promise<T> {
    const token = await grantToken();
    try {
      return await post<T>(path, body, { Authorization: token, "X-APP-Key": config.appKey });
    } catch (error) {
      if (error instanceof BkashHttpError && error.status === 401) {
        tokenCache.delete(cacheKey);
        logPaymentEvent("token_refreshed", { provider: "bkash", path, outcome: "refresh" });
        const fresh = await grantToken();
        return await post<T>(path, body, { Authorization: fresh, "X-APP-Key": config.appKey });
      }
      throw toMembershipError(error);
    }
  }
```

- Add `queryPayment` (the `"pending"` mapping is the refinement from the top of this plan):

```ts
  function toQueryEvent(payment: PaymentResponse): NormalizedEvent {
    if (!payment.merchantInvoiceNumber) {
      throw new MembershipError("bKash response has no merchant invoice number.", "MEMBERSHIP_VALIDATION_FAILED", 502);
    }
    const amount = Number(payment.amount);
    const status: NormalizedEvent["status"] =
      payment.statusCode === "0000" && payment.transactionStatus === "Completed"
        ? "confirmed"
        : payment.transactionStatus === "Cancelled"
          ? "cancelled"
          : payment.transactionStatus === "Failed"
            ? "failed"
            : "pending";
    return {
      providerReference: payment.merchantInvoiceNumber,
      status,
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: (payment.currency ?? "BDT").toUpperCase(),
    };
  }

  async function queryPayment(gatewayPaymentId: string): Promise<NormalizedEvent> {
    const current = await authed<PaymentResponse>("/payment/query", { paymentID: gatewayPaymentId });
    return toQueryEvent(current);
  }
```

- Add `refund` (uses the persisted `gatewayTrxId`; never retried on an ambiguous non-network failure —
  `post`'s retry already only fires on transport/429/5xx, and a duplicate `paymentID` refund is
  rejected by bKash, which surfaces as a non-retryable 4xx):

```ts
  async function refund(request: RefundRequest): Promise<RefundResult> {
    const payload = await authed<RefundResponse>("/payment/refund", {
      paymentID: request.gatewayPaymentId,
      trxID: request.gatewayTrxId,
      amount: (request.amountMinor / 100).toFixed(2),
      currency: request.currency,
      reason: request.reason,
    });

    if (payload.statusCode !== "0000" || !payload.trxID) {
      throw new MembershipError(
        payload.statusMessage ?? payload.errorMessage ?? "bKash did not confirm the refund.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const amount = Number(payload.amount);
    return {
      providerReference: request.providerReference,
      refundReference: payload.trxID,
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : request.amountMinor,
      status: "refunded",
    };
  }
```

- `createCheckout` logs `checkout_created`; the return exports `queryPayment` and `refund`:
  `return { name: "bkash", createCheckout, parseWebhook, queryPayment, refund };`

### 2.3 Verify

```bash
npx vitest run tests/unit/bkash-provider.test.ts
npm run typecheck
```

Extend [bkash-provider.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/bkash-provider.test.ts)
(fake `fetchImpl` records calls; add `timeoutMs: 50` to `CONFIG` so the abort case is fast) with:

```ts
it("aborts a hung call at the timeout", async () => {
  const fetchImpl = (async (_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;
  await expect(createBkashProvider({ ...CONFIG, timeoutMs: 20 }, fetchImpl).createCheckout(REQUEST)).rejects.toThrow(/timed out/i);
});

it("retries a read-safe status query on 5xx then succeeds", async () => { /* fake: first /payment/query → 503, second → COMPLETED; assert status confirmed and 2 calls */ });
it("never retries /create", async () => { /* fake: /create → 500 always; assert exactly 1 /create call */ });
it("refreshes the token once on a 401", async () => { /* fake: first authed call → 401, next → ok; assert 2 /token/grant calls */ });
```

---

## Increment 3 — Atomic activation

**Goal.** One transaction, row-locked, so concurrent duplicate deliveries produce exactly one
confirmed payment and exactly one membership.

### 3.1 Platform helper

File: `src/modules/platform/infrastructure/postgres-config.ts`

```ts
import { Pool, type PoolClient, type PoolConfig } from "pg";

/**
 * Runs `fn` inside a single Postgres transaction on a checked-out client, committing on success and
 * rolling back on any throw. Mirrors the table-as-queue pattern the media-transcode repository uses.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getSharedPostgresPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
```

### 3.2 Service: activation through the transaction

File: `src/modules/membership/application/membership-service.ts`

Rewrite `activateFromProviderEvent` so the idempotency check, amount check, window compute and both
writes all happen inside `repository.transactPayment(...)`:

```ts
export async function activateFromProviderEvent(
  providerName: string,
  event: NormalizedEvent,
): Promise<ActivationOutcome> {
  const repository = getMembershipRepository();

  return repository.transactPayment(providerName, event.providerReference, async (payment, tx) => {
    if (!payment) {
      return { status: "ignored" };
    }
    if (payment.status === "confirmed") {
      return { status: "already_confirmed" };
    }
    if (payment.status === "refunded") {
      return { status: "ignored" };
    }
    // A still-pending gateway answer must not move the payment (reconcile, increment 4).
    if (event.status === "pending") {
      return { status: "ignored" };
    }
    if (event.status !== "confirmed") {
      await tx.updatePayment({
        ...payment,
        status: event.status === "cancelled" ? "cancelled" : "failed",
        updatedAt: new Date().toISOString(),
      });
      return { status: "updated" };
    }
    if (event.amountMinor !== payment.amountMinor) {
      throw new MembershipError(
        "The confirmed amount does not match the recorded payment amount.",
        "MEMBERSHIP_AMOUNT_MISMATCH",
        409,
      );
    }

    const plan = payment.planCode ? resolvePlanByCode(payment.planCode) : undefined;
    const termDays = payment.accessDays ?? plan?.termDays;
    if (!termDays) {
      throw new MembershipError("The payment has no resolvable term length.", "MEMBERSHIP_VALIDATION_FAILED", 500);
    }

    const existing = await tx.getMembership(payment.userId);
    const now = new Date();
    const stillActive =
      existing && !existing.revokedAt && new Date(existing.accessEndsAt).getTime() > now.getTime();
    const window = computeAccessWindow(stillActive ? new Date(existing.accessEndsAt) : now, termDays);
    const confirmedAt = now.toISOString();

    logPaymentEvent("activation", {
      provider: providerName,
      providerReference: event.providerReference,
      gatewayPaymentId: payment.gatewayPaymentId,
      outcome: "activated",
    });

    await tx.updatePayment({
      ...payment,
      status: "confirmed",
      confirmedAt,
      accessAppliedAt: confirmedAt,
      gatewayTrxId: event.gatewayTrxId ?? payment.gatewayTrxId,
      updatedAt: confirmedAt,
    });
    await tx.upsertMembership({
      userId: payment.userId,
      accessStartsAt: window.startsAt,
      accessEndsAt: window.endsAt,
      updatedAt: confirmedAt,
    });

    return { status: "activated" };
  });
}
```

> `gatewayTrxId` is carried on `NormalizedEvent` (added in increment 1) and populated in the bKash
> adapter's `toEvent`/`toQueryEvent` (`payment.trxID`), so activation persists it (acceptance
> criterion 1). Stripe/SSLCommerz may leave it undefined.

### 3.3 Verify

```bash
npx vitest run tests/unit/membership-service.test.ts
npm run test:postgres
npm run typecheck
```

New `tests/postgres/membership-activation-concurrency.test.ts` (guarded by `describe.skipIf(!HAS_POSTGRES)`,
like [membership-repository.test.ts](file:///c:/Users/USER/New%20folder/tests/postgres/membership-repository.test.ts)):
create one `pending` payment, then `await Promise.all([activateFromProviderEvent(p,"ref"), activateFromProviderEvent(p,"ref")])`;
assert exactly one row has `status='confirmed'` and exactly one `memberships` row exists for the user.

---

## Increment 4 — Reconcile-on-billing

**Goal.** A payment whose browser never returned is recovered on the next `/settings/billing` visit —
**but only when the member has switched the setting on**, reusing `activateFromProviderEvent`, with no
background job (`D2`). The control is a saved member preference, not a one-shot button, so the choice
persists. **Rationale (D2 review):** in Bangladesh members reconcile bKash payments manually, so a
silent automatic check on every billing view is culturally wrong; the member opts in.

### 4.1 Member preference `autoReconcilePayments` (default OFF)

File: `src/modules/settings/domain/settings-types.ts` — add to `MemberPreferences` (required) and
`UpdatePreferencesInput` (optional):

```ts
  /** Opt-in for the billing page to re-check pending payments at the gateway (D2 review). Off by default. */
  autoReconcilePayments: boolean;
```

File: `src/modules/settings/domain/settings-config.ts`

```ts
/** The billing page only re-checks pending payments when the member opts in (`D2` review). */
export const DEFAULT_AUTO_RECONCILE_PAYMENTS = false;
// …and inside createDefaultPreferences: autoReconcilePayments: DEFAULT_AUTO_RECONCILE_PAYMENTS,
```

File: `src/modules/settings/domain/settings-schemas.ts` — add `autoReconcilePayments: z.boolean().optional(),`
to `updatePreferencesSchema`.

File: `migrations/20261203130000_add_member_auto_reconcile.cjs` (new)

```js
exports.up = (pgm) => {
  pgm.addColumns("member_preferences", {
    auto_reconcile_payments: { type: "boolean", notNull: true, default: false },
  });
};
exports.down = (pgm) => {
  pgm.dropColumns("member_preferences", ["auto_reconcile_payments"]);
};
```

File: `src/modules/settings/infrastructure/postgres-settings-repository.ts` — add
`auto_reconcile_payments` to the row type, the SELECT, the INSERT column list / `VALUES`, the
`ON CONFLICT … auto_reconcile_payments = EXCLUDED.auto_reconcile_payments`, the `RETURNING`, and
`mapPreferencesRow`.

File: `src/modules/settings/ui/settings-workbench.tsx` — add `membershipTitle`,
`autoReconcileLabel` (default "Automatic payment check"), `autoReconcileDescription` to the labels;
hold `autoReconcilePayments` in state (init from `initialPreferences`, reset on discard); send it in
the `/api/settings` PATCH body; render a `<section className="settings-section">` with a `ToggleRow`
before Accessibility.

Files: `src/modules/experience/i18n/messages/en/settings.ts` + `…/bn/settings.ts` +
`app/settings/page.tsx` — thread `settings.workbench.membershipTitle`, `.autoReconcileLabel`,
`.autoReconcileDescription` (Bangla: "সদস্যপদ", "স্বয়ংক্রিয় পেমেন্ট যাচাই", …).

### 4.2 Service

File: `src/modules/membership/application/membership-service.ts`

```ts
const RECONCILE_FLOOR_MS = 60_000; // do not disturb a payment that may still be mid-checkout
const RECONCILE_CAP = 5;

/**
 * Best-effort repair of a member's stuck `pending` payments. Never throws into a render: a gateway
 * failure is logged and swallowed. Empty-pending members cost nothing (no gateway call).
 */
export async function reconcilePendingPaymentsForUser(
  userId: string,
  deps: { provider?: PaymentProvider } = {},
): Promise<number> {
  const repository = getMembershipRepository();
  const pending = await repository.listPendingPaymentsByUser(userId);
  const floor = Date.now() - RECONCILE_FLOOR_MS;
  const candidates = pending
    .filter((p) => p.gatewayPaymentId && new Date(p.createdAt).getTime() < floor)
    .slice(0, RECONCILE_CAP);

  let confirmed = 0;
  for (const payment of candidates) {
    try {
      const provider = deps.provider ?? getPaymentProvider(payment.provider);
      if (!provider.queryPayment) continue;
      const event = await provider.queryPayment(payment.gatewayPaymentId!);
      const outcome = await activateFromProviderEvent(payment.provider, event);
      logPaymentEvent("reconcile", {
        provider: payment.provider,
        providerReference: payment.providerReference,
        gatewayPaymentId: payment.gatewayPaymentId,
        outcome: outcome.status,
      });
      if (outcome.status === "activated") confirmed += 1;
    } catch (error) {
      logPaymentEvent("reconcile", {
        provider: payment.provider,
        providerReference: payment.providerReference,
        gatewayPaymentId: payment.gatewayPaymentId,
        outcome: "error",
        level: "error",
      });
      // Swallow: reconciliation is best-effort and must never break the billing page.
    }
  }
  return confirmed;
}
```

`membership-service.ts` now imports `getPaymentProvider` and `logPaymentEvent`. The provider selector
import direction is fine (application → infrastructure within the same module).

### 4.3 Billing wiring (gated by the preference)

File: `app/settings/billing/page.tsx` — before reading state, re-check **only if the member opted in**:

```ts
  const preferences = await getPreferences(viewer.actor);
  if (preferences.autoReconcilePayments) {
    await reconcilePendingPaymentsForUser(viewer.user.id);
  }
  const state = await getMembershipState(viewer.user.id);
```

`reconcilePendingPaymentsForUser` already swallows gateway errors, so no extra try/catch is needed.

### 4.4 Verify

```bash
npx vitest run tests/unit/membership-service.test.ts tests/unit/settings.test.ts tests/integration/settings-pages.test.tsx
npm run typecheck
```

- `tests/unit/settings.test.ts`: defaults include `autoReconcilePayments === false`; the opt-in
  round-trips (`updatePreferences(member, { autoReconcilePayments: true })` → `true`).
- `tests/integration/settings-pages.test.tsx`: the workbench renders a "Membership" section whose
  "Automatic payment check" switch is `aria-checked="false"` by default.
- `tests/unit/membership-service.test.ts`: a `pending` payment older than the floor with a fake
  provider whose `queryPayment` returns `confirmed` → `reconcilePendingPaymentsForUser` returns `1`
  and the membership is active; a `queryPayment` that returns `pending` leaves it untouched.

---

## Increment 5 — Admin list + bare admin refund

**Goal.** A read-only admin ledger of every membership payment and an admin-only refund rail. There
is **no** policy classifier and **no** published policy page. **Rationale (design review):**
Bangladesh has no refund-policy framework, so the Bongo-streaming "no refunds + five exceptions"
model does not fit this market; the operator decides deliberately and bKash records the reason.

> This increment **supersedes** the spec's `refund-policy.ts`, `classifyRefund`/`RefundException`,
> and `app/refund-policy/page.tsx`, and decisions `D8`/`D9`/`D10`. Those artifacts are dropped.

### 5.1 Service

File: `src/modules/membership/application/membership-service.ts`

```ts
/** Guards the admin-only membership operator surfaces. */
function requireAdmin(actor: MembershipActor): void {
  if (!actor.roles?.includes("admin")) {
    throw new MembershipError("Administrator access is required.", "MEMBERSHIP_FORBIDDEN", 403);
  }
}

/**
 * The admin-only membership-payment ledger, most recent first. Read-only: the operator surface
 * lists every payment regardless of status so a refund can be issued deliberately.
 */
export async function listMembershipPayments(
  actor: MembershipActor,
  options: { limit?: number; status?: MembershipPaymentStatus } = {},
): Promise<MembershipPayment[]> {
  requireAdmin(actor);
  return getMembershipRepository().listPayments({ limit: options.limit ?? 100, status: options.status });
}

/**
 * Admin-initiated refund of a confirmed payment. No member-facing flow and no policy classifier: the
 * operator decides and the gateway records the reason. The refund is written atomically with the
 * payment's `refunded` state; `revokeAccess` additionally ends the member's access window.
 */
export async function refundMembershipPayment(
  actor: MembershipActor,
  paymentId: string,
  options: { reason: string; revokeAccess: boolean },
  deps: { provider?: PaymentProvider } = {},
): Promise<MembershipPayment> {
  requireAdmin(actor);
  const repository = getMembershipRepository();
  const payment = await repository.getPaymentById(paymentId);

  if (!payment) {
    throw new MembershipError("The payment does not exist.", "MEMBERSHIP_NOT_FOUND", 404);
  }
  if (payment.status !== "confirmed" || !payment.gatewayPaymentId || !payment.providerReference) {
    throw new MembershipError(
      "Only a confirmed payment with a gateway id can be refunded.",
      "MEMBERSHIP_VALIDATION_FAILED",
      400,
    );
  }

  const provider = deps.provider ?? getPaymentProvider(payment.provider);
  if (!provider.refund) {
    throw new MembershipError("The payment provider does not support refunds.", "MEMBERSHIP_PROVIDER_INVALID", 400);
  }

  logPaymentEvent("refund_requested", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "requested",
  });

  const result = await provider.refund({
    gatewayPaymentId: payment.gatewayPaymentId,
    gatewayTrxId: payment.gatewayTrxId ?? "",
    providerReference: payment.providerReference,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    reason: options.reason,
  });

  const refunded = await repository.transactPayment(
    payment.provider,
    payment.providerReference,
    async (locked, tx) => {
      const current = locked ?? payment;
      const at = new Date().toISOString();
      const next: MembershipPayment = {
        ...current,
        status: "refunded",
        refundedAt: at,
        refundReference: result.refundReference,
        updatedAt: at,
      };
      await tx.updatePayment(next);
      if (options.revokeAccess) {
        await tx.setMembershipRevoked(current.userId, at);
      }
      return next;
    },
  );

  logPaymentEvent("refund_settled", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "refunded",
  });

  return refunded;
}
```

### 5.2 Route

File: `app/api/admin/membership-payments/[id]/refund/route.ts` (new) — mirrors the
[admin tasks route](file:///c:/Users/USER/New%20folder/app/api/admin/tasks/route.ts) actor resolution:

```ts
import { NextRequest, NextResponse } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { refundMembershipPayment } from "@/src/modules/membership/application/membership-service";
import { membershipErrorResponse } from "@/src/modules/membership/api/membership-http";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ error: { code: "AUTH_UNAUTHORIZED", message: "Authentication is required." } }, { status: 401 });
  }

  try {
    const session = await getSessionFromAccessToken(token);
    const { id } = await context.params;
    const body = (await request.json()) as { reason?: string; revokeAccess?: boolean };
    const payment = await refundMembershipPayment(
      { id: session.user.id, roles: session.user.roles },
      id,
      { reason: body.reason?.trim() || "admin_initiated", revokeAccess: Boolean(body.revokeAccess) },
    );
    return NextResponse.json({ payment });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}
```

Status codes come from `MembershipError` (`401` unauthorized, `403` forbidden, `404` not found, `400`
validation, `502` provider). Covered by the existing `/admin/:path*` middleware matcher — **no
middleware change**.

### 5.3 Admin list page + console island

File: `app/admin/membership-payments/page.tsx` (new) — server component, same shape as
[app/admin/payments/page.tsx](file:///c:/Users/USER/New%20folder/app/admin/payments/page.tsx):
`getCommunityViewer()` + `canManagePayments(viewer.user.roles)` gate, then
`listMembershipPayments(viewer.actor, { limit: 100 })`, then render the roster through the client
island. Each row shows date / member / plan / amount / status / `providerReference` / `gatewayTrxId`,
and a **Refund** control only on `confirmed` rows.

File: `src/modules/membership/ui/membership-payments-console.tsx` (new) — client island
(`"use client"`), mirroring
[payments-console.tsx](file:///c:/Users/USER/New%20folder/src/modules/payments/ui/payments-console.tsx).
The Refund action `window.prompt`s a reason, then `fetch`es
`POST /api/admin/membership-payments/${payment.id}/refund` with `{ reason, revokeAccess: false }` and
calls `router.refresh()`.

File: `app/admin/page.tsx` — add a presentation-only link:
`<Link className="inline-link" href="/admin/membership-payments">Membership Payments</Link>`.

### 5.4 Verify

```bash
npx vitest run tests/unit/membership-service.test.ts tests/integration/membership-refund-route.test.ts
npm run typecheck
```

- `tests/unit/membership-service.test.ts`: `listMembershipPayments` rejects non-admins (403) and
  returns the ledger (most-recent-first, status filter); `refundMembershipPayment` rejects non-admins
  (403), unknown ids (404), non-confirmed payments (400); a successful refund sets `status='refunded'`
  + `refundedAt` + `refundReference`; `revokeAccess: true` sets `revokedAt`.
- `tests/integration/membership-refund-route.test.ts`: 401 (no cookie), 403 (non-admin),
  404 (unknown id), 400 (non-confirmed), 200 (refunded through a stubbed bKash gateway).

---

## Increment 6 — Environment guard

**Goal.** Sandbox credentials in production (or live credentials outside it) refuse to boot (`D4`).

### 6.1 Guard

File: `src/modules/membership/infrastructure/config-guard.ts` (new)

```ts
import { MembershipError } from "../domain/membership-errors";

/** Hard-fails on a dangerous bKash environment pairing (`D4`) — never a warning. */
export function assertBkashEnvironment(
  config: { baseUrl: string },
  env: { nodeEnv: string },
): void {
  const isSandbox = /sandbox/i.test(config.baseUrl);

  if (env.nodeEnv === "production" && isSandbox) {
    throw new MembershipError(
      "bKash is configured with sandbox credentials in production.",
      "MEMBERSHIP_PROVIDER_INVALID",
      500,
    );
  }
  if (env.nodeEnv !== "production" && !isSandbox) {
    throw new MembershipError(
      "bKash is configured with live credentials outside production.",
      "MEMBERSHIP_PROVIDER_INVALID",
      500,
    );
  }
}
```

### 6.2 Wiring (two places, so it cannot be bypassed)

File: `src/modules/membership/infrastructure/providers/payment-provider-selector.ts` — call it in the
`bkash` branch before `createBkashProvider`, and export a boot-time helper:

```ts
export function assertPaymentProviderEnvironment(): void {
  const name = process.env.MEMBERSHIP_PAYMENT_PROVIDER ?? "bkash";
  if (name !== "bkash") return;
  const baseUrl = process.env.BKASH_BASE_URL ?? "https://tokenized.sandbox.bka.sh/v1.2.0-beta";
  assertBkashEnvironment({ baseUrl }, { nodeEnv: process.env.NODE_ENV ?? "development" });
}
```

File: `instrumentation.ts` — add alongside the existing boot assertions (still inside the
`NEXT_RUNTIME === "nodejs"` + not-build guard):

```ts
    const { assertPaymentProviderEnvironment } = await import(
      "@/src/modules/membership/infrastructure/providers/payment-provider-selector"
    );

    assertPaymentProviderEnvironment();
```

### 6.3 Verify

```bash
npx vitest run tests/unit/config-guard.test.ts
npm run typecheck
```

`tests/unit/config-guard.test.ts`: sandbox base + `production` throws; live base + `development`
throws; sandbox + `development` passes; live + `production` passes.

---

## Acceptance-criteria → proof (spec §5)

| # | Criterion | Proof |
|---|---|---|
| 1 | `paymentID`/`trxID` persisted, visible on admin page | inc 1 migration + `setGatewayPaymentId`; inc 3 persists `gatewayTrxId`; admin list page (§5.4) |
| 2 | Concurrent duplicate activation → one payment + one membership | inc 3 `tests/postgres/membership-activation-concurrency.test.ts` |
| 3 | Lost callback recovered on `/settings/billing` | inc 4 `reconcilePendingPaymentsForUser` + wiring + unit case |
| 4 | Timeout aborts; read-safe retries; `/create` never | inc 2 `bkash-provider.test.ts` (timeout / retry / no-retry cases) |
| 5 | 401 → one refresh-and-retry | inc 2 `authed` + test case |
| 6 | Sandbox-in-prod / live-in-dev fails fast | inc 6 `config-guard.test.ts` |
| 7 | Admin refund → `refunded` + `refund_reference`; access revoked iff `revokeAccess` | inc 5 service + route integration tests |
| 8 | Every interaction logs one `[payments]` line; no secrets | inc 2 `payment-log.ts`; log calls in provider/service |
| 9 | Admin ledger lists every payment most-recent-first and refuses non-admins | inc 5 `listMembershipPayments` + route admin gate + unit/integration tests |

## Open questions

1. **bKash `/payment/refund` requires `trxID`** — this plan adds `gatewayTrxId` to `RefundRequest`
   and relies on increment 3 persisting it. Confirm against bKash's Tokenized Checkout v1.2.0-beta
   docs that `paymentID` + `trxID` + `amount` + `reason` is the accepted body, and that a duplicate
   refund is rejected (not doubled) so the retry policy is safe.
2. **Reconcile opt-in discoverability** — the automatic check is off by default; confirm the Settings
   toggle copy makes the manual-reconcile norm clear enough that members who need it find it.
3. **Admin refund `reason`** — the operator types a free-text reason (prompted in the console island).
   Confirm whether a short fixed dropdown (e.g. duplicate / not-delivered / our-error / other) is
   wanted, or free text alone is acceptable for the audit trail.
4. **Reconcile `timeoutMs` in `instrumentation.ts`** — confirm the guard runs wherever the bKash env
   is loaded (Docker Compose / Doppler-injected), per spec §8.

## Out of scope

Unchanged from the spec §9: a background reconciliation job (the `listStalePendingPayments` input is
left ready but unused); a shared/distributed bKash token store; a member-facing self-service refund
flow; refunding the admin revenue ledger (`payments` module — separate book of record); multi-currency
/ non-BDT checkout; partial-refund amounts; automated payout reconciliation against a bKash
settlement report; VAT-on-top and wallet rounding (`D12` — documented open decisions only).
