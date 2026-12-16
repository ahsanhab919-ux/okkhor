# Plan: Netflix-style Page Conversion — Wave 2 (Immersive tail)

**Source:** docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
**Created:** 2026-12-14
**Status:** draft

## Summary

Wave 1 landed the seven shared primitives and rebuilt the two immersive head surfaces `/` and
`/home`. Wave 2 rebuilds the immersive **tail** named by the spec's per-surface anatomy (§5) and the
Wave-1 plan's roadmap row for Wave 2: the title detail with its player (`/archive/[id]`), the plan
grid (`/account/plan`), the membership screen (`/account/membership`), and the post-checkout receipt
(`/account/welcome`). Every one is an **immersive** surface — the literal black-and-blue canvas
already proven on `/auth`, `/`, and `/home` — not a dense one.

Presentation only: no route, data, service, gating, dependency or migration change. Each island
wraps its existing tree in `ImmersiveSurface` with `AuthBackdrop`, keeps every fetch, state machine,
handler, aria role and tab, and swaps its Okkhor-token card surfaces for the dark-canvas idiom
(`bg-white/5`, `border-white/10`). Three of the surfaces gain a `HeroFrame` from the shared
primitives; the title detail keeps its own `h1` (its title already sits over the poster backdrop).

The plan resolves five questions the reconnaissance raised:

1. **Two `h1`s** — `account/plan/page.tsx` and `account/membership/page.tsx` each render a
   server-owned `<h1>` inside `section.max-w-3xl`. Each wrapper drops that `section`/`header` and
   hands the already-resolved `account.page.*.title` / `.lead` strings to its island as plain props,
   which renders them through `HeroFrame`. The hero's `h1` is then the page's only headline — the
   `HeroFrame` contract ("exactly one `h1` per page"). No new i18n key is introduced: the wrapper
   reuses the keys it already reads. `account/welcome/page.tsx` has no server `h1`, so it only
   drops its `max-w-2xl` wrapper and lets the island own its width.
2. **The plan screen's reassurance `<a>`** — today the reassurance card's `Choose your plan` anchor
   is the page's only `a` carrying `bg-primary`, and the hero's `PrimaryAction` would be a second
   one. The anchor becomes the non-blue `SecondaryAction`, so the single blue primary is the hero
   CTA — the "exactly one blue primary" the wave acceptance asserts.
3. **The red Cancel membership** — no new token family is needed: `bg-error` / `text-error` /
   `border-error` / `text-on-error` already exist (spec `app/theme.css` maps `--color-error`,
   `--color-error-container`, `--color-on-error`). `Cancel Membership` and its confirmation move
   from the amber `tertiary` tone to the `error` role.
4. **`/library` scope** — spec §4.1 lists `/library` among the immersive surfaces, but §8.2's wave
   roadmap defers the Browse family (`/archive`, `/library`, `/learning`, `/topics`, `/search`) to
   Wave 3. This plan follows §8.2: `/library` is **out of scope for Wave 2** and lands with the
   Browse family in Wave 3.
5. **The player** — the spec lists the player as an immersive surface. It is already
   minimal-chrome and `bg-black`; Wave 2 only replaces its light `border-outline-variant/25` card
   edge with `border-white/10` so the frame reads as part of the canvas. Its pinned control hooks
   (`.okkhor-buffer-scrim`, `.okkhor-brand-lockup`, the `video`/`track` elements, the labelled
   scrubber) are untouched.

Two contracts must survive untouched:

- `tests/integration/watch-title-page.test.tsx` — the title detail still mounts the player video
  and its two caption tracks and still renders the three tabs named exactly `Overview`, `Notes`,
  `Paper` (so spec §5's indicative "About / Transcript / Citations / Discussion" is not adopted
  as literal tab names).
- `tests/integration/watch-player.test.tsx` — the player's pinned hooks: the `video` element and
  its resolved `src`, one `track` per caption with `srcLang="bn"` marked `default`, the labelled
  range scrubber, the keyboard `k` / `m` toggles, and the buffering-indicator timings.

Waves 3–5 are sequenced after this wave's green gate and browser walk; see *Wave roadmap* at the end.

## Files

