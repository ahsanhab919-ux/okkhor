# Plan: Disney+ surfaces, Netflix flow

**Source:** `.claude/specs/disney-surfaces-netflix-flow/design.md` (2026-12-16, approved).
**Created:** 2026-12-16
**Status:** draft

## Summary

Repaint okkhor's authentication, onboarding and account surfaces with Disney+'s colour and CSS
language while keeping the flow Netflix-shaped and the landing page untouched. The design proved
this is a **token-and-canvas change plus a small number of component restyles**, not a rewrite:

- `.dark` becomes the Disney+ product field (`#040714` / `#1a1d29` / `#31343e`), and the primary
  role becomes Disney+'s signature **white fill with black text** — `PrimaryAction` already renders
  `bg-primary text-on-primary`, so the CTA falls out of the token values alone.
- The two canvases that *escape* the token layer are fixed: `AuthCanvas` drops its hard-coded
  `bg-black` + `--okkhor-primary: #3b82f6`, and `ImmersiveSurface` gains an **opt-in
  `palette` prop** so the account and onboarding surfaces can leave the pinned Netflix blue
  without changing the landing page or the reading surfaces.
- The sign-up funnel takes Disney+'s plan-card treatment and two-box term toggle, Netflix's
  two-column step layout, and a green success banner backed by a new `--okkhor-success` token.

Nothing here needs a migration, a new table, or new copy except one document title.

## Files (whole-plan)

**Create (tests only):**

- `tests/unit/experience/theme-tokens.test.ts`
- `tests/unit/auth-canvas.test.tsx`
- `tests/unit/auth-metadata.test.ts`

**Modify (source):**

- `app/theme.css`
- `src/modules/experience/ui/consumer/primitives/action.tsx`
- `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx`
- `src/modules/identity/ui/auth-canvas.tsx`
- `src/modules/identity/ui/credential-auth-panel.tsx`
- `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`
- `src/modules/experience/ui/consumer/account/account-overview-screen.tsx`
- `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- `src/modules/experience/ui/consumer/account/account-welcome-screen.tsx`
- `app/(staff)/auth/page.tsx`
- `src/modules/experience/i18n/messages/en/identity.ts`
- `src/modules/experience/i18n/messages/bn/identity.ts`

**Modify (tests):**

- `tests/unit/experience/primitive-action.test.tsx`
- `tests/unit/experience/primitive-surface-canvas.test.tsx`
- `tests/integration/auth-page.test.tsx`
- `tests/unit/experience/onboarding-immersive.test.tsx`
- `tests/unit/experience/account-overview-immersive.test.tsx`
- `tests/unit/experience/account-membership-immersive.test.tsx`
- `tests/unit/experience/account-plan-immersive.test.tsx`
- `tests/unit/experience/account-welcome-immersive.test.tsx`

**Explicitly out of scope** (design §4): the archive reading surfaces, the landing page, the
component-level account restyle (section-label bars, chevron rows, iOS toggles, "✓ Updated" toast),
the green "Save about …" term chip, and any migration. `account-devices-screen.tsx` is not touched
because it does not use `ImmersiveSurface` at all (verified by grep).

---

## Task 1: Disney+ token ramp and the `--okkhor-success` role

**Owner:** code-implementer
**Estimated:** ~5 min

### Files

- Modify: `app/theme.css`
- Create: `tests/unit/experience/theme-tokens.test.ts`

### Step 1 — write the failing test

Create `tests/unit/experience/theme-tokens.test.ts`. The token layer is CSS, and jsdom applies no
external stylesheet, so the honest seam is to read the file as text and assert the declarations —
the same shape `tests/unit/experience/theme.test.ts` already uses for the theme script.

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../../../app/theme.css", import.meta.url)), "utf8");

/** The declaration body of the first `<selector> {` block, up to its closing brace. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block is missing`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("\n}", start));
}

const dark = block(".dark");

describe("Disney+ token ramp", () => {
  it("repoints the dark ramp at the Disney+ product palette", () => {
    expect(dark).toContain("--okkhor-surface: #040714");
    expect(dark).toContain("--okkhor-surface-lowest: #040714");
    expect(dark).toContain("--okkhor-surface-container: #1a1d29");
    expect(dark).toContain("--okkhor-surface-highest: #31343e");
    expect(dark).toContain("--okkhor-on-surface: #f9f9f9");
    expect(dark).toContain("--okkhor-on-surface-variant: #c0c0c0");
    expect(dark).toContain("--okkhor-outline-variant: #31343e");
  });

  it("makes the primary role the white fill with black text", () => {
    expect(dark).toContain("--okkhor-primary: #f9f9f9");
    expect(dark).toContain("--okkhor-on-primary: #0b0c0f");
    expect(dark).toContain("--okkhor-primary-container: #e5e5e5");
  });

  it("carries the Disney+ accent blue in the secondary container", () => {
    expect(dark).toContain("--okkhor-secondary-container: #0072d2");
    expect(dark).toContain("--okkhor-on-secondary-container: #f9f9f9");
  });

  it("declares a success role in both schemes and maps it to the success utility", () => {
    expect(block(":root")).toContain("--okkhor-success: #15803d");
    expect(dark).toContain("--okkhor-success: #46d369");
    expect(block("@theme inline")).toContain("--color-success: var(--okkhor-success)");
  });

  it("keeps the high-contrast dark field darker than the Disney+ field", () => {
    expect(block(".dark.high-contrast")).toContain("--okkhor-surface: #000000");
  });
});
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/theme-tokens.test.ts
```

Expected: fails — `.dark` still holds `--okkhor-surface: #10141a` and no `--okkhor-success` exists.

