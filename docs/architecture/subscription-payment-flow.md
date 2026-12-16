# Subscription & payment flow

The end-to-end journey a visitor takes from sign-up to a confirmed paid membership, and the
confirmation surfaces that close it. Part 1 records the reference journey as observed on
netflix.com; Part 2 records Okkhor's implementation at the time of the audit; Part 3 is the gap
list derived from the comparison; Part 4 is the work that closed the gaps; Part 5 is the
member-facing membership surface (plan details, payment info, a paged history with per-row receipts,
and self-service cancellation).

Status: `Implemented` for the confirmation + return-leg work described in Part 4, and for the
membership surface in Part 5, including Cancel Membership and payment-history depth. The remaining
honest omissions are listed in §6.

## 1. The reference journey (netflix.com)

Observed live on the sign-up funnel (`/signup`, `/signup/registration`, `/signup/regform`,
`/signup/planform`, the payment picker) with both a fresh and an already-signed-in session.

### 1.1 Screen inventory

| # | Screen | Route | Content | Primary action |
|---|--------|-------|---------|----------------|
| S0 | Marketing landing | `/` | Hero + "Join now" | → `/signup/registration` |
| S1 | Email capture — *Step 1 of 3* | `/signup/registration` | "Finish setting up your account", single email field, inline validation, "Sign in" back-link | **Next** → S2 |
| S2 | Create password — *Step 1 of 3* | `/signup/regform` | "Create a password to start your membership"; email (carried), password, "Please do not email me Netflix special offers." checkbox; reCAPTCHA notice | **Next** → S3 |
| S3 | Plan selection — *Step 2 of 3* | `/signup/planform` | Named tier columns with feature lists, one price each, the recommended column emphasised | **Next** → S4 |
| S4 | Payment method — *Step 3 of 3* | payment picker | `‹ Change payment method`; card-brand icons; Card number / Expiration / CVV / Name on card; a summary block (`USD 9.99/month · Premium · Change`); legal consent paragraph; "I agree." checkbox; reCAPTCHA notice | **Start Membership** → S5 |
| S5 | Alternate method picker | payment picker, alternate | List of other methods (wallet / PayPal etc.), reached from S4's back affordance | choose → S4 |
| S6 | Processing | interstitial | Full-screen progress while the gateway authorises | → S7 or S8 |
| S7 | Confirmation (**Thank You**) | order confirmation → `/browse` | Membership activated; `Your Account` then shows Membership & Billing, plan change, billing history | → app home |
| S8 | Payment failure | **S4 retained** | Assertive `role="alert"` band above `‹ Change payment method`: *"There appears to be a problem with the payment method you are trying to use."*; the consent checkbox resets; the entered card stays | retry → S4 |

### 1.2 Transitions and interaction patterns

- **Progress rail.** Every funnel step carries a persistent `Step N of 3` marker and a header
  action that swaps between `Sign In` and `Finish Sign-Up`. The rail is the only chrome; the form
  is the page.
- **One decision per step.** Email, then password, then plan, then method — each is its own
  full-page navigation with a single dominant CTA of full card width.
- **Back affordance.** A `‹` back-link on each funnel step; the payment step's is
  `‹ Change payment method`, which returns to the method picker without losing the card.
- **Carried state.** The chosen plan travels with the session into the payment step and is
  re-stated there as a summary block with a `Change` link — the buyer never re-picks the plan.
- **Consent gate.** Payment cannot be submitted until the legal `I agree.` checkbox is ticked.
- **Failure is inline, never a dead end.** A declined payment keeps the form mounted and surfaces
  one assertive alert; there is no redirect to an error page and no data loss.
- **Confirmation is a real screen.** Success is a distinct post-payment surface (order
  confirmation / profile gate) rather than a silent landing back on the funnel.

### 1.3 Post-payment surfaces (Mobbin-observed)

A second review through the Mobbin Netflix-web flow capture ("Subscribing to Netflix", 8 screens)
refined three points and added the post-payment surface the funnel hands off to.

- **No Thank-You page.** The funnel does not end on a dedicated confirmation screen; the buyer is
  dropped into Home with the new membership already reflected. §1.1's S7 "order confirmation" is
  therefore thinner than its name suggests — it is a transient acknowledgement, not a durable
  surface the buyer can return to. (Okkhor's `/account/welcome` is a deliberate *extension* of
  this, keeping the acknowledgement reachable.)
- **Failure is an inline band, not a bounce.** A declined payment keeps the payment step mounted
  and renders an amber `role="alert"` band with a `‹ Change payment method` link directly above it —
  the entered card is retained. §1.1's S8 is confirmed here: there is no redirect to an error page.
- **Billing lives in the Membership screen.** The durable post-payment surface is *Account →
  Membership*: **Plan details** (current plan + *Change plan·Next payment*) · **Manage payment
  method** · **Redeem gift or promo code** · **View payment history** · **Cancel Membership**. Plan
  changes and cancellations are therefore *post-payment* operations, not part of the acquisition
  funnel.