**Create**
- `tests/unit/experience/title-immersive.test.tsx`
- `tests/unit/experience/account-plan-immersive.test.tsx`
- `tests/unit/experience/account-membership-immersive.test.tsx`
- `tests/unit/experience/account-welcome-immersive.test.tsx`

**Modify**
- `src/modules/experience/ui/consumer/watch-title-screen.tsx`
- `src/modules/experience/ui/consumer/watch-player.tsx`
- `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- `src/modules/experience/ui/consumer/account/account-welcome-screen.tsx`
- `app/(site)/[locale]/account/plan/page.tsx`
- `app/(site)/[locale]/account/membership/page.tsx`
- `app/(site)/[locale]/account/welcome/page.tsx`
- `tests/integration/watch-player.test.tsx`

**Test** — every created/modified file above is exercised by the gate commands
`npm run typecheck`, `npm run lint`, `npm test`, `npm run docs:check`.

---

## Task 1: Rebuild the title detail on the immersive canvas

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/watch-title-screen.tsx`
- Create: `tests/unit/experience/title-immersive.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildWatchTitleLabels } from "@/src/modules/experience/localize";
import { WatchTitleScreen } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const TITLE = {
  id: "item-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "oceanography",
  durationSeconds: 420,
  publishedAt: "2026-03-12T00:00:00.000Z",
  accessLevel: "free" as const,
  posterSrc: "/images/archive-hero.webp",
  captions: [
    { language: "bn" as const, label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
    { language: "en" as const, label: "English", src: "/captions/ep-1.en.vtt" },
  ],
  notesEn: "The reshuffled deep circulation helps explain the delayed CO2 drop.",
  notesBn: "গভীর স্রোতের পুনর্বিন্যাস কার্বন ডাই-অক্সাইড পতনের সময়সীমা ব্যাখ্যা করে।",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  authorName: "Okkhor Editorial Fellow",
  tags: ["oceanography", "climate"],
};

const PAPER = {
  title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
};

const RELATED = [
  {
    id: "item-2",
    title: "The Southern Ocean carbon gate",
    abstract: "A companion study of the polar carbon sink.",
    summaryBn: "সারসংক্ষেপ।",
    tags: ["oceanography"],
    sourceLanguage: "en",
    authorId: "u-2",
    authorName: "Nafis Rahman",
    publishedAt: "2026-01-04T00:00:00.000Z",
  },
];

describe("title detail immersive head", () => {
  it("paints the black canvas, one h1, and a related rail of poster cards", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={() => {}}>
        <WatchTitleScreen
          title={TITLE}
          paper={PAPER}
          related={RELATED}
          initialSaved={false}
          isAuthenticated
          playback={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
          labels={buildWatchTitleLabels("en")}
        />
      </ScholarOsChromeProvider>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "More like this" })).toBeTruthy();
    expect(container.querySelector('a[href="/archive/item-2"]')).not.toBeNull();
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/title-immersive.test.tsx
```

Expected: fails at the first assertion — `root.className` is the back-link `<div>`, which carries
neither `bg-black` nor `okhor-shell`: the title detail still renders its light Okkhor-token layout.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/watch-title-screen.tsx`:

1. Add imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

   import { resolveResearchCover } from "./cover-art";
   import { Badge, ImmersiveSurface, MetadataRow, PosterCard, TitleRail } from "./primitives";
   ```
