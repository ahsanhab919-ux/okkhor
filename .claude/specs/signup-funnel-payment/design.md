# Sign-up funnel payment step — design

Status: draft for review
Date: 2026-12-16

## 1. Goal

Make the sign-up funnel's **third step a real payment step**, the way Netflix's `S4` is: after the
member chooses a plan and creates an account, the next thing they meet is a focused checkout screen —
the plan they chose, a payment method, a consent gate and one full-width CTA — not the account
management hub.

User directive, verbatim: *"Move payment into the signup funnel"* — *"make the funnel's Step 3 a real
payment step at `/account/plan` instead of the `Continue for free` link."*

The reference journey, the gap list and everything okkhor already ships are recorded in
[subscription-payment-flow.md](../../../docs/architecture/subscription-payment-flow.md); this design
only covers the in-funnel step.

## 2. What was actually observed

Everything below is read from the tree, not recalled.

**The plumbing is already wired — the surface is not.**

1. `credential-auth-panel.tsx`'s sign-up funnel is a three-stage machine inside one route:
   `reassure` → `planGrid` → `account`. It already carries the chosen plan out of the funnel:
   `handleRegister` builds
   `` `${planPath}?${new URLSearchParams({ plan: selectedPlan.code, next: nextPath })}` ``
   ([credential-auth-panel.tsx L605-607](../../../src/modules/identity/ui/credential-auth-panel.tsx)),
   so a plan-carrying signup already lands on `/account/plan` after email verification.
2. `/account/plan` already **auto-opens its payment-method dialog** when `?plan=` is present — the
   island seeds `methodPlan` from `initialPlan`
   ([account-plan-screen.tsx L78-83](../../../src/modules/experience/ui/consumer/account/account-plan-screen.tsx)).
3. `POST /api/payments/checkout` already builds the return legs; success goes to
   `/account/welcome?status=success` and the failure/cancel legs go to `/account/plan?status=…`.
   The 502 that previously broke that call is fixed (forwarded-origin fix, `55d0558`) and
   live-verified on QA.

So the hand-off works. Three things are still wrong:

| # | Observed | Why it is wrong |
| --- | --- | --- |
| **P1** | The funnel's destination is the **account hub**: a current-tier card, two usage meters, a reassurance grid **and** the full three-column comparison grid, with the payment dialog as a **modal** over it. | Netflix's `S4` is a *page*: `‹ Change payment method`, the plan summary, the method, a consent gate, one CTA. A brand-new member who just verified their email meets an account-management surface, not a checkout step. |
| **P2** | `signupStepLabel(3)` is **never rendered**. The funnel shows `Step 1 of 3` (reassure and plan grid) and `Step 2 of 3` (account form); the third step carries no marker anywhere. | The catalog already claims the third step exists — `identity.credential.signup.step`'s own comment says *"payment is `Step 3` and runs on the plan page"* ([en/identity.ts L60-64](../../../src/modules/experience/i18n/messages/en/identity.ts)). The marker was never added. |
| **P3** | The `account` stage offers **`Continue for free`** as a peer escape directly under the plan summary ([credential-auth-panel.tsx L1227-1233](../../../src/modules/identity/ui/credential-auth-panel.tsx)). | Netflix's funnel has no free escape. The directive asks for this link to be replaced by the payment step. |

### 2.1 The freemium constraint

`docs/analyses/netflix-account-ux-audit.md` records the freemium path as a **deliberate divergence to
keep**: *"Okkhor lets a new member continue for free; Netflix gates everything behind a plan.
`account.plan.continueFree` is deliberate — do not remove."*

This design honours that literally and precisely:

- The audit's rule is about **`account.plan.continueFree`** — the *plan surface's* key. It stays, and
  the checkout step renders it as a demoted secondary link.
- What is removed is the funnel's **second** use of that key as a peer escape inside the `account`
  stage. A member who does not want to pay still reaches the freemium path — at the checkout step and
  on the hub — as Netflix-shaped funnels do (register first, decide at the payment step).
- A member who reaches the `account` stage **without** a plan is unaffected: the free escape lives
  inside the `selectedPlan ? … : …` branch, so it was never rendered for them. With no plan,
  `handleRegister` still sends them straight to `next` and they never see a payment step.

## 3. Design

### 3.1 The funnel hands off to a checkout step, not the hub

`handleRegister`'s destination gains one parameter:

```
`${planPath}?${new URLSearchParams({ plan: selectedPlan.code, next: nextPath, step: "payment" })}`
```

`step=payment` is the only new signal. It is deliberately a **query marker on the existing route**
rather than a new route: `/account/plan`'s server component already resolves everything the step
needs (`getMembershipState`, `listOfferedPaymentProviders`, `buildTierCards`,
`buildAccountPlanLabels`), so a new route would duplicate that data plumbing for no gain.

The `account` stage's `Continue for free` button is deleted — the stage's primary action
(`registerContinue`) already leads to the checkout step, so the escape was a peer competing with it.

`labels.signup.continueFree` becomes unused in the panel and is removed from
`CredentialAuthPanelLabels` and `app/(staff)/auth/page.tsx` rather than left as dead copy
(the same discipline the Disney+ plan applied to `TIER_GRADIENT`).

### 3.2 `/account/plan` gains a focused checkout mode

`AccountPlanScreen` gains a `checkoutStep?: boolean` prop. When true, the island renders the funnel's
third step and **skips the hub entirely** — no current-tier card, no usage meters, no reassurance
section, no comparison grid, no method dialog. Every element below already exists as a label; the step
is a new arrangement, not a new component family.

The step, in the order the references use:

| Element | Source | Netflix / Disney+ analogue |
| --- | --- | --- |
| `Step 3 of 3` marker | new `account.plan.checkoutStep` key, formatted in the island | Netflix's persistent `Step N of 3` rail (`S4`) |
| Title + lead | new `account.plan.checkoutTitle` / `checkoutLead` | Disney+ *"Start streaming today"* |
| `‹ Change plan` back affordance → `/account/plan` | **reuses** `account.plan.method.cancel` (en *"Change plan"*) | Netflix's `‹ Change payment method` |
| Selected-plan summary box: name · term, price, the three reassurance bullets, *"Cancel anytime…"* | **reuses** `method.selected`, `termNames`, `priceTemplate`, `reassure.cancel/devices/switch` | Disney+'s selected-plan summary box |
| Term toggle (`monthly` / `quarterly` / `annual`) | **reuses** `termAria`, `termNames` — the hub's two-box treatment | Disney+'s two-box term toggle |
| Payment-method radios, **inline** (not a modal) | **reuses** `method.aria`, `methodNames`, `methodHints` | Netflix's method picker (`S5`) |
| **Consent gate** checkbox | new `account.plan.consent`, plus `consentRequired` as the inline reason | Netflix `S4`'s *"I agree."* gate — the one element okkhor has never had |
| One full-width primary `Start membership`, disabled until consent is ticked | new `account.plan.checkoutCta`; `starting` for the pending state | `S4`'s `Start Membership` |
| Inline failure alert (`role="alert"`) | **reuses** `checkoutFailed` / `unreachable` | `S4`'s retained-form error band |
| Demoted `Continue for free` secondary | **reuses** `continueFree` | the preserved freemium divergence (§2.1) |

New copy is therefore only four keys: `account.plan.checkoutStep`, `checkoutTitle`, `checkoutLead`,
`consent` (+ `consentRequired`), each needed in **both** `en` and `bn`.

The step reuses `ImmersiveSurface palette="product"` and the two-column `md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]`
step layout the funnel already uses, so the third step reads as the same funnel as steps one and two
rather than as a page of its own.

### 3.3 What does not change

- **`POST /api/payments/checkout`** — no contract change. The step sends the same body the hub's dialog
  sends (`{ planCode, provider, locale, next? }`), through the same `fetchWithSession` caller.
- **The hub path.** `/account/plan` without `step=payment` is unchanged: grid, dialog, return alert.
  An existing member browsing plans sees exactly what they see today.
- **The return legs.** Success still goes to `/account/welcome?status=success`.
- **No migration.** Nothing in this change reads or writes a new column.

### 3.4 The redirect keeps the step

`/account/plan` redirects an unauthenticated visitor to `/auth?next=…`, preserving `plan` and `next`
today. It must preserve `step` too, or a signed-out funnel arrival would be sent back to the hub
rather than the checkout step after signing in.

### 3.5 Recorded limitation