### Step 3 — implement

Edit `app/theme.css`:

**(a)** In `:root`, move the light primary onto Disney+'s accent blue and add the light success role.
Replace

```css
  --okkhor-primary: #1d4ed8;
  --okkhor-primary-container: #004395;
```

with

```css
  --okkhor-primary: #0072d2;
  --okkhor-primary-container: #0063e5;
```

and, after `--okkhor-on-error-container: #991b1b;`, add

```css
  --okkhor-success: #15803d;
```

**(b)** Replace the whole `.dark` block — from its `.dark {` line through its closing `}`, i.e. every
line currently running from `--okkhor-surface: #10141a;` down to `--okkhor-on-error-container: #ffdad6;` — with:

```css
.dark {
  --okkhor-surface: #040714;
  --okkhor-surface-lowest: #040714;
  --okkhor-surface-low: #0b0c0f;
  --okkhor-surface-container: #1a1d29;
  --okkhor-surface-high: #1d1f2b;
  --okkhor-surface-highest: #31343e;
  --okkhor-surface-bright: #31343e;
  --okkhor-primary: #f9f9f9;
  --okkhor-primary-container: #e5e5e5;
  --okkhor-secondary: #b6c7ea;
  --okkhor-secondary-container: #0072d2;
  --okkhor-on-secondary-container: #f9f9f9;
  --okkhor-tertiary: #ffb786;
  --okkhor-tertiary-container: #df7412;
  --okkhor-tertiary-fixed-dim: #ffb786;
  --okkhor-on-tertiary: #502400;
  --okkhor-on-tertiary-container: #391800;
  --okkhor-on-surface: #f9f9f9;
  --okkhor-on-surface-variant: #c0c0c0;
  --okkhor-outline: #c0c0c0;
  --okkhor-outline-variant: #31343e;
  --okkhor-success: #46d369;
  --okkhor-error: #ffb4ab;
  --okkhor-error-container: #93000a;
  --okkhor-on-error: #690005;
  --okkhor-on-error-container: #ffdad6;
}
```

`--okkhor-on-secondary-container` moves from `#a8b9dc` to `#f9f9f9` because the container itself
becomes the saturated `#0072d2`; the old pale periwinkle on that blue failed contrast (§3.1's
accessibility clause). `--okkhor-primary-fixed-dim` and `--okkhor-on-primary-container` are **not**
listed in the design's ramp table, so they are deliberately left untouched.

**(c)** Re-check the accessibility overrides against the new ramp. `.dark.high-contrast` used to
darken `#10141a` → `#06080c`; the Disney+ field is already `#040714`, so `#06080c` is now *lighter*
than the base and the mode inverts. Replace that block's four surface lines with:

```css
.dark.high-contrast {
  --okkhor-surface: #000000;
  --okkhor-surface-lowest: #000000;
  --okkhor-surface-low: #08090f;
  --okkhor-surface-container: #14161f;
  --okkhor-on-surface: #ffffff;
  --okkhor-on-surface-variant: #e2e8f0;
  --okkhor-outline-variant: #64748b;
}
```

`[data-okkhor-a11y="screen-reader"]` needs no change: `--okkhor-outline: #64748b`,
`--okkhor-outline-variant: #94a3b8` and the two `on-surface-variant` values all still hold contrast
against `#040714`.

**(d)** In `@theme inline`, after `--color-error-container: var(--okkhor-error-container);` (before
`--color-on-error`), add:

```css
  --color-success: var(--okkhor-success);
```

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/experience/theme-tokens.test.ts
npm run lint
npm run typecheck
```

All green. Also run the class-assertion suites that touch dark surfaces, which must be unaffected
because they assert class names, not colours:

```powershell
npx vitest run tests/unit/experience
```

### Step 5 — commit

```powershell
git add app/theme.css tests/unit/experience/theme-tokens.test.ts
git commit -m "feat(theme): repaint the dark ramp with the Disney+ product palette"
```

---

## Task 2: Netflix button shape — 4px radius, solid fill

**Owner:** code-implementer
**Estimated:** ~3 min

### Files

- Modify: `src/modules/experience/ui/consumer/primitives/action.tsx`
- Modify: `tests/unit/experience/primitive-action.test.tsx`

### Step 1 — write the failing test

Append to `tests/unit/experience/primitive-action.test.tsx`. Radius must be asserted as a **whole
class token**, because `"rounded"` is a substring of `"rounded-lg"`.

```tsx
  it("uses Netflix's 4px radius on every action shape", () => {
    render(
      <>
        <PrimaryAction href="/archive">Browse the archive</PrimaryAction>
        <SecondaryAction href="/scholars" variant="immersive">
          Meet the scholars
        </SecondaryAction>
        <SecondaryAction href="/community">Community</SecondaryAction>
      </>,
    );

    for (const name of ["Browse the archive", "Meet the scholars", "Community"]) {
      const tokens = screen.getByRole("link", { name }).className.split(/\s+/);
      expect(tokens).toContain("rounded");
      expect(tokens).not.toContain("rounded-lg");
    }
  });
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/primitive-action.test.tsx
```

Expected: fails — every shape currently carries `rounded-lg`.

### Step 3 — implement

In `src/modules/experience/ui/consumer/primitives/action.tsx`, change the radius token in all three
class strings from `rounded-lg` to `rounded`: `PRIMARY_CLASS`, and both members of
`SECONDARY_CLASS` (`immersive` and `dense`). Nothing else changes — the fill, border and text
colours stay, because the Disney+ white-fill/black-text CTA comes from the token layer (Task 1).

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/experience/primitive-action.test.tsx
npm run typecheck
```

### Step 5 — commit

```powershell
git add src/modules/experience/ui/consumer/primitives/action.tsx tests/unit/experience/primitive-action.test.tsx
git commit -m "feat(ui): move every action shape to Netflix's 4px radius"
```

---

## Task 3: `ImmersiveSurface` gains an opt-in palette

**Owner:** code-implementer
**Estimated:** ~5 min

### Files

- Modify: `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx`
- Modify: `tests/unit/experience/primitive-surface-canvas.test.tsx`

### Step 1 — write the failing test

Replace the body of `tests/unit/experience/primitive-surface-canvas.test.tsx` so the existing
default-path test is kept verbatim and a second test covers the opt-in. The default path must not
move, because the landing page and every reading surface depend on it.

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ImmersiveSurface } from "@/src/modules/experience/ui/consumer/primitives/surface-canvas";

