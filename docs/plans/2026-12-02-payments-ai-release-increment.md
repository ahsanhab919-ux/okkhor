# Plan: Payments, AI Summaries & Release Increment

Source: assessment of the current tree (2026-12-02) against the existing module conventions.
Created: 2026-12-02
Status: draft for review

## Summary

Three independent, additive workstreams:

- **A — bKash checkout.** Add `bkash` as a first-class membership payment provider alongside
  `sslcommerz` and `stripe`, implementing the existing `PaymentProvider` port with bKash's
  Tokenized Checkout API. The bKash/Nagad rails that SSLCommerz already aggregates stay available;
  this adds a *direct* bKash integration for native bKash UX and separate settlement.
- **B — OpenRouter summaries.** Add `openrouter` to the summarization driver selector next to
  `fake` and `gemini`, implementing the same `SummaryProvider` port against OpenRouter's
  OpenAI-compatible chat-completions endpoint.
- **C — Doppler release workflow.** Add a CI workflow that *checks* the Doppler `prd` config against
  a required-secrets manifest (drift guard), and document how the deploy pipeline consumes it.

Each workstream follows the repository's established shape: `<module>/{domain,application,
infrastructure,api}` layout, a `*_DRIVER` / `*_PROVIDER` environment selector, a memory-backed test
double, `*Error` classes carrying an HTTP status, and Vitest under the `@/` alias.

## Assessment — what exists today (evidence-backed)

| Area | Verdict | Evidence |
|---|---|---|
| bKash checkout | **Absent** | `getPaymentProvider` handles only `stripe` and `sslcommerz` (`src/modules/membership/infrastructure/providers/payment-provider-selector.ts`). bKash appears as UI copy only (`src/modules/experience/ui/scholar-os/wallet-screen.tsx` → "bKash / Nagad (MFS)"). SSLCommerz already surfaces bKash/Nagad as BD methods. |
| OpenRouter summaries | **Absent** | `AI_SUMMARY_DRIVER = auto \| fake \| gemini` (`src/modules/summarization/domain/summarization-config.ts`); providers are only `fake-summary-provider.ts` and `gemini-summary-provider.ts`. No `openrouter` string anywhere. |
| Doppler release workflow | **Absent** | Only `.github/workflows/ci.yml` exists and it has no Doppler step. Doppler appears exclusively in the (unapproved) `docs/plans/2026-12-02-selfhost-production-go-live.md`. |

## Files (whole-plan)

- Create:
  - `src/modules/membership/infrastructure/providers/bkash-provider.ts`
  - `src/modules/summarization/infrastructure/openrouter-summary-provider.ts`
  - `.github/workflows/doppler-check.yml`
  - `infrastructure/required-secrets.txt`
  - `tests/unit/bkash-provider.test.ts`
  - `tests/unit/openrouter-summary-provider.test.ts`
- Modify:
  - `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`
  - `app/api/payments/webhooks/[provider]/route.ts` *(bKash callback is a GET redirect — see A.4)*
  - `src/modules/summarization/domain/summarization-config.ts`
  - `src/modules/summarization/infrastructure/summary-provider.ts`
  - `src/modules/summarization/infrastructure/gemini-summary-provider.ts` *(extract shared prompt/parse helpers)*
  - `.env.example`, `infrastructure/.env.production.example`, `infrastructure/docker-compose.prod.yml`
  - `app/admin/ai/page.tsx`
  - `docs/configuration.md`, `docs/architecture/payments-slice.md`, `docs/architecture/ai-summarization-slice.md`
  - `tests/unit/summarization.test.ts`, `tests/integration/admin-ai-page.test.tsx`

## Decomposition

- Task A1: bKash provider adapter — Files: `bkash-provider.ts`, `tests/unit/bkash-provider.test.ts`
- Task A2: Register bKash in the selector + env/docs — Files: `payment-provider-selector.ts`, env files, docs
- Task A3: bKash GET callback support — Files: `app/api/payments/webhooks/[provider]/route.ts`
- Task B1: Extract shared prompt/parse helpers — Files: `summary-prompt.ts` (new), `gemini-summary-provider.ts`
- Task B2: OpenRouter provider + config + selector — Files: `openrouter-summary-provider.ts`, `summarization-config.ts`, `summary-provider.ts`, `tests/unit/openrouter-summary-provider.test.ts`
- Task B3: Surface OpenRouter in env + admin — Files: env files, `app/admin/ai/page.tsx`, docs, tests
- Task C1: Required-secrets manifest — File: `infrastructure/required-secrets.txt`
- Task C2: Doppler check workflow — File: `.github/workflows/doppler-check.yml`

## Workstream A — bKash checkout

### A.1 Design decision (open)

Two ways to take bKash money:

1. **SSLCommerz aggregation (zero code).** bKash and Nagad already appear on the SSLCommerz gateway
   for BDT. Nothing to build — the current `sslcommerz` provider covers it today.
2. **Dedicated bKash PGW provider (this plan).** A first-class `bkash` provider using bKash's own
   Tokenized Checkout API. Needed only for native bKash UX, bKash-only reporting/settlement, or a
   fee/approval advantage over the aggregator.

**Recommendation:** keep option 1 as the live default; build option 2 only if you have a bKash
merchant account and want the direct rail. The rest of Workstream A assumes option 2.

### A.2 Provider adapter

File: `src/modules/membership/infrastructure/providers/bkash-provider.ts`

Conforms to the existing port (`src/modules/membership/domain/payment-provider.ts`):
`createCheckout(request): Promise<CheckoutResult>` and `parseWebhook(input): Promise<NormalizedEvent>`.

Config + env:
- `BKASH_BASE_URL` (sandbox `https://tokenized.sandbox.bka.sh/v1.2.0-beta`, prod `https://tokenized.pay.bka.sh/v1.2.0-beta`)
- `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`