**Netflix (Membership screen) vs. Okkhor (`/account/membership`)**

| Concern | Netflix | Okkhor |
|---------|---------|--------|
| Plan details + current plan name | Yes | Yes |
| Next-payment date and amount | Yes | Yes |
| Entitlements (quality, screens, devices, downloads) | Implied by plan name | Explicit rows |
| Payment method + manage link | Yes | Yes (link to `/account/plan`) |
| Payment history | Yes | Yes (member-scoped, most-recent-first, keyset-paged, per-row receipt) |
| Change plan | Yes (post-payment) | Yes (link to `/account/plan`) |
| Redeem gift / promo code | Yes | **No** — deliberate omission (§6) |
| Cancel Membership | Yes | Yes (cancel at period end, resume anytime) |

## 2. Okkhor's implementation at the time of the audit

| Concern | Where it lives | State |
|---------|----------------|-------|
| Sign-up funnel (3 steps) | `/auth` — `credential-auth-panel` (+ `buildSignupPlans`) | Done |
| Plan grid + term toggle | `/auth` funnel and `/account/plan` (`account-plan-screen`) | Done |
| Method step (hub) | `/account/plan`, a modal over the grid (`plan → method`) | Done |
| Method step (funnel) | `/account/plan?step=payment` — a focused `Step 3 of 3` checkout: plan summary, inline method, consent gate, one CTA | Done |
| Checkout start | `POST /api/payments/checkout` → `startCheckout` → provider `createCheckout` | Done |
| Gateways | bKash tokenized (`bkash`), Stripe hosted Checkout (`stripe`), SSLCommerz | Done |
| Confirmation of payment | `POST /api/payments/webhooks/[provider]` (Stripe) and `GET` redirect (bKash) → `activateFromProviderEvent` | Done |
| **Return leg** | `successUrl` = `/settings/billing?status=success`; `failUrl`/`cancelUrl` = `/settings/billing?status=failed\|cancelled` | **Broken surface** |
| **Thank You / receipt** | — | **Missing** |
| Failure feedback | — | **Missing** |

The return leg resolves to `next.config.ts`'s permanent redirect `/settings/billing → /account/plan`,
which forwards the query string onto the plan grid — and **no code read `status`**. A buyer who had
just paid landed on the marketing grid with no acknowledgement; a buyer whose payment failed landed
in the same place with no error.

## 3. Gap list

| # | Gap | Netflix has | Consequence |
|---|-----|-------------|-------------|
| G1 | No post-payment confirmation screen | S7 | A paid buyer gets no acknowledgement |
| G2 | `status` on the return leg is never read | — | Success and failure are indistinguishable in the UI |
| G3 | No transaction confirmation (plan, amount, method, transaction id, date) | S7 (`Your Account`) | The buyer has no receipt |
| G4 | No failure/cancel surface | S8 | A declined payment looks like a no-op |
| G5 | No progress feedback between "Continue to payment" and the gateway | S6 | A slow gateway looks like a hang |
| G6 | No recovery path from failure | S8 | The buyer must find the plan grid again |

## 4. What was built

**Confirmation surface.** A dedicated `/account/welcome` page renders the Thank-You screen
(activated plan + renewal date) followed by a transaction-confirmation block — plan, amount,
method, transaction id and date — read from the member's own most recent confirmed payment.

**Return leg.** The checkout success leg now targets `/account/welcome?status=success`; the
failure and cancel legs target `/account/plan?status=failed|cancelled`, where the grid renders an
assertive alert and clears the query for a clean URL. The bKash browser redirect follows the same
two targets. Both legs are built from `resolveRequestOrigin(request)` — the public origin the
proxies forwarded (`X-Forwarded-Host` / `X-Forwarded-Proto`), never the connection's own `Host`,
which behind Caddy is the internal container address (`https://0.0.0.0:3000`). Building the
redirect from the connection host sends the buyer to a host the browser cannot resolve, so the
post-payment screen is unreachable even on a successful payment; the checkout route and the
`auth/refresh` route already resolve the origin this way, and the browser callback now matches.

**Receipt read.** `MembershipRepository.getLatestPaymentForUser(userId, status?)` (memory and
postgres) scoped by `user_id`; `getLatestConfirmedPayment(userId)` in the membership service. No
migration: `membership_payments.user_id` and its index already exist.

**Transitions.** The plan CTA shows a `Starting…` state until the gateway redirect; the
confirmation screen fades/slides in on mount; the return alert is dismissible without a reload.