describe("ImmersiveSurface", () => {
  it("paints the black canvas and repoints the primary role at the Netflix blue", () => {
    const { container } = render(
      <ImmersiveSurface backdrop={<div data-testid="backdrop" />}>
        <span>Canvas child</span>
      </ImmersiveSurface>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("dark");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(screen.getByTestId("backdrop")).toBeTruthy();
    expect(screen.getByText("Canvas child")).toBeTruthy();
  });

  it("paints the Disney+ field and inherits the tokens when the product palette is requested", () => {
    const { container } = render(
      <ImmersiveSurface backdrop={<div data-testid="backdrop" />} palette="product">
        <span>Canvas child</span>
      </ImmersiveSurface>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className).toContain("dark");
    expect(root.getAttribute("style") ?? "").not.toContain("#3b82f6");
    expect(screen.getByText("Canvas child")).toBeTruthy();
  });
});
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/primitive-surface-canvas.test.tsx
```

Expected: the second test fails — `palette` is not a prop yet, so the root still paints `bg-black`
and pins `#3b82f6`.

### Step 3 — implement

Rewrite `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx`:

```tsx
import type { CSSProperties, ReactNode } from "react";

/**
 * The immersive canvas — the literal black-and-blue treatment proven on `/auth`, lifted into the
 * consumer UI module so every immersive surface shares it.
 *
 * `palette="immersive"` (the default) is exactly today's look: the black field plus the local
 * override that repoints the Okkhor primary roles at the Netflix blue for this subtree only, so
 * `/` and the reading surfaces are untouched and `app/theme.css` stays single-sourced.
 *
 * `palette="product"` is the Disney+ field: it paints `bg-surface` and carries **no** override, so
 * the surface inherits the Disney+ dark tokens from `app/theme.css`. The account surfaces and the
 * onboarding sequence opt into it (design §3.3, decision 4).
 */
export type ImmersivePalette = "immersive" | "product";

export const IMMERSIVE_PRIMARY_OVERRIDES = {
  "--okkhor-primary": "#3b82f6",
  "--okkhor-primary-container": "#1d4ed8",
  "--okkhor-on-primary": "#ffffff",
} as unknown as CSSProperties;

export function ImmersiveSurface({
  backdrop,
  children,
  className = "",
  palette = "immersive",
}: {
  /** Absolutely-positioned poster wall / bloom layer, supplied by the caller. */
  backdrop?: ReactNode;
  children: ReactNode;
  className?: string;
  palette?: ImmersivePalette;
}) {
  const isProduct = palette === "product";

  return (
    <div
      className={`okhor-shell dark relative isolate flex w-full flex-col overflow-hidden ${
        isProduct ? "bg-surface" : "bg-black"
      } text-on-surface ${className}`.trim()}
      style={isProduct ? undefined : IMMERSIVE_PRIMARY_OVERRIDES}
    >
      {backdrop}
      <div className="relative z-10 flex w-full flex-1 flex-col">{children}</div>
    </div>
  );
}
```

`IMMERSIVE_PRIMARY_OVERRIDES` is still exported because `src/modules/experience/ui/consumer/index.ts`
and `primitives/index.ts` re-export it.

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/experience/primitive-surface-canvas.test.tsx
npm run typecheck
```

Then confirm the untouched consumers still pass:

```powershell
npx vitest run tests/unit/experience/landing-immersive.test.tsx tests/unit/experience/library-immersive.test.tsx tests/unit/experience/title-immersive.test.tsx
```

### Step 5 — commit

```powershell
git add src/modules/experience/ui/consumer/primitives/surface-canvas.tsx tests/unit/experience/primitive-surface-canvas.test.tsx
git commit -m "feat(ui): add an opt-in Disney+ palette to ImmersiveSurface"
```

---

## Task 4: `AuthCanvas` stops escaping the token layer

**Owner:** code-implementer
**Estimated:** ~3 min

### Files

- Modify: `src/modules/identity/ui/auth-canvas.tsx`
- Create: `tests/unit/auth-canvas.test.tsx`

### Step 1 — write the failing test

Create `tests/unit/auth-canvas.test.tsx`. `AuthCanvas` renders `AuthBackdrop` and a `next/link`,
neither of which needs a router, so no mocks are required.

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";

describe("AuthCanvas", () => {
  it("inherits the Disney+ tokens instead of pinning its own blue", () => {
    const { container } = render(
      <AuthCanvas>
        <span>Panel</span>
      </AuthCanvas>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("okhor-shell");
    expect(root.className).toContain("dark");
    expect(root.className.split(/\s+/)).not.toContain("bg-black");
    expect(root.className).toContain("bg-surface");
    expect(root.getAttribute("style") ?? "").not.toContain("#3b82f6");
  });
});
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/auth-canvas.test.tsx
```

Expected: fails — the root is `bg-black` with an inline `--okkhor-primary: #3b82f6`.

### Step 3 — implement

Edit `src/modules/identity/ui/auth-canvas.tsx`:

- Drop the `CSSProperties` import (`import type { ReactNode } from "react";` remains).
- Replace the root element's `className` and remove the whole `style` prop:

```tsx
    <div className="okhor-shell dark relative flex min-h-screen flex-col overflow-hidden bg-surface text-on-surface">
```

- Rewrite the palette paragraph of the component doc-comment — currently the three lines beginning
  "The palette is black-and-blue." and ending "so every other surface keeps the global tokens." — to:

```
 * The palette is Disney+'s. The funnel used to repaint its own primary to a saturated blue and pin
 * a black field, which put the whole sign-in flow outside `app/theme.css` — the one reason a token
 * change could not reach it. That local override is gone: the canvas now paints `bg-surface` and
 * inherits the Disney+ dark tokens, so the funnel's white-fill CTA and `#040714` field are the same
 * ones every other surface reads.
```

- Update the widening note: the canvas doc-comment currently says the sign-up plan chooser "is the
  one exception". After Task 5 every sign-up step widens itself out of the column, so change that
  sentence to: "so those steps widen *themselves* out of the column rather than the canvas widening
  around every step."

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/auth-canvas.test.tsx tests/integration/auth-page.test.tsx
npm run lint
npm run typecheck
```

### Step 5 — commit

```powershell
git add src/modules/identity/ui/auth-canvas.tsx tests/unit/auth-canvas.test.tsx
git commit -m "feat(auth): let the sign-in canvas inherit the Disney+ tokens"
```

---

## Task 5: Sign-up funnel — Disney+ plan grid, term boxes, summary box, success tone, two-column steps

**Owner:** code-implementer
**Estimated:** ~5 min

### Files

- Modify: `src/modules/identity/ui/credential-auth-panel.tsx`
- Modify: `tests/integration/auth-page.test.tsx`

### Step 1 — write the failing test

Append two tests to `tests/integration/auth-page.test.tsx`, above the closing `});` of the
`describe`. Both walk the funnel the way the existing "captures a required email" test does.

```tsx
  it("paints the plan grid as Disney+ cards with one solid primary and no gradient header", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No active session")));

    const { container } = await renderServer(AuthPage());

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const cards = Array.from(container.querySelectorAll('input[name="signup-plan"]')).map(
      (input) => input.closest("label") as HTMLElement,
    );
    expect(cards.length).toBeGreaterThan(0);

    for (const card of cards) {
      const tokens = card.className.split(/\s+/);
      expect(tokens).toContain("bg-surface-container");
      expect(tokens).toContain("rounded");
      expect(tokens).not.toContain("rounded-2xl");
    }

    // No radial-gradient plan head survives; the confirming action is a solid primary.
    expect(container.querySelector('div[style*="radial-gradient"]')).toBeNull();
    const next = screen.getByRole("button", { name: "Next" });
    expect(next.className).not.toContain("bg-gradient-to-br");
    expect(next.className.split(/\s+/)).toContain("bg-primary");
  });

  it("puts the account step on the Disney+ ramp with a flat primary and summary box", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No active session")));

    const { container } = await renderServer(AuthPage());

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const emailInput = screen.getByLabelText(/^Email address$/i);
    const inputTokens = emailInput.className.split(/\s+/);
    expect(inputTokens).toContain("rounded");
    expect(inputTokens).not.toContain("rounded-xl");
    expect(inputTokens).toContain("bg-surface-container");

    // Exactly one primary action on the step, and it is flat rather than a gradient.
    const primaries = container.querySelectorAll('button[class*="bg-primary"]');
    expect(primaries.length).toBe(1);
    expect(primaries[0].className).not.toContain("bg-gradient-to-br");
  });
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/integration/auth-page.test.tsx
```

Expected: both new tests fail — the cards are `rounded-2xl` on `bg-surface-container-lowest` with a
`radial-gradient` head, and the primary button is `bg-gradient-to-br`.

### Step 3 — implement

All edits are in `src/modules/identity/ui/credential-auth-panel.tsx`.

**(a) Delete `TIER_GRADIENT` entirely** — the whole `const TIER_GRADIENT: Record<"mobile" |
"standard" | "premium", string> = { … };` declaration at lines 92-105, including its doc-comment. It
becomes dead code once the card head is restyled, and the design says to remove it rather than leave
it.

**(b) Button shape — drop the gradient.** Replace `PRIMARY_BUTTON_CLASSES` with:

```tsx
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded bg-primary text-on-primary text-sm font-bold hover:bg-primary-container transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black";
```

and in `SECONDARY_BUTTON_CLASSES` change only `rounded-xl` → `rounded`.

**(c) Inputs onto the Disney+ ramp.** In `FLOATING_INPUT_BASE_CLASSES` change `rounded-xl` →
`rounded` and `bg-surface-container-low` → `bg-surface-container`. The resting border
(`border-outline-variant/35`) and the floated label are kept — the design deliberately keeps okkhor's
floating labels and only moves their surface onto the Disney+ ramp (§3.5, decision 2).

**(d) Add one shared step-container constant** next to the button constants. Every sign-up step
widens itself out of `AuthCanvas`'s phone-width column on `md`+ (the escape the plan grid already
used) and splits into Netflix's two-column step layout:

```tsx
/**
 * The funnel's two-column step layout. Netflix and Disney+ both put the step marker and heading in
 * the first column and the control in the second, and both widen that step out of a phone-width
 * measure on wide viewports — the same escape the plan grid has always used.
 */
const SIGNUP_STEP_CLASSES =
  "mx-auto flex w-full max-w-md flex-col gap-6 md:relative md:left-1/2 md:grid md:w-[46rem] md:max-w-[calc(100vw-3rem)] md:-translate-x-1/2 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-start md:gap-10";
```

**(e) The `reassure` stage.** In the `if (signupStage === "reassure") {` branch, replace the whole
`<section>` element — its `className="mx-auto w-full max-w-md space-y-6"` opening tag, its children,
and its closing `</section>` — with:

```tsx
        <section className={SIGNUP_STEP_CLASSES} id={panelId}>
          <div className="space-y-6">
            {/* Netflix opens sign-up under a circled check — the reassurance that precedes the plan
                ask — with the step marker and the heading beneath it. */}
            <span
              aria-hidden
              className="material-symbols-outlined block text-[2.5rem] leading-none text-primary"
            >
              check_circle
            </span>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">{signupStepLabel(1)}</p>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.signup.planTitle}
              </h1>
            </div>
          </div>

          <div className="space-y-6">
            <ul className="space-y-3">
              {labels.signup.reassure.map((line) => (
                <li key={line} className="flex items-start gap-3 text-sm text-on-surface-variant">
                  <span aria-hidden className="material-symbols-outlined text-lg leading-none text-primary">
                    check
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <button
              className={PRIMARY_BUTTON_CLASSES}
              onClick={() => setSignupStage("planGrid")}
              type="button"
            >
              {labels.signup.next}
            </button>

            <p className="text-center text-xs text-on-surface-variant md:text-left">
              {labels.haveAccount}{" "}
              <button
                className="font-bold text-primary hover:underline"
                onClick={() => setMode("login")}
                type="button"
              >
                {labels.signIn}
              </button>
            </p>
          </div>
        </section>
```

**(f) The `planGrid` stage.**

- Term toggle: replace the whole chip row — the `<div role="group" aria-label={labels.signup.termAria}>`
  element and the three `<button>`s inside it — with the Disney+ two-box treatment (three boxes,
  since okkhor has three terms):

```tsx
          <div role="group" aria-label={labels.signup.termAria} className="grid grid-cols-3 gap-2">
            {(["monthly", "quarterly", "annual"] as const).map((term) => (
              <button
                key={term}
                aria-pressed={signupTerm === term}
                className={`rounded border px-3 py-3 text-xs font-bold transition-colors ${
                  signupTerm === term
                    ? "border-primary bg-surface-container text-on-surface"
                    : "border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-outline"
                }`}
                onClick={() => setSignupTerm(term)}
                type="button"
              >
                {labels.signup.termNames[term]}
              </button>
            ))}
          </div>
```