2. Wrap the returned tree's outermost element in the canvas, keeping the existing sections in their
   present order inside one centred column:

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <div className="mx-auto w-full max-w-[1188px] px-6 py-10 lg:px-12">
         {/* the back link, the player section, the title block, the tablist and the three panels */}
       </div>
     </ImmersiveSurface>
   );
   ```

   The negative margins let the black canvas reach the edges of the shell's `max-w-[1400px]` content
   wrapper, exactly as `/home` does.
3. Replace the inline chip / runtime / access / heading block with the shared primitives, keeping the
   title's own `h1` (the title detail does **not** use `HeroFrame`, so it never renders a second
   `h1`):

   ```tsx
   <div className="mt-5">
     <div className="flex flex-wrap items-center gap-2">
       <Badge tone="accent">{title.discipline}</Badge>
       {title.accessLevel ? (
         <Badge tone="primary">
           {title.accessLevel === "free" ? labels.badgeFree : labels.badgeMembers}
         </Badge>
       ) : null}
     </div>
     <MetadataRow
       className="mt-3"
       items={[formatRuntime(title.durationSeconds), title.publishedAt.slice(0, 10)]}
     />
     <h1 className="mt-3 font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-5xl">
       {title.title}
     </h1>
   </div>
   ```

   The byline row, the save button, the tags row and the tablist follow the `h1` exactly as they do
   today, restyled to the dark-canvas idiom.
4. Replace the `More like this` block with a `TitleRail` of `PosterCard`s:

   ```tsx
   {related.length > 0 && (
     <TitleRail className="mt-8" title={labels.moreLikeThis}>
       {related.map((entry) => (
         <PosterCard
           key={entry.id}
           href={`/archive/${entry.id}`}
           title={entry.title}
           imageSrc={resolveResearchCover(entry)}
           meta={entry.authorName}
           className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
         />
       ))}
     </TitleRail>
   )}
   ```
5. Swap every remaining Okkhor-token surface inside the file for the dark-canvas idiom: replace
   `bg-surface-container` / `bg-surface-container-low` / `bg-surface-container-high` with
   `bg-white/5`, and `border-outline-variant/25` (and its `/15` / `/20` variants) with
   `border-white/10`. The two source-paper / cite-and-export anchors become `SecondaryAction`s.
6. Keep unchanged: the `WatchTitleView` / `WatchTitlePaper` / `WatchTitleLabels` types and all 40
   label keys, the `WatchTitleScreen` export name and its whole props signature, `formatRuntime`, the
   `handleToggleSave` / `handleAddNote` / `handleRemoveNote` handlers and their fetch calls, the
   `locked` computation, the `exportable` bundle, the three tabs and their panels, and every
   `showToast` call.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/title-immersive.test.tsx
npm test -- tests/integration/watch-title-page.test.tsx
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/watch-title-screen.tsx tests/unit/experience/title-immersive.test.tsx
git commit -m "feat(title): rebuild the title detail on the immersive canvas"
```

---

## Task 2: Sit the player on the immersive black canvas

Owner: frontend-implementer
Estimated: ~3 min

### Files
- Modify: `src/modules/experience/ui/consumer/watch-player.tsx`
- Modify: `tests/integration/watch-player.test.tsx`

### Step 1 — Write the failing test

Inside the existing `describe("watch player island")` in `tests/integration/watch-player.test.tsx`,
add one `it` (leave the four that are already there exactly as they are — they are the pinned
semantics):

```tsx
it("frames the player as a borderless black surface", () => {
  const { container } = renderPlayer();

  const root = container.firstElementChild as HTMLElement;
  expect(root.className).toContain("bg-black");
  expect(root.className).toContain("border-white/10");
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/integration/watch-player.test.tsx
```

Expected: `expected '... border-outline-variant/25 bg-black ...' to contain 'border-white/10'` — the
playable frame still uses the light card edge.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/watch-player.tsx`, change only class strings; keep every
element, role, handler and constant as they are:

1. In the main container's non-compact class string, replace `border border-outline-variant/25` with
   `border border-white/10`:
   ```tsx
   className="group relative aspect-video w-full overflow-hidden rounded-3xl border border-white/10 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
   ```
2. In the `source.kind === "unavailable"` branch, replace `border-outline-variant/25` with
   `border-white/10` and `bg-surface-container` with `bg-black`:
   ```tsx
   className="relative aspect-video w-full overflow-hidden rounded-3xl border border-white/10 bg-black"
   ```
3. In the `failed` branch, replace `border-outline-variant/25` with `border-white/10`; the branch
   already renders on `bg-black`.
4. Keep unchanged: `WatchPlayerProps`, `WatchPlayerLabels`, `DEFAULT_LABELS`, every constant, the
   `compact` hero variant's class string, the `<video>` element and its `poster` / `preload` /
   `playsInline` attributes, the buffering scrim, the brand intro / watermark / endcard, and the
   transport / menu chrome.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/integration/watch-player.test.tsx
npm run typecheck
npm run lint
```

