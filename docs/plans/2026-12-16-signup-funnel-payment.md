# Plan: Sign-up funnel payment step

**Source:** `.claude/specs/signup-funnel-payment/design.md` (2026-12-16).
**Created:** 2026-12-16
**Status:** draft

## Summary

Give the sign-up funnel a real **Step 3**: after a member chooses a plan and creates their account,
the next thing they meet is a focused checkout screen — the plan they chose, a payment method, a
consent gate and one full-width CTA — instead of the account management hub with a modal on top.

The design proved that most of the plumbing **already exists**: the funnel already carries the chosen
plan out (`/account/plan?plan=<code>&next=<path>`), and `/account/plan` already auto-opens its
payment-method dialog when a plan arrives. Three things are missing, and this plan adds exactly them:

- **The funnel hands off to the hub, not a step.** A new `step=payment` marker on the existing route
  selects a focused checkout mode; the hub's cards, meters, comparison grid and dialog are skipped.
- **`Step 3 of 3` is never rendered.** The catalog's own comment says *"payment is `Step 3` and runs
  on the plan page"* — the marker was never added. The checkout mode renders it.
- **No consent gate.** Netflix's `S4` will not submit until *"I agree."* is ticked. The step adds it.

The funnel's `account` stage loses its `Continue for free` peer escape; the freemium path itself is
**not** removed — `account.plan.continueFree` survives and the checkout step renders it as a demoted
secondary (see the spec's §2.1, which reconciles this with
`docs/analyses/netflix-account-ux-audit.md`'s "deliberate divergence to keep").

Nothing here changes `POST /api/payments/checkout`, needs a new route, or needs a migration.

## Files (whole-plan)

**Modify (source):**

- `src/modules/identity/ui/credential-auth-panel.tsx`
- `app/(staff)/auth/page.tsx`
- `src/modules/experience/i18n/messages/en/account.ts`
- `src/modules/experience/i18n/messages/bn/account.ts`
- `src/modules/experience/ui/consumer/account/account-labels.ts`
- `src/modules/experience/localize.ts`
- `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- `app/(site)/[locale]/account/plan/page.tsx`

**Modify (tests):**

- `tests/integration/auth-page.test.tsx`
- `tests/integration/auth-reset-panel.test.tsx`

**Create (tests):**

- `tests/unit/experience/account-plan-checkout-step.test.tsx`

**Modify (docs):**

- `docs/architecture/subscription-payment-flow.md`
- `docs/analyses/netflix-account-ux-audit.md`

**Explicitly out of scope** (spec §4): any change to `POST /api/payments/checkout` or its contract,
the hub's comparison grid and method dialog, the failure/cancel return legs (they still land on the
hub — spec §3.5), a processing interstitial, the green "Save about…" term chip, and any migration.

---

## Task 1: The funnel hands off to the checkout step

**Owner:** code-implementer
**Estimated:** ~10 min

### Files

- Modify: `src/modules/identity/ui/credential-auth-panel.tsx`
- Modify: `app/(staff)/auth/page.tsx`
- Modify: `tests/integration/auth-reset-panel.test.tsx`
- Modify: `tests/integration/auth-page.test.tsx`

### Step 1 — write the failing test

Append a test to `tests/integration/auth-page.test.tsx`. The funnel's plan grid pre-selects the
recommended plan when `Next` is pressed, so three clicks reach the `account` stage carrying a plan.

```tsx
  it("hands a plan-carrying signup to the funnel's checkout step, not the plan hub", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/auth/session")) throw new Error("No active session");
      if (url.includes("/api/auth/register")) return new Response("{}", { status: 201 });
      if (url.includes("/api/auth/verify-email")) {
        return new Response(JSON.stringify({ sent: true }), { status: 200 });
      }

      throw new Error(`unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    // Sign up → plan grid (Next pre-selects the recommended plan) → account step.
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    fireEvent.change(screen.getByLabelText(/^Email address$/i), {
      target: { value: "new.member@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Display name$/i), {
      target: { value: "New Member" },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "Str0ng-Passw0rd!" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalled();
    });

    const destination = decodeURIComponent(String(router.replace.mock.calls.at(-1)?.[0] ?? ""));
    expect(destination).toContain("/auth/verify?");
    expect(destination).toContain("/account/plan?plan=");
    expect(destination).toContain("step=payment");
  });
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/integration/auth-page.test.tsx
```

Expected: fails — the destination is `/account/plan?plan=…&next=…` with no `step=payment`.

### Step 3 — implement

**(a)** In `src/modules/identity/ui/credential-auth-panel.tsx`, add the marker to the hand-off
(currently lines 605-607):

```ts
      const destination = selectedPlan
        ? `${planPath}?${new URLSearchParams({ plan: selectedPlan.code, next: nextPath, step: "payment" })}`
        : nextPath;
```

**(b)** In the same file, **delete** the free escape from the `account` stage — the block at
lines 1227-1233:

```tsx
              <button
                className="text-xs font-semibold text-on-surface-variant underline hover:text-primary"
                onClick={() => setSelectedPlanCode("")}
                type="button"
              >
                {labels.signup.continueFree}
              </button>
```

The stage's primary action already leads to the checkout step, which carries the freemium escape
(spec §2.1). Do not touch the sibling `changePlan` button above it.

**(c)** Remove the now-unused label. In the same file, delete `continueFree: string;` from
`CredentialAuthPanelLabels` (line 217, under the `signup` object), and in `app/(staff)/auth/page.tsx`
delete the mapping line `continueFree: t(locale, "account.plan.continueFree"),` (line 96).

**(d)** In `tests/integration/auth-reset-panel.test.tsx`, delete the fixture line
`continueFree: "Continue for free",` (line 77) so the hand-built `CredentialAuthPanelLabels` still
type-checks.

> The catalog key `account.plan.continueFree` itself is **not** touched — it is still rendered by
> `/account/plan` and by the new checkout step.

### Step 4 — run the focused tests and the gate

```powershell
npx vitest run tests/integration/auth-page.test.tsx tests/integration/auth-reset-panel.test.tsx
npm run typecheck
npm run lint
```

Expected: the new test passes, the two files are green, `typecheck` and `lint` clean.

### Step 5 — commit

Commit Task 1 alone, before starting Task 2.

---

## Task 2: The checkout step's copy and labels

**Owner:** code-implementer
**Estimated:** ~10 min

### Files

- Modify: `src/modules/experience/i18n/messages/en/account.ts`
- Modify: `src/modules/experience/i18n/messages/bn/account.ts`
- Modify: `src/modules/experience/ui/consumer/account/account-labels.ts`
- Modify: `src/modules/experience/localize.ts`

### Step 1 — write the failing test

The parity guard is already `tests/unit/i18n.test.ts` (a missing `bn` key fails the build by design),
and the label builder is exercised by `tests/unit/experience/account-plan-immersive.test.tsx`. Write
the new render test in **Task 3** — it is the real failing test for these keys. Nothing to add here.

### Step 2 — confirm the current gap

```powershell
npx vitest run tests/unit/i18n.test.ts tests/unit/experience/account-plan-immersive.test.tsx
```

Expected: green today (the keys do not exist yet). This step exists so the implementer sees the
baseline the new keys must not break.

### Step 3 — implement

**(a)** In `src/modules/experience/i18n/messages/en/account.ts`, insert after
`"account.plan.method.continue"` (line 112):

```ts
  // The sign-up funnel's Step 3 — the focused checkout step the funnel hands a plan-carrying signup
  // to (`?step=payment` on `/account/plan`). Netflix's S4: plan summary, method, consent gate, one CTA.
  "account.plan.checkoutStep": "Step {current} of {total}",
  "account.plan.checkoutTitle": "Start your membership",
  "account.plan.checkoutLead": "You are one step from full access. Confirm your method and start streaming.",
  "account.plan.consent": "I agree to the membership terms and to being charged today.",
  "account.plan.consentRequired": "Please agree to the terms to continue.",
  "account.plan.checkoutCta": "Start membership",
```

**(b)** In `src/modules/experience/i18n/messages/bn/account.ts`, insert the same block after
`"account.plan.method.continue"` (line 111):

```ts
  "account.plan.checkoutStep": "ধাপ {current} / {total}",
  "account.plan.checkoutTitle": "আপনার সদস্যপদ শুরু করুন",
  "account.plan.checkoutLead": "সম্পূর্ণ অ্যাক্সেস থেকে আপনি এক ধাপ দূরে। পেমেন্ট পদ্ধতি নিশ্চিত করে দেখা শুরু করুন।",
  "account.plan.consent": "আমি সদস্যপদ শর্তাবলীতে এবং আজকের পেমেন্টে সম্মত।",
  "account.plan.consentRequired": "চালিয়ে যেতে শর্তাবলীতে সম্মতি দিন।",
  "account.plan.checkoutCta": "সদস্যপদ শুরু করুন",
```

**(c)** In `src/modules/experience/ui/consumer/account/account-labels.ts`, add to
`AccountPlanLabels` (after `methodContinue`, line 110):

```ts
  /** The `Step {current} of {total}` marker on the funnel's checkout step. */
  checkoutStep: string;
  /** The checkout step's heading and lede. */
  checkoutTitle: string;
  checkoutLead: string;
  /** The legal consent paragraph; the box must be ticked before the CTA submits. */
  consent: string;
  /** The inline reason shown when the CTA is pressed without consent. */
  consentRequired: string;
  /** The checkout step's single primary CTA. */
  checkoutCta: string;
```

**(d)** In `src/modules/experience/localize.ts`, add to `buildAccountPlanLabels` after
`methodContinue: t(locale, "account.plan.method.continue"),` (line 436):

```ts
    checkoutStep: t(locale, "account.plan.checkoutStep"),
    checkoutTitle: t(locale, "account.plan.checkoutTitle"),
    checkoutLead: t(locale, "account.plan.checkoutLead"),
    consent: t(locale, "account.plan.consent"),
    consentRequired: t(locale, "account.plan.consentRequired"),
    checkoutCta: t(locale, "account.plan.checkoutCta"),
```

### Step 4 — run the focused tests and the gate

```powershell
npx vitest run tests/unit/i18n.test.ts tests/unit/experience/account-plan-immersive.test.tsx
npm run typecheck
npm run lint
```

Expected: green; parity holds; the immersive suite still passes (the new fields are additive and it
builds its labels through `buildAccountPlanLabels`).

### Step 5 — commit

---

## Task 3: The Step 3 checkout surface

**Owner:** code-implementer
**Estimated:** ~20 min

### Files

- Modify: `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- Modify: `app/(site)/[locale]/account/plan/page.tsx`
- Create: `tests/unit/experience/account-plan-checkout-step.test.tsx`

### Step 1 — write the failing test

Create `tests/unit/experience/account-plan-checkout-step.test.tsx`. It drives the island directly, the
way `account-plan-immersive.test.tsx` does.

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer/account/account-plan-screen";

function renderStep(overrides: { status?: "failed" | "cancelled" } = {}) {
  const labels = buildAccountPlanLabels("en");
  const tiers = buildTierCards("en");
  const initialPlanCode = tiers.find((entry) => entry.tier === "premium")!.plans[0].code;

  render(
    <AccountPlanScreen
      title="Plan & billing"
      lead="Choose your plan"
      tier={null}
      renewalDate={null}
      usage={{ devices: 0, streams: 0, deviceLimit: 1, streamLimit: 1 }}
      tiers={tiers}
      labels={labels}
      providers={["bkash"]}
      locale="en"
      initialPlanCode={initialPlanCode}
      next="/"
      checkoutStep
      {...overrides}
    />,
  );

  return { labels, tiers, initialPlanCode };
}

describe("the sign-up funnel's checkout step", () => {
  it("marks itself as Step 3 of 3 and hides the plan hub", () => {
    const { labels } = renderStep();

    expect(
      screen.getByText(labels.checkoutStep.replace("{current}", "3").replace("{total}", "3")),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: labels.checkoutTitle })).toBeInTheDocument();

    // No comparison grid and no method dialog — the plan is already chosen and re-stated here.
    expect(screen.queryByText(labels.compare)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("gates the single primary CTA behind the consent checkbox", () => {
    const { labels } = renderStep();

    const cta = screen.getByRole("button", { name: labels.checkoutCta });
    expect(cta).toBeDisabled();

    fireEvent.click(screen.getByLabelText(labels.consent));
    expect(cta).toBeEnabled();
  });

  it("keeps the freemium escape, but only as a secondary link", () => {
    const { labels } = renderStep();

    const escape = screen.getByRole("link", { name: labels.continueFree });
    expect(escape).toHaveAttribute("href", "/en/archive");
    // Exactly one primary on the step: the CTA, never the escape.
    expect(escape.className).not.toContain("bg-primary");
  });
});
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/account-plan-checkout-step.test.tsx
```

Expected: fails — `checkoutStep` is not a prop and none of the step renders.

### Step 3 — implement

**(a)** `src/modules/experience/ui/consumer/account/account-plan-screen.tsx` — add the prop:

```ts
  /**
   * Renders the sign-up funnel's focused `Step 3 of 3` checkout step instead of the hub. The funnel
   * sets `?step=payment` when it hands a plan-carrying signup over, so a member who just verified
   * their email meets a checkout screen rather than the account management surface (spec §3.2).
   */
  checkoutStep?: boolean;
```

Add `checkoutStep = false` to the destructured props, and a consent state beside `error`:

```ts
  const [consent, setConsent] = useState(false);
```

Then, **before** the hub's `return`, add the early branch:

```tsx
  if (checkoutStep && selected()) {
    return renderCheckoutStep();
  }
```

Rather than a nested `renderCheckoutStep` closure, keep the file's existing style and place the step
as the island's **first** returned branch, above the hub's `ImmersiveSurface`:

```tsx
  const stepPlan = initialPlanCode ? findPlan(tiers, initialPlanCode) : null;

  if (checkoutStep && stepPlan) {
    const stepPrice: TierCardView["plans"][number] =
      stepPlan.card.plans.find((plan) => plan.term === term) ?? stepPlan.plan;
    const stepTotal = labels.priceTemplate
      .replace("{price}", stepPrice.price)
      .replace("{term}", labels.termNames[stepPrice.term]);

    return (
      <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8" palette="product">
        <div className="mx-auto w-full max-w-[46rem] px-6 pb-16 pt-10 lg:px-12">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            {labels.checkoutStep.replace("{current}", "3").replace("{total}", "3")}
          </p>
          <h1 className="mt-2 font-headline font-extrabold text-3xl text-on-surface sm:text-4xl">
            {labels.checkoutTitle}
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant">{labels.checkoutLead}</p>

          <button
            type="button"
            onClick={() => window.location.assign(localizePath(locale, "/account/plan"))}
            className="mt-4 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
          >
            {`\u2039 ${labels.methodCancel}`}
          </button>

          <div className="mt-6 rounded border border-outline-variant bg-surface-container px-5 py-5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
              {labels.methodPlanLabel}
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <strong className="text-sm font-bold text-on-surface">
                {stepPlan.card.name} · {labels.termNames[stepPrice.term]}
              </strong>
              <strong className="font-headline text-lg font-bold text-on-surface">{stepTotal}</strong>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-on-surface-variant">
              <li>{labels.reassureCancel}</li>
              <li>{labels.reassureDevices}</li>
              <li>{labels.reassureSwitch}</li>
            </ul>
          </div>

          <div role="group" aria-label={labels.termAria} className="mt-4 grid grid-cols-3 gap-2">
            {TERM_ORDER.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === term}
                onClick={() => setTerm(value)}
                className={`rounded border px-3 py-3 text-xs font-bold transition-colors ${
                  value === term
                    ? "border-primary bg-surface-container text-on-surface"
                    : "border-outline-variant bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {labels.termNames[value]}
              </button>
            ))}
          </div>

          <div role="radiogroup" aria-label={labels.methodAria} className="mt-5 flex flex-col gap-2">
            {providers.map((provider) => (
              <label
                key={provider}
                className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${
                  provider === method ? "border-primary bg-primary/5" : "border-outline-variant/25"
                }`}
              >
                <input
                  type="radio"
                  name="checkout-method"
                  value={provider}
                  checked={provider === method}
                  onChange={() => setMethod(provider)}
                  className="mt-1"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-bold text-on-surface">{labels.methodNames[provider]}</span>
                  <span className="text-xs text-on-surface-variant">{labels.methodHints[provider]}</span>
                </span>
              </label>
            ))}
          </div>

          <label className="mt-5 flex items-start gap-3 text-xs text-on-surface-variant">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-0.5"
            />
            <span>{labels.consent}</span>
          </label>

          {error && (
            <p role="alert" className="mt-3 text-sm text-tertiary">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={pendingPlan !== null || !consent}
            onClick={() => void startCheckout(stepPrice.code, method)}
            className={`${PRIMARY_STEP_CLASSES} mt-4`}
          >
            {pendingPlan !== null ? labels.starting : labels.checkoutCta}
          </button>

          <SecondaryAction href={localizePath(locale, "/archive")} className="mt-3 w-full justify-center">
            {labels.continueFree}
          </SecondaryAction>
        </div>
      </ImmersiveSurface>
    );
  }
```

Where `PRIMARY_STEP_CLASSES` is a module-level constant mirroring the funnel's flat primary:

```ts
/** The funnel's flat primary on the Disney+ ramp — one per step, never a gradient. */
const PRIMARY_STEP_CLASSES =
  "w-full rounded bg-primary px-4 py-3 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-50";
```

Import `SecondaryAction` alongside the existing `PrimaryAction`/`ImmersiveSurface`/`HeroFrame`
import from `../primitives`.

The consent gate must be enforced on the handler too, not only by the `disabled` attribute — an
`Enter`-key submit or a future refactor must not bypass it. Change the top of `startCheckout` to:

```ts
  async function startCheckout(planCode: string, provider: PaymentMethodId) {
    if (checkoutStep && !consent) {
      setError(labels.consentRequired);
      return;
    }

    setPendingPlan(planCode);
    setError(null);
    // …unchanged
```

Note the existing `error` state is already cleared when the user opens the dialog; the checkout step
clears it at the start of `startCheckout`, so a retry after a failure is clean.

**(b)** `app/(site)/[locale]/account/plan/page.tsx` — read the marker and forward it:

```ts
  searchParams: Promise<{ next?: string; status?: string; plan?: string; step?: string }>;
```

```ts
  const { next, status, plan, step } = await searchParams;
```

```ts
  const checkoutStep = step === "payment";
```

Pass `checkoutStep={checkoutStep}` to `AccountPlanScreen`, and preserve the marker on the sign-in
redirect (currently only `plan` and `next` are carried):

```ts
  if (!viewer) {
    const query = new URLSearchParams();
    if (initialPlanCode) query.set("plan", initialPlanCode);
    if (returnPath) query.set("next", returnPath);
    if (checkoutStep) query.set("step", "payment");
    const path = localizePath(locale, "/account/plan");
    redirect(`/auth?next=${encodeURIComponent(query.size ? `${path}?${query}` : path)}`);
  }
```

### Step 4 — run the focused tests and the gate

```powershell
npx vitest run tests/unit/experience/account-plan-checkout-step.test.tsx tests/unit/experience/account-plan-immersive.test.tsx
npm run typecheck
npm run lint
```

Expected: the new suite passes; the immersive suite passes unchanged (the hub path is untouched);
`typecheck` and `lint` clean.

### Step 5 — commit

---

## Task 4: Record the step in the living docs

**Owner:** code-implementer
**Estimated:** ~10 min

### Files

- Modify: `docs/architecture/subscription-payment-flow.md`
- Modify: `docs/analyses/netflix-account-ux-audit.md`

### Step 1 — no test

Documentation only. `npm run docs:check` is the guard (link integrity plus the `docs/architecture`
README index, which already lists this file).

### Step 2 — establish the baseline

```powershell
npm run docs:check
```

Expected: passes (130 living docs; advisory warnings only).

### Step 3 — implement

**(a)** In `docs/architecture/subscription-payment-flow.md` §2, change the "Method step" row from

```
| Method step | `/account/plan`, a modal over the grid (`plan → method`) | Done |
```

to

```
| Method step (hub) | `/account/plan`, a modal over the grid (`plan → method`) | Done |
| Method step (funnel) | `/account/plan?step=payment` — a focused `Step 3 of 3` checkout: plan summary, inline method, consent gate, one CTA | Done |
```

Add a short §4 paragraph recording the funnel hand-off: the sign-up funnel's `handleRegister`
forwards a plan-carrying signup to `/account/plan?plan=<code>&next=<path>&step=payment`, and the
`step=payment` marker makes the page render the checkout step instead of the hub. State that the
failure/cancel legs still land on the hub (the recorded limitation).

**(b)** In `docs/analyses/netflix-account-ux-audit.md`, amend the N4 row and the "Deliberate
divergences to keep" bullet so they match the tree: the freemium path is preserved via
`account.plan.continueFree` **on the plan surface and the checkout step**, while the sign-up funnel's
own peer escape was removed in favour of a real payment step — the audit's rule was about the
plan-surface key, which is intact.

### Step 4 — run the gate

```powershell
npm run docs:check
```

Expected: passes. A new advisory warning is acceptable (advisory only); an **error** is not.

### Step 5 — commit

---

## Whole-plan verification

1. **Full gate, from a clean tree:**
   ```powershell
   npm run lint ; npm run typecheck ; npm test ; npm run docs:check
   ```
   All four must be green. `npm test`'s totals must move only by the tests this plan adds; nothing
   skips and nothing regresses.

2. **The hub is provably untouched.** `npx vitest run tests/unit/experience/account-plan-immersive.test.tsx`
   must pass **without edits** — it pins the hub's canvas, its single blue primary and the method
   dialog's behaviour, including the `Continue for free` link there.

3. **Live walk on QA** (`qa.okkhor.io`), phone and desktop widths, on `/en` — per spec §6 step 2/3:
   `/auth?mode=signup` → plan grid → account step → `/account/plan?plan=…&step=payment`. Confirm:
   - the marker reads `Step 3 of 3`;
   - the current-tier card, usage meters, reassurance section, comparison grid and dialog are absent;
   - the CTA is inert until the consent box is ticked, and shows `Starting…` when pressed;
   - `Continue for free` is present and secondary;
   - the landing page is unchanged.

4. **Funnel continuity end to end** — a real bKash sandbox checkout started from the step reaches the
   gateway and, on success, lands on `/account/welcome?status=success` with the Thank-You and receipt.
   (The 502 that used to break this call is fixed and verified; `STRIPE_SECRET_KEY` /
   `STRIPE_WEBHOOK_SECRET` are still blank in Doppler `stg`, so QA offers bKash only.)

5. **Report** the changed contract (**none** — `POST /api/payments/checkout` is unchanged) and the
   evidence for each check, separating local/mocked results from the live QA walk.