- Plan cards: change the `<label>`'s class list to `bg-surface-container` and a flat 4px radius,
  with the Disney+ selected state — a light border and a soft glow, not a gradient head:

```tsx
                      className={`flex h-full cursor-pointer flex-col overflow-hidden rounded border bg-surface-container transition-all duration-150 ${
                        isSelected
                          ? "border-primary shadow-lg shadow-primary/20"
                          : "border-outline-variant hover:-translate-y-0.5 hover:border-outline"
                      }`}
```

- Card head: delete the `style={{ backgroundImage: TIER_GRADIENT[plan.tier] }}` attribute entirely
  and reclass the head so the plan name reads on the card body:

```tsx
                      <div className="flex min-h-[3.25rem] items-center justify-between gap-2 border-b border-outline-variant px-5 py-3">
                        <strong className="font-headline text-base font-bold text-on-surface">
                          {plan.name}
                        </strong>
                        {plan.tier === "premium" ? (
                          <span className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-secondary-container">
                            {labels.signup.mostPopular}
                          </span>
                        ) : null}
                      </div>
```

- Price: raise it to the largest element on the card by changing the price paragraph's classes to
  `font-headline text-2xl font-bold text-on-surface`.
- Update the two now-stale comments — the `planGrid` stage comment ("Netflix marks each column with
  a gradient header, pre-selects its recommended plan") and the card-head comment ("Netflix's plan
  cards lead with a gradient header that carries the plan name itself") — to describe the Disney+
  treatment.
- Move the confirming `Next` out of the per-card emphasis: it is already a single full-width
  `PRIMARY_BUTTON_CLASSES` button below the grid, which is exactly Disney+'s shape, so no change is
  needed there beyond the radius (b).

**(g) The `account` stage.** In the `return (` that closes the component, change the outer
`<section className="mx-auto w-full max-w-md space-y-6" id={panelId}>` to
`<section className={SIGNUP_STEP_CLASSES} id={panelId}>`, keep the marker/heading `<div>` as the
first column, and wrap everything from the selected-plan block through the end of the `<form>` in a
second `<div className="space-y-4">`. Replace the selected-plan card with Disney+'s summary box:

```tsx
        {selectedPlan ? (
          <div className="space-y-3">
            <div className="rounded border border-outline-variant bg-surface-container px-4 py-4">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
                {labels.signup.selectedPlan}
              </span>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <strong className="text-sm font-bold text-on-surface">{selectedPlan.name}</strong>
                <strong className="font-headline text-lg font-bold text-on-surface">
                  {selectedPlan.price}
                </strong>
              </div>
              <p className="mt-2 text-xs text-on-surface-variant">{labels.signup.reassure[1]}</p>
              <p className="mt-1 text-xs text-on-surface-variant">{labels.signup.reassure[0]}</p>
              <button
                className="mt-3 text-xs font-bold text-primary hover:underline"
                onClick={() => setSignupStage("planGrid")}
                type="button"
              >
                {labels.signup.changePlan}
              </button>
            </div>
            <button
              className="text-xs font-semibold text-on-surface-variant underline hover:text-primary"
              onClick={() => setSelectedPlanCode("")}
              type="button"
            >
              {labels.signup.continueFree}
            </button>
          </div>
        ) : (
          <button
            className="text-xs font-semibold text-primary underline"
            onClick={() => setSignupStage("planGrid")}
            type="button"
          >
            {labels.signup.choosePlan}
          </button>
        )}
```

The feature line and the cancel note reuse the existing `reassure.devices` / `reassure.cancel` copy
already threaded through `labels.signup.reassure`, so no new keys are needed.

**(h) The success tone.** In `StatusAlert`, change the success branch from
`"border-primary/40 bg-primary/5 text-primary"` to `"border-success/40 bg-success/10 text-success"`,
and add a comment that the green is Netflix's verified-state banner, now backed by the
`--okkhor-success` token. The `role="status"` and `check_circle` icon stay.

**(i) Update the stale stage comments** ("Netflix marks each column with a gradient header, pre-selects
its recommended plan" and the card-head comment) so they describe what the code now does.

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/integration/auth-page.test.tsx
npm run lint
npm run typecheck
```

### Step 5 — commit

```powershell
git add src/modules/identity/ui/credential-auth-panel.tsx tests/integration/auth-page.test.tsx
git commit -m "feat(auth): paint the sign-up funnel with the Disney+ plan and step treatment"
```

---

## Task 6: Onboarding on the Disney+ field, profile step two-column

**Owner:** code-implementer
**Estimated:** ~4 min

### Files

- Modify: `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`
- Modify: `tests/unit/experience/onboarding-immersive.test.tsx`

### Step 1 — write the failing test

In `tests/unit/experience/onboarding-immersive.test.tsx`, change the canvas assertion inside the
existing `it.each` so the whole sequence is expected on the Disney+ field, and add a profile-step
layout assertion:

```tsx
      expect(root.className.split(/\s+/)).toContain("bg-surface");
      expect(root.className).not.toContain("bg-black");
```

Then, after the `it.each`, add:

```tsx
  it("lays the profile step out as form-left / avatar-right", () => {
    const { container } = render(<OnboardingScreen step="profile" {...BASE} />);

    const columns = container.querySelector(".grid");
    expect(columns).toBeTruthy();
    expect(columns?.className).toContain("md:grid-cols-[minmax(0,1fr)_16rem]");
    expect(screen.getByText(/rafi/i)).toBeTruthy();
  });
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/onboarding-immersive.test.tsx
```

Expected: fails — the surface paints `bg-black`, there is no two-column grid, and the avatar preview
does not exist.

### Step 3 — implement

Edit `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`:

**(a)** Opt the sequence into the Disney+ field — change line 48 to:

```tsx
    <ImmersiveSurface backdrop={<AuthBackdrop />} palette="product">
```

and extend the component doc-comment with: the sequence renders on the Disney+ field
(`palette="product"`), so the look comes from Disney+ while the step order comes from Netflix.

**(b)** Replace the whole `ProfileStep` function body — from its `return (` at line 116 through the
closing `);` and `}` at lines 146-147 — with a
two-column layout: form left, circular avatar preview right, mirroring Disney+'s Edit Profile
screen. The avatar shows the display name the form opens with — the field itself stays inside the
`ProfileDetailsForm` client island (ADR-002), so no state is lifted.

```tsx
  const initials =
    profileDefaults.displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase() || "?";

  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.profile.title}
        lead={labels.profile.lead}
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        {/* Disney+'s Edit Profile is two-column with the avatar preview on the right. */}
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_16rem] md:items-start">
          <div>
            {/* The exact island /account/profile renders — the same PATCH /api/auth/profile write
                path, presented here as a first-run step instead of a settings edit. */}
            <ProfileDetailsForm
              initialBio={profileDefaults.bio}
              initialDisplayName={profileDefaults.displayName}
              labels={{
                displayName: labels.profile.displayName,
                bio: labels.profile.bio,
                save: labels.profile.continue,
                saving: labels.profile.continue,
                saved: labels.profile.continue,
                saveFailed: labels.taste.error,
              }}
            />
            <div className="mt-6 flex items-center gap-3">
              <PrimaryAction href={nextStepHref}>{labels.profile.continue}</PrimaryAction>
              <SecondaryAction href={nextStepHref} variant="immersive">
                {labels.profile.skip}
              </SecondaryAction>
            </div>
          </div>

          <div className="flex flex-col items-center gap-3">
            <span
              aria-hidden
              className="flex h-32 w-32 items-center justify-center rounded-full border border-outline-variant bg-surface-container font-headline text-4xl font-extrabold text-on-surface"
            >
              {initials}
            </span>
            <p className="text-xs text-on-surface-variant">{profileDefaults.displayName}</p>
          </div>
        </div>
      </div>
    </>
  );