`createCheckout`:
1. `POST {base}/tokenized/checkout/token/grant` — headers `username`, `password`; body
   `{ app_key, app_secret }` → `{ id_token }`.
2. `POST {base}/tokenized/checkout/create` — headers `Authorization: {id_token}`, `X-APP-Key`;
   body `{ mode: "0011", payerReference, callbackURL: request.ipnUrl, amount: (amountMinor/100).toFixed(2), currency: "BDT", intent: "sale", merchantInvoiceNumber: request.providerReference }`
   → `{ paymentID, bkashURL }`.
3. Return `{ url: bkashURL, providerReference: request.providerReference }` — the interface's
   `providerReference` stays the `merchantInvoiceNumber` so the pending payment row matches the callback.

`parseWebhook`:
1. Read `paymentID` and `merchantInvoiceNumber` from the callback input.
2. `POST {base}/tokenized/checkout/execute` — headers `Authorization`, `X-APP-Key`; body `{ paymentID }`.
3. Map `transactionStatus === "Completed"` → `confirmed`, else `failed`; take `amount`/`currency`
   from the execute response. Mirror the SSLCommerz adapter's error mapping
   (`MEMBERSHIP_PROVIDER_INVALID` 502 on transport/JSON failure, `MEMBERSHIP_VALIDATION_FAILED` 400
   on a malformed callback).

Accept an injectable `fetchImpl: FetchLike = fetch` second parameter, exactly like
`createSslCommerzProvider`, so the unit test stubs the network.

### A.3 Register, env, docs

- `payment-provider-selector.ts`: add a `bkash` branch that reads the four env vars and throws
  `MembershipError("bKash is selected but BKASH_APP_KEY/BKASH_APP_SECRET/BKASH_USERNAME/BKASH_PASSWORD is missing.", "MEMBERSHIP_PROVIDER_INVALID", 500)` when incomplete — same shape as the Stripe/SSLCommerz branches.
- `.env.example`, `infrastructure/.env.production.example`, `infrastructure/docker-compose.prod.yml`:
  document `BKASH_BASE_URL`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`.
  `MEMBERSHIP_PAYMENT_PROVIDER` default stays `sslcommerz`.
- `docs/configuration.md` + `docs/architecture/payments-slice.md`: add bKash to the provider list and
  the env table.

### A.4 Callback transport (important)

The webhook route (`app/api/payments/webhooks/[provider]/route.ts`) is **POST-only** and reads
`request.text()`. SSLCommerz posts form data and Stripe posts JSON — both fit. **bKash's
`callbackURL` is a browser GET redirect** carrying `paymentID` and `status` as query params, so a
GET must be handled.

Recommended: extend the route to accept `GET` and, for a GET callback, synthesize the raw input from
the query string (`new URL(request.url).searchParams.toString()`), then run the same
`parseWebhook` → `activateFromProviderEvent` path and finally redirect the browser to
`/settings/billing?status=…`. The adapter treats "no POST body" as the GET-callback shape.

### A.5 Verify

```bash
npx vitest run tests/unit/bkash-provider.test.ts
npm run typecheck
```

`tests/unit/bkash-provider.test.ts` stubs `fetch` to return the grant → create → execute envelopes
and asserts: the checkout URL is the `bkashURL`; a `Completed` execute maps to `confirmed`; a
non-Completed status maps to `failed`; a transport error throws a 502 `MembershipError`.

## Workstream B — OpenRouter summaries

### B.1 Config

File: `src/modules/summarization/domain/summarization-config.ts`
- `AiSummaryDriver` → `"auto" | "fake" | "gemini" | "openrouter"`; accept `"openrouter"` in
  `resolveAiSummaryDriver`.
- `SummaryProviderName` → `"fake" | "gemini" | "openrouter" | "unavailable"`.
- `resolveSummaryProviderName`: forced drivers return themselves; `auto` resolves
  `test → fake`, else `GEMINI_API_KEY → gemini`, else `OPENROUTER_API_KEY → openrouter`, else
  `unavailable`. (Precedence: explicit Gemini key wins; document it.)
- Add `resolveOpenRouterModel()` (env `OPENROUTER_MODEL`, default `openai/gpt-4o-mini`); reuse
  `resolveSummaryTimeoutMs()`.

### B.2 Shared prompt/parse helpers

The prompt text, the JSON extraction, and `parseSummaryText` currently live inside
`gemini-summary-provider.ts`. Both providers need identical behaviour, so extract to
`src/modules/summarization/infrastructure/summary-prompt.ts`:
- `buildSummaryPrompt(input: SummarizeInput): string` (the current `buildPrompt`)
- `parseSummaryResult(text: string): SummaryResult` (the current `parseSummaryText`)
and have the Gemini provider import them. No behaviour change — the existing
`tests/unit/summarization.test.ts` must stay green.

### B.3 OpenRouter provider

File: `src/modules/summarization/infrastructure/openrouter-summary-provider.ts`

`POST https://openrouter.ai/api/v1/chat/completions`
- headers: `Authorization: Bearer ${OPENROUTER_API_KEY}`, `Content-Type: application/json`,
  optional attribution `HTTP-Referer` (site URL) and `X-Title`.