**Funnel hand-off.** The sign-up funnel's `handleRegister` forwards a plan-carrying signup to
`/account/plan?plan=<code>&next=<path>&step=payment`. The `step=payment` marker makes
`account-plan-screen` return its focused checkout step instead of the hub, so a member who has just
verified their email meets the plan they chose, the term toggle, the inline method picker and a
consent gate rather than the management surface with a dialog over it. The funnel's own `Continue
for free` peer escape was removed from the `account` stage; the freemium path survives as the demoted
secondary on the step (`account.plan.continueFree` is unchanged). The failure and cancel return legs
still land on the hub — they are not part of the funnel, so they keep the hub's alert and grid.

## 5. Member-facing membership surface

Netflix keeps its durable billing surface behind *Account → Membership* (§1.3). Okkhor mirrors it
with an interactive `/account/membership` page, reached from the Account Hub tab bar
(`ACCOUNT_SECTIONS` in `account-sections.ts`, which drives both `AccountNav` and `AccountMenu`, so
the surface is reachable from the tab bar and the account menu without touching either component).

**What it shows.** Plan details (current plan name + a *Change plan* / *Choose a plan* CTA, and the
tier entitlement rows), Payment info (next-payment amount + date, payment method, *Manage payment
method* link, and the cancel / resume control), and a Payment history list (plan · date · method /
amount + status) where each row expands to a receipt. The page reads only through the membership
**application service** — `getMembershipState`, `getLatestConfirmedPayment`, and
`listMemberPayments(userId, { limit, before })` — never the repository directly, so the `experience`
module keeps its boundary. The interactivity lives in the `"use client"` island
`account-membership-screen.tsx`; the server render supplies the first history page and every label
as plain strings.

**Cancel Membership — cancel at period end.** Netflix's cancel lives on this screen. Okkhor ships
the same control with *cancel-at-period-end* semantics: pressing *Cancel Membership* records the
member's intent and shows a *Your membership ends on {date}* note; access still runs to the window
they paid for and the membership simply does not renew. *Resume membership* clears the flag. The
intent is a single new column, `memberships.cancel_at_period_end` (migration
`20261214000000_membership_cancel_at_period_end.sql`) — a column add on an existing table, so the
existing RLS policy and per-role grants already apply. Because a fresh payment writes a new window
*without* the flag, paying again clears a pending cancellation; money-back cancellation stays a
separate admin-only path (`refundMembershipPayment` → `setMembershipRevoked`).

- `POST /api/membership/cancel` → `setMembershipCancellation(actor, true)` → `{ state }`.
  Member-scoped: the actor *is* the signed-in member, so no id comes from the body. 404
  `MEMBERSHIP_NOT_FOUND` when there is no window, 409 `MEMBERSHIP_NOT_ACTIVE` when it is revoked or
  already expired.
- `DELETE /api/membership/cancel` → `setMembershipCancellation(actor, false)`, idempotent.

**Payment history depth.** The page ships the first page of history (25 rows); a full page means
"there may be more" and becomes the island's cursor, and *Load more* fetches the next page.
`GET /api/membership/payments?locale&limit&beforeCreatedAt&beforeId` returns `{ rows, nextCursor }`.
Pagination is a **keyset cursor on `(createdAt, id)`** — newest-first, `id` breaking ties, a `before`
cursor strictly older — rather than an ever-growing `limit`: `created_at` is a stored column and `id`
is the PK, so the predicate is total and stable and never skips or repeats a row. The same ordering
is mirrored in the memory store so both repository impls agree. `listPaymentsForUser` widened to
`listPaymentsForUser(userId, { limit?, status?, before? })`; `before` makes the repository's
previous `LIMIT`-only read a true keyset page. Each row carries a resolved receipt (gateway
transaction id / reference, paid-on date, term, and refund lines when present); the page and the
*Load more* route share `buildAccountMembershipHistoryRows` so both render identical rows with no
drift. **No migration:** `membership_payments.user_id` and its index already exist and the
`created_at` ordering covers the keyset.

**Labels.** Resolved server-side (`buildAccountMembershipLabels` / `buildAccountMembershipView` in
`localize.ts`) and passed to the `AccountMembershipScreen` island as plain strings, per ADR-002. New
`account.membership.*` keys are present in both `en` and `bn` (parity enforced by
`tests/unit/i18n.test.ts`); `tests/unit/account-membership.test.ts` pins the entitlement-row order,
the next-charge string, the status labels, the per-row receipts, the expiry / cancel flags, the
cursor paging, the empty state, and the Bangla copy. `tests/integration/membership-cancel-route.test.ts`
and `tests/integration/membership-payments-route.test.ts` pin the two routes.

## 6. Honest omissions

Cancel Membership and payment-history depth (§5) are now implemented, so they are no longer
omissions. What remains out of scope:

- **No processing interstitial (S6).** bKash and Stripe both host the payment page, so the
  "processing" state is owned by the gateway. We only show a button-level `Starting…` before the
  redirect.
- **No profile gate / "Who's watching?" (S7).** Not in the product's design.
- **No 3-D Secure step-up surface.** Owned by the gateway.
- **No gift / promo-code redemption.** Netflix's *Redeem gift or promo code* step is not implemented;
  it would require a code-redemption domain the product does not yet have.
- **No downloadable / PDF receipt.** History rows expand to an on-screen receipt (transaction id,
  paid-on date, term, refund lines), but there is no receipt PDF export and no standalone receipt
  route.