```

The `language` and `taste` steps are unchanged apart from the shared canvas palette — the flow stays
Netflix-shaped (§3.6).

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/experience/onboarding-immersive.test.tsx
npm run lint
npm run typecheck
```

### Step 5 — commit

```powershell
git add src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx tests/unit/experience/onboarding-immersive.test.tsx
git commit -m "feat(onboarding): move the sequence onto the Disney+ field with a two-column profile step"
```

---

## Task 7: Account screens opt into the Disney+ palette

**Owner:** code-implementer
**Estimated:** ~4 min

### Files

- Modify: `src/modules/experience/ui/consumer/account/account-overview-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/account/account-welcome-screen.tsx`
- Modify: `tests/unit/experience/account-overview-immersive.test.tsx`
- Modify: `tests/unit/experience/account-membership-immersive.test.tsx`
- Modify: `tests/unit/experience/account-plan-immersive.test.tsx`
- Modify: `tests/unit/experience/account-welcome-immersive.test.tsx`

### Step 1 — write the failing test

In each of the four test files, replace the canvas assertion

```tsx
    expect(root.className).toContain("bg-black");
```

with

```tsx
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).not.toContain("bg-black");
```

Leave every other assertion untouched — the "one `h1`, exactly one `bg-primary`" contract is
unchanged by the palette.

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/experience/account-overview-immersive.test.tsx tests/unit/experience/account-membership-immersive.test.tsx tests/unit/experience/account-plan-immersive.test.tsx tests/unit/experience/account-welcome-immersive.test.tsx
```

Expected: all four fail — the surfaces are still on the default `palette="immersive"` and paint
`bg-black`.

### Step 3 — implement

Add `palette="product"` to every `ImmersiveSurface` in the four screens. The exact call sites are:

- `account-overview-screen.tsx` line 33
- `account-membership-screen.tsx` line 130
- `account-plan-screen.tsx` line 130
- `account-welcome-screen.tsx` lines 32 **and** 49 (the screen renders two states)

Each becomes:

```tsx
      <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8" palette="product">