All five `it`s in the file must pass, including the four original ones.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/watch-player.tsx tests/integration/watch-player.test.tsx
git commit -m "feat(player): sit the player on the immersive black canvas"
```

---

## Task 3: Rebuild `/account/plan` on the immersive canvas

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- Modify: `app/(site)/[locale]/account/plan/page.tsx`
- Create: `tests/unit/experience/account-plan-immersive.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountPlanLabels } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer/account/account-plan-screen";

const TIERS = [
  {
    tier: "standard" as const,
    name: "Standard",
    isCurrent: true,
    maxSignedInDevices: 2,
    maxConcurrentStreams: 2,
    maxDownloads: 2,
    maxVideoHeight: 720,
    allowedDeviceTypes: ["Phone"],
    plans: [{ code: "standard-monthly", term: "monthly" as const, price: "৳349 / Monthly" }],
  },
];

describe("plan immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <AccountPlanScreen
        title="Plan & billing"
        lead="Your membership, limits, and upgrade options."
        tier="standard"
        renewalDate="2027-03-04"
        usage={{ devices: 1, streams: 0, deviceLimit: 2, streamLimit: 2 }}
        tiers={TIERS}
        labels={buildAccountPlanLabels("en")}
        providers={["bkash", "stripe"]}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1, name: "Plan & billing" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/account-plan-immersive.test.tsx
```

Expected: fails at the first assertion — `root.className` is the plan grid's light card container,
which carries neither `bg-black` nor `okhor-shell`, and the island renders no `h1` at all.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`:

1. Add imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

   import {
     HeroFrame,
     ImmersiveSurface,
     PrimaryAction,
     SecondaryAction,
   } from "../primitives";
   ```
2. Add two props to `AccountPlanScreenProps`:
   ```ts
   /** The pre-resolved page headline (the wrapper's `account.page.plan.title`). */
   title: string;
   /** The pre-resolved page lede (the wrapper's `account.page.plan.lead`). */
   lead: string;
   ```
   and destructure `title` and `lead` in the `AccountPlanScreen` signature.
3. Wrap the returned tree in the canvas and open it with the hero:

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <HeroFrame
         variant="immersive"
         eyebrow={labels.currentTier}
         title={title}
         lead={lead}
         actions={<PrimaryAction href="#plans">{labels.choosePlan}</PrimaryAction>}
       />
       <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
         {/* the return banner, the current-tier card, the reassurance card, the plans section and the dialog */}
       </div>
     </ImmersiveSurface>
   );
   ```
4. Replace the reassurance card's filled anchor with the non-blue counterpart, so the hero's
   `PrimaryAction` is the page's only blue primary:

   ```tsx
   <SecondaryAction href="#plans" className="mt-4">
     {labels.choosePlan}
   </SecondaryAction>
   ```
5. Swap the grid's Okkhor-token surfaces for the dark-canvas idiom: the term segmented control and
   the method dialog `bg-surface-container-lowest` become `bg-white/5`; each tier `li`'s
   `border-outline-variant/25` becomes `border-white/10` (the current tier's `border-primary` stays);
   the tier header's `bg-primary/5` and the dialog summary's `bg-primary/5` become `bg-white/5`; the
   `UsageMeter` track's `bg-surface-container` becomes `bg-white/10`.
6. Keep unchanged: the `AccountPlanScreenProps` shape beyond the two added props, the `TERM_ORDER`
   constant, every piece of state (`term`, `pendingPlan`, `error`, `methodPlan`, `method`,
   `showReturn`), `dismissReturn`, `startCheckout` and its `POST /api/payments/checkout` call, the
   return banner's `role="alert"`, the `aria-pressed` term buttons, the `role="radiogroup"` method
   picker, the `role="dialog"` modal, the `UsageMeter` / `LimitRow` / `findPlan` helpers, and the
   `bg-primary` fills on the buttons (they are `<button>`s, not anchors, so they are outside the
   "one blue primary" rule).

In `app/(site)/[locale]/account/plan/page.tsx`, drop the `section.max-w-3xl` wrapper and its
`<header>`/`<h1>`, and hand the two strings to the island:

```tsx
return (
  <AccountPlanScreen
    title={t(locale, "account.page.plan.title")}
    lead={t(locale, "account.page.plan.lead")}
    tier={tier ?? null}
    renewalDate={state.renewalAt ? state.renewalAt.slice(0, 10) : null}
    usage={{
      devices: devices.length,
      streams,
      deviceLimit: policy.maxSignedInDevices,
      streamLimit: policy.maxConcurrentStreams,
    }}
    tiers={buildTierCards(locale, tier)}
    labels={buildAccountPlanLabels(locale)}
    providers={listOfferedPaymentProviders()}
    next={returnPath || undefined}
    status={returnStatus}
  />
);
```

Keep every other statement in the page file — the `redirect`, the `resolveSafeNextPath` and
`returnStatus` handling, the `getMembershipState` / `resolveTierPolicy` / `countActiveStreams` /
`listDevices` reads, `dynamic` and `metadata` — exactly as they are.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/account-plan-immersive.test.tsx
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/account/account-plan-screen.tsx "app/(site)/[locale]/account/plan/page.tsx" tests/unit/experience/account-plan-immersive.test.tsx
git commit -m "feat(account): rebuild the plan surface on the immersive canvas"
```

---

## Task 4: Rebuild `/account/membership` with the red Cancel

Owner: frontend-implementer
Estimated: ~5 min

### Files
- Modify: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- Modify: `app/(site)/[locale]/account/membership/page.tsx`
- Create: `tests/unit/experience/account-membership-immersive.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountMembershipLabels } from "@/src/modules/experience/localize";
import { AccountMembershipScreen } from "@/src/modules/experience/ui/consumer/account/account-membership-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const VIEW = {
  hasPlan: true,
  planName: "Standard · Quarterly",
  entitlementRows: [{ label: "Screens at once", value: "2" }],
  nextPayment: "৳939 on 2026-06-02",
  methodName: "bKash",
  cancelAtPeriodEnd: false,
  expiresOn: "2026-06-02",
  history: [],
};