- body: `{ model: resolveOpenRouterModel(), messages: [{ role: "user", content: buildSummaryPrompt(input) }], response_format: { type: "json_object" } }`.
- read `choices[0].message.content`; run `parseSummaryResult`; map every failure to
  `SummarizationError(..., "AI_SUMMARY_FAILED", 502)` with the same `AbortController` +
  `resolveSummaryTimeoutMs()` pattern as Gemini.
- export a memoized `getOpenRouterSummaryProvider()` + `resetOpenRouterSummaryProviderForTesting()`,
  mirroring the Gemini provider.

### B.4 Selector + env + admin + docs

- `summary-provider.ts`: add the `openrouter` branch; extend the `AI_UNAVAILABLE` message to mention
  `OPENROUTER_API_KEY`.
- `.env.example`, `infrastructure/.env.production.example`, `infrastructure/docker-compose.prod.yml`:
  add `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`.
- `app/admin/ai/page.tsx`: show OpenRouter key/model status alongside the Gemini rows.
- `docs/configuration.md` + `docs/architecture/ai-summarization-slice.md`: extend the driver table
  (`auto | fake | gemini | openrouter`) and the resolution tree.
- `tests/unit/openrouter-summary-provider.test.ts` (stub `fetch`; assert success, timeout/abort, and
  malformed JSON → 502) + extend `tests/unit/summarization.test.ts` and
  `tests/integration/admin-ai-page.test.tsx` for the new driver/key.

### B.5 Verify

```bash
npx vitest run tests/unit/openrouter-summary-provider.test.ts tests/unit/summarization.test.ts
npm run typecheck
```

## Workstream C — Doppler release workflow

### C.1 Required-secrets manifest

File: `infrastructure/required-secrets.txt` — one KEY per line (comments with `#`), the single
source of truth for what the Doppler `okkhor`/`prd` config must contain. Seed it from
`infrastructure/.env.production.example` (the four `R2_*`, `DATABASE_URL`, `REDIS_URL`,
`AUTH_JWT_SECRET`, `NEXT_PUBLIC_SITE_URL`, the notification + membership variables, `AI_SUMMARY_DRIVER`
and whichever AI key is chosen, `SENTRY_DSN`, `GRAFANA_OTLP_*`). The two tunnel tokens stay GitHub
Actions secrets, not Doppler entries.

### C.2 Check workflow

File: `.github/workflows/doppler-check.yml`
- Triggers: `pull_request` to `main`/`development`, `push` to `main`/`development`, and a weekly
  `schedule`.
- Steps: checkout → install the Doppler CLI (`curl -sSLf https://cli.doppler.com/install.sh | sh`)
  → `doppler secrets download --no-file --format json --project okkhor --config prd` with
  `DOPPLER_TOKEN: ${{ secrets.DOPPLER_TOKEN }}` → compare the returned key set against
  `infrastructure/required-secrets.txt` → **fail listing only the missing key names** if any are absent.
- Never print values — names only. Guard the job so a fork PR (no `DOPPLER_TOKEN`) skips rather than fails.

This is the "check" half. The *deploy* pipeline (`build` → `migrate` → `roll-node-sg`/`roll-node-in`
using `doppler secrets download`) already exists as design in
`docs/plans/2026-12-02-selfhost-production-go-live.md`; do not duplicate it here.

### C.3 Verify

Push a branch missing one manifest key (in a scratch repo/PR) → the job fails and names exactly that
key; with the full set → green.

## Open questions / decisions

1. **bKash** — direct PGW provider (this plan) vs staying on SSLCommerz aggregation? Requires a bKash
   merchant account before A.2 can be tested end-to-end.
2. **OpenRouter precedence** — in `auto`, Gemini (if `GEMINI_API_KEY` set) wins over OpenRouter. Confirm
   that is the intended priority.
3. **Doppler scope** — confirm the project/config names (`okkhor` / `prd`) and that a repo-level
   `DOPPLER_TOKEN` (read-only) exists; fork PRs must skip the check.

## Out of scope

- bKash refunds/settlement reconciliation, and a dedicated mobile-money payout rail for scholar
  disbursement (the wallet screen's "next payments slice" notice).
- Streaming/transcode, CDN, and the uncommitted R2 delivery changeset on `fix/cdn-r2-delivery`.