```

`account-devices-screen.tsx` is **not** changed: it does not use `ImmersiveSurface`, so it already
inherits the token layer. The **component-level** restyle Disney+ would suggest (section-label bars,
chevron rows, iOS toggles, the "✓ Updated" toast) stays deferred to a follow-up plan (§3.5, §4).

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/experience/account-overview-immersive.test.tsx tests/unit/experience/account-membership-immersive.test.tsx tests/unit/experience/account-plan-immersive.test.tsx tests/unit/experience/account-welcome-immersive.test.tsx
npm run typecheck
```

### Step 5 — commit

```powershell
git add src/modules/experience/ui/consumer/account tests/unit/experience/account-overview-immersive.test.tsx tests/unit/experience/account-membership-immersive.test.tsx tests/unit/experience/account-plan-immersive.test.tsx tests/unit/experience/account-welcome-immersive.test.tsx
git commit -m "feat(account): render the account surfaces on the Disney+ field"
```

---

## Task 8: `/auth` titles itself by mode

**Owner:** code-implementer
**Estimated:** ~4 min

### Files

- Modify: `app/(staff)/auth/page.tsx`
- Modify: `src/modules/experience/i18n/messages/en/identity.ts`
- Modify: `src/modules/experience/i18n/messages/bn/identity.ts`
- Create: `tests/unit/auth-metadata.test.ts`

### Step 1 — write the failing test

Create `tests/unit/auth-metadata.test.ts`. `getLocale()` reads the locale cookie through
`next/headers`, so the same mock the integration suite uses is required.

```ts
import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "@/app/(staff)/auth/page";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

describe("auth document title", () => {
  it("titles the sign-in surface Sign In", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({}) });
    expect(metadata.title).toBe("Sign In | Okkhor");
  });

  it("titles the sign-up surface as creating an account", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({ mode: "signup" }) });
    expect(metadata.title).toBe("Create your account | Okkhor");
  });
});
```

### Step 2 — run it and watch it fail

```powershell
npx vitest run tests/unit/auth-metadata.test.ts
```

Expected: fails — `generateMetadata` takes no arguments and returns `"Sign In | Okkhor"` for both
modes, and `identity.auth.signUpMetaTitle` does not exist.

### Step 3 — implement

**(a)** In `src/modules/experience/i18n/messages/en/identity.ts`, directly after
`"identity.auth.metaTitle": "Sign In | Okkhor",` add:

```ts
  "identity.auth.signUpMetaTitle": "Create your account | Okkhor",
```

**(b)** In `src/modules/experience/i18n/messages/bn/identity.ts`, directly after
`"identity.auth.metaTitle": "সাইন ইন | অক্ষর",` add:

```ts
  "identity.auth.signUpMetaTitle": "অ্যাকাউন্ট তৈরি করুন | অক্ষর",
```

The Bengali file is typed `Record<IdentityKey, string>`, so omitting it is a `typecheck` error by
design.

**(c)** In `app/(staff)/auth/page.tsx`, replace `generateMetadata` with the mode-aware form:

```tsx
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}): Promise<Metadata> {
  // The sign-in surface sits outside `[locale]`, so its document title comes from the
  // `okkhor_locale` cookie the edge writes when a locale-prefixed gated path redirects here
  // (`frontend-audit` Q3). The funnel is one route in two modes, so the title has to follow
  // `?mode=`: sign-up is reached as `/auth?mode=signup` (the same param
  // `credential-auth-panel.tsx` reads to open on the account form).
  const locale = await getLocale();
  const { mode } = await searchParams;

  return {
    title: t(locale, mode === "signup" ? "identity.auth.signUpMetaTitle" : "identity.auth.metaTitle"),
  };
}
```

### Step 4 — run it and watch it pass

```powershell
npx vitest run tests/unit/auth-metadata.test.ts tests/unit/i18n.test.ts
npm run lint
npm run typecheck
```

`tests/unit/i18n.test.ts` is the parity guard: it must still pass now that both catalogs carry the
key.

### Step 5 — commit

```powershell
git add "app/(staff)/auth/page.tsx" src/modules/experience/i18n/messages/en/identity.ts src/modules/experience/i18n/messages/bn/identity.ts tests/unit/auth-metadata.test.ts
git commit -m "fix(auth): title the sign-up surface as creating an account"
```

---

## Whole-plan verification

After all eight tasks:

1. Green gate:

```powershell
npm run lint
npm run typecheck
npm test
npm run docs:check
```

2. Live walk on `qa.okkhor.io` with Chrome DevTools, screen by screen, in both locales — landing
   (**must be unchanged**) → `/auth?mode=signup` → plan grid → account step → `/onboarding?step=profile`
   → `/account/overview`. Capture computed styles per screen and confirm `--okkhor-primary` resolves to
   `#f9f9f9` on the dark surfaces and that the primary button reports a `4px` radius.
3. Contrast check on the new ramp, including `.dark.high-contrast` and the screen-reader variant
   (design §6.4).