A **failed or cancelled** payment returns to `/account/plan?status=…` — the **hub**, with the
assertive alert already shipped — not back to the focused checkout step, because the checkout route
builds those legs without the funnel's `step` marker. Fixing that would mean either extending the
checkout API body contract (a new field the route threads into the failure legs) or making the
failure legs inherit the caller's marker; both are a wider change than this directive asks for, and
the member can re-enter checkout from the hub. It is recorded here rather than silently accepted, in
the same spirit as `subscription-payment-flow.md` §6.

## 4. Scope

In scope:

- `src/modules/identity/ui/credential-auth-panel.tsx` — the hand-off's `step=payment`, and the removal
  of the `account` stage's free escape.
- `app/(staff)/auth/page.tsx` — drop the now-unused `continueFree` mapping.
- `app/(site)/[locale]/account/plan/page.tsx` — read `step`, forward `checkoutStep`, preserve `step`
  through the sign-in redirect.
- `src/modules/experience/ui/consumer/account/account-plan-screen.tsx` — the checkout step.
- `src/modules/experience/ui/consumer/account/account-labels.ts` — the new label fields.
- `src/modules/experience/localize.ts` — `buildAccountPlanLabels` resolves the new keys.
- `src/modules/experience/i18n/messages/en/account.ts` + `bn/account.ts` — the new copy.

Out of scope: any change to `POST /api/payments/checkout` or its contract; the hub's grid and dialog;
the failure-return legs (§3.5); a processing interstitial (`S6` — the gateway owns it, already an
honest omission); the green "Save about…" term chip; any migration.

## 5. Constraints to respect

- **i18n parity.** Every new key needs `en` **and** `bn`; a missing Bangla key fails the build by
  design (`tests/unit/i18n.test.ts`).
- **ADR-002.** The island receives strings as plain props; the catalog never crosses the client
  boundary. The new keys are resolved in `buildAccountPlanLabels`.
- **One `PrimaryAction` per screen.** The checkout step has exactly one primary (the CTA); every other
  control is a secondary, a radio or a link.
- **The freemium divergence stays** (§2.1): `account.plan.continueFree` is not removed, and the
  checkout step renders it.
- **No migration** is authorised for this change, and none is needed.
- **The tree must stay green**: `lint`, `typecheck`, `test`, `docs:check`.

## 6. Verification

1. Green gate locally: `npm run lint`, `npm run typecheck`, `npm test`, `npm run docs:check`.
2. Live walk on `qa.okkhor.io` at phone and desktop widths: `/auth?mode=signup` → plan grid → account
   step → (register + verify) → `/account/plan?plan=…&next=…&step=payment`. Confirm the marker reads
   `Step 3 of 3`, the hub sections and the modal are absent, the CTA is inert until the consent box is
   ticked, and `Continue for free` is present but secondary.
3. Start a real bKash sandbox checkout from the step and confirm the `Starting…` state, the gateway
   redirect, and — on success — the `/account/welcome?status=success` Thank-You.
4. Confirm the hub path is unchanged: `/account/plan` with no `step` still shows the grid and opens
   the method dialog.

## 7. Decisions resolved

1. **A query marker on the existing route, not a new route → marker.** The page already resolves all
   the step's data, and the funnel already navigates to it; a nested route would duplicate that
   plumbing.
2. **Where freemium survives → at the checkout step and on the hub, not inside the funnel's account
   stage.** This satisfies the directive ("instead of the `Continue for free` link") and the audit's
   "do not remove" in the same change, because the audit's rule guards the *plan surface's* key, which
   is untouched.
3. **The consent gate is added.** It is the one `S4` element okkhor has never had, it is cheap (one
   checkbox plus two keys), and it is what makes the CTA a real commitment rather than a button.
4. **Failure returns stay on the hub** (§3.5) rather than extending the checkout API contract.

## 8. Provenance

- Netflix `S0`–`S8` journey, transitions and interaction patterns:
  `docs/architecture/subscription-payment-flow.md` §1.1–§1.2 (live Chrome walk plus Mobbin).
- Disney+ checkout shape (selected-plan summary box, two-box term toggle, one full-width CTA):
  `.claude/specs/disney-surfaces-netflix-flow/design.md` §2.2.
- okkhor's current funnel and plan surfaces: `credential-auth-panel.tsx`, `account-plan-screen.tsx`,
  `app/(site)/[locale]/account/plan/page.tsx`, `app/(staff)/auth/page.tsx`.
- The freemium divergence: `docs/analyses/netflix-account-ux-audit.md` (N4, "Deliberate divergences
  to keep").