describe("membership immersive head", () => {
  it("paints the black canvas, one h1, one blue primary and a red Cancel Membership", () => {
    const { container } = render(
      <AccountMembershipScreen
        title="Membership"
        lead="Your plan details, payment method, and billing history."
        view={VIEW}
        labels={buildAccountMembershipLabels("en")}
        locale="en"
        historyCursor={null}
        planHref="/account/plan"
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1, name: "Membership" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);

    const cancel = screen.getByRole("button", { name: "Cancel Membership" });
    expect(cancel.className).toContain("text-error");
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/account-membership-immersive.test.tsx
```

Expected: fails at the first assertion — `root.className` is the plan card's light container, which
carries neither `bg-black` nor `okhor-shell`, and the island renders no `h1`; the `Cancel Membership`
button is toned `tertiary`, not `error`.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`:

1. Add imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

   import { HeroFrame, ImmersiveSurface, PrimaryAction, SecondaryAction } from "../primitives";
   ```
2. Add two props to `AccountMembershipScreenProps`:
   ```ts
   /** The pre-resolved page headline (the wrapper's `account.page.membership.title`). */
   title: string;
   /** The pre-resolved page lede (the wrapper's `account.page.membership.lead`). */
   lead: string;
   ```
   and destructure `title` and `lead` in the `AccountMembershipScreen` signature.
3. Wrap the returned tree in the canvas and open it with the hero:

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <HeroFrame variant="immersive" eyebrow={labels.planTitle} title={title} lead={lead} />
       <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
         {/* the status line, the plan card, the payment card, the cancellation region and the history card */}
       </div>
     </ImmersiveSurface>
   );
   ```
4. Make the plan card's `Change plan` control the page's single blue primary by rendering it as
   `PrimaryAction`, and demote the `Manage payment method` link to `SecondaryAction`:

   ```tsx
   <PrimaryAction href={planHref} className="mt-4">
     {view.hasPlan ? labels.changePlan : labels.choosePlan}
   </PrimaryAction>
   ```

   ```tsx
   <SecondaryAction href={planHref} className="mt-4">
     {labels.manageMethod}
   </SecondaryAction>
   ```
5. Move the cancellation controls onto the `error` role: the `Cancel Membership` button's
   `border-outline-variant/30 ... hover:border-tertiary/40 hover:text-tertiary` becomes
   `border-error/40 text-error hover:bg-error/10`; the confirmation `div`'s
   `border-tertiary/30 bg-surface/60` becomes `border-error/30 bg-error/5`; the confirmation's
   `Cancel membership` button's `border-tertiary/40 text-tertiary hover:bg-tertiary/10` becomes
   `bg-error text-on-error hover:bg-error/90`; and the status line's error tone's `text-tertiary`
   becomes `text-error`.
6. Swap the remaining Okkhor-token surfaces for the dark-canvas idiom: the plan / payment / history
   cards' `bg-surface-container-lowest` and `bg-surface/60` become `bg-white/5`, and their
   `border-outline-variant/25` and `divide-outline-variant/20` become `border-white/10` and
   `divide-white/10`.
7. Keep unchanged: the `AccountMembershipScreenProps` shape beyond the two added props, the `busy` /
   `confirmingCancel` / `status` / `rows` / `cursor` / `loadingMore` / `expandedId` state,
   `setCancellation` and its `POST`/`DELETE /api/membership/cancel` calls, `loadMore` and its
   `GET /api/membership/payments` call, the `router.refresh()` call, the `DetailRow` /
   `ReceiptLine` / `statusClass` helpers, the `detailShow` / `detailHide` toggle, the `Load more`
   button, and the `role="alert"` / `role="status"` on the status line.

In `app/(site)/[locale]/account/membership/page.tsx`, drop the `section.max-w-3xl` wrapper and its
`<header>`/`<h1>`, and hand the two strings to the island:

```tsx
return (
  <AccountMembershipScreen
    title={t(locale, "account.page.membership.title")}
    lead={t(locale, "account.page.membership.lead")}
    view={buildAccountMembershipView(locale, state, latestPayment, history)}
    labels={buildAccountMembershipLabels(locale)}
    locale={locale}
    historyCursor={historyCursor}
  />
);
```

Keep every other statement in the page file — the `redirect`, the three-way `Promise.all`, the
`historyCursor` computation, `dynamic` and `metadata` — exactly as they are.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/account-membership-immersive.test.tsx
npm test -- tests/unit/account-membership.test.ts
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/account/account-membership-screen.tsx "app/(site)/[locale]/account/membership/page.tsx" tests/unit/experience/account-membership-immersive.test.tsx
git commit -m "feat(account): rebuild the membership surface on the immersive canvas"
```

---

## Task 5: Rebuild `/account/welcome` on the immersive canvas

Owner: frontend-implementer
Estimated: ~4 min

### Files
- Modify: `src/modules/experience/ui/consumer/account/account-welcome-screen.tsx`
- Modify: `app/(site)/[locale]/account/welcome/page.tsx`
- Create: `tests/unit/experience/account-welcome-immersive.test.tsx`

### Step 1 — Write the failing test

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountWelcomeLabels } from "@/src/modules/experience/localize";
import { AccountWelcomeScreen } from "@/src/modules/experience/ui/consumer/account/account-welcome-screen";

const VIEW = {
  state: "success" as const,
  receipt: {
    planName: "Standard · Quarterly",
    amount: "৳939",
    method: "bKash",
    transactionId: "TRX-123",
    date: "2026-03-04",
    renewsOn: "2026-06-02",
  },
};

describe("welcome immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <AccountWelcomeScreen view={VIEW} labels={buildAccountWelcomeLabels("en")} />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });
});
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/account-welcome-immersive.test.tsx
```

Expected: fails at the first assertion — `root.className` is the thank-you column's `flex flex-col`
container, which carries neither `bg-black` nor `okhor-shell`, and the hero headline is an `h2`, so
no `h1` is on the page.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/account/account-welcome-screen.tsx`:

1. Add imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

   import { HeroFrame, ImmersiveSurface, PrimaryAction, SecondaryAction } from "../primitives";
   ```
2. Wrap the success branch in the canvas, replace the thank-you card with the hero, and fold the
   two CTAs into the hero's actions:

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <HeroFrame
         variant="immersive"
         eyebrow={labels.eyebrow}
         title={labels.title}
         lead={labels.lead}
         actions={
           <>
             <PrimaryAction href={startHref}>{labels.start}</PrimaryAction>
             <SecondaryAction href={planHref} variant="immersive">
               {labels.plan}
             </SecondaryAction>
           </>
         }
       />
       <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
         {/* the receipt card and the help footnote */}
       </div>
     </ImmersiveSurface>
   );
   ```

   Delete the old `<section>` thank-you card and the old `div.flex.flex-wrap.gap-3` CTA row — the
   hero now carries both. The receipt card's `bg-surface-container-lowest` becomes `bg-white/5` and
   its `border-outline-variant/25` becomes `border-white/10`.
3. Wrap the pending / failed branch in the same canvas, keeping its `StatusPanel` (so the alert /
   status role survives):

   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <div className="mx-auto w-full max-w-[1188px] px-6 py-16 lg:px-12">
         <StatusPanel
           tone={view.state === "failed" ? "error" : "neutral"}
           icon={view.state === "failed" ? "error" : "hourglass_top"}
           title={view.state === "failed" ? labels.failedTitle : labels.pendingTitle}
           lead={view.state === "failed" ? labels.failedLead : labels.pendingLead}
           action={{ href: planHref, label: labels.back }}
         />
       </div>
     </ImmersiveSurface>
   );
   ```
4. Keep unchanged: the `AccountWelcomeScreenProps` shape, the `startHref` / `planHref` defaults, the
   `AccountWelcomeLabels` / `AccountWelcomeReceipt` / `AccountWelcomeView` types, both
   `StatusPanel`'s and `ReceiptRow`'s internals, and the `receipt.renewsOn` guard.

In `app/(site)/[locale]/account/welcome/page.tsx`, drop the `section.max-w-2xl` wrapper so the
island owns its width:

```tsx
return (
  <AccountWelcomeScreen
    view={buildAccountWelcomeView(locale, payment, {
      status,
      renewalDate: state.renewalAt ?? null,
    })}
    labels={buildAccountWelcomeLabels(locale)}
  />
);
```

Keep every other statement in the page file — the `redirect`, the `status === "failed"` payment
read, the `getMembershipState` read, `dynamic` and `metadata` — exactly as they are.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/account-welcome-immersive.test.tsx
npm test -- tests/unit/account-welcome.test.ts
npm run typecheck
npm run lint
```

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/account/account-welcome-screen.tsx "app/(site)/[locale]/account/welcome/page.tsx" tests/unit/experience/account-welcome-immersive.test.tsx
git commit -m "feat(account): rebuild the welcome receipt on the immersive canvas"
```

---

## Wave acceptance

Run the full gate once every task above has landed:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

Then walk `/archive/[id]`, `/account/plan`, `/account/membership` and `/account/welcome` with
chrome-devtools against the local dev server (sign in with the demo learner at
`docs/qa/credentials.md`) and confirm, per the spec's acceptance rule: each page renders on the
immersive treatment, carries exactly one blue primary action where the design names one, and
composes only the shared primitives.

## Wave roadmap (Waves 3–5)

Each later wave gets its own plan document, written after its predecessor's green gate and browser
walk.

| Wave | Surfaces | Notes |
|---|---|---|
| 3 | `/archive` + tag/discipline variants, `/learning`, `/topics`, `/search`, `/library` | Browse family — dense hero band + filter bar + poster grid. `/library` is deferred here from spec §4.1, per §8.2. |
| 4 | `/community*`, `/scholars`, `/u/[id]`, `/sessions*`, `/inbox`, `/account/*` settings, `/scholar-verify`, `/feedback` | Detail, workbench, community and form shapes. |
| 5 | `/admin-console/*`, `/scholar-os/*`, `/studio/*`, `/owner/*`, staff `/auth/*` | Console — shells stay, inner presentations change. |

<!--
Source spec: docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
Guardrails: green gate after every wave; no new runtime dependency; no new token family; no
migrations; i18n parity en/bn in the same change; each task's ### Files list is the diff boundary.
-->

<!--
Wave-executor hand-off: run the 5 tasks above as one wave. All five are file-disjoint and can run in
parallel; no task depends on another, because the primitives and the AuthBackdrop they consume
already shipped in Wave 1.
-->
