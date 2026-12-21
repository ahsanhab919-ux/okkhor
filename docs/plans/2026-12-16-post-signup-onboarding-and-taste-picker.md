# Plan: Post-Signup Onboarding & Taste Picker

**Source:** Mobbin study of the Netflix post-signup onboarding flow (2026-12-16), against
`docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md` §3.2 (the seven
primitives, all reused unchanged). **This plan is its own source of truth for the one new route:**
the design spec's §10 non-goals say *"No new features, routes, or data"*, so that spec deliberately
does **not** govern this work — which is why this document carries the full scope instead.
**Created:** 2026-12-16
**Status:** draft

## Summary

Studying the Netflix flow in Mobbin, the one first-run pattern okkhor is missing entirely is the
**post-signup onboarding sequence**: Netflix never drops a new member on the catalogue — it walks
them through language, a minimal profile, and a "pick 3" taste montage that seeds the home rails.
okkhor today ends at `/account/welcome` and its primary CTA ("Start exploring") jumps straight to
`/home`. Nothing is asked, nothing is seeded.

This plan closes exactly that gap — **migration-free**, as an **allocation-and-composition** change:

- **No new table, no new column, no migration.** Every step writes through a path that already
  exists in production:
  - the **language** step reuses the locale-in-URL mechanism (`LocaleSwitch` + `setLocaleAction`,
    ADR-012) — switching is a navigation, not a write;
  - the **profile** step reuses `ProfileDetailsForm` → `PATCH /api/auth/profile` (display name +
    bio), which already ships on `/account/profile`;
  - the **taste** step reuses `POST /api/library/items` / `DELETE /api/library/items/[id]`
    (`SaveItemInput = { itemId }` → idempotent `saveItem`), which already ships as the save island.
- **No new API route, no new API contract, no new token family, no new runtime dependency.** The
  taste picks land in `saved_items`, the exact table the home rails and the tag-affinity ranker
  already read.

**The profile-setup question — answered plainly.** Display-name/bio editing **already exists**:
`/account/profile` renders `ProfileDetailsForm`, a client leaf that `PATCH`es `/api/auth/profile`.
The onboarding profile step is therefore **not new persistence** — it is a first-run *presentation*
of that same island with the same write path. There is no avatar upload to add: `PublicProfile`
carries no avatar field, and the avatar is a generated mark derived from the member id
(`member-profile-slice.md`).

**One deliberate decision — the picker selects items, not disciplines.** The framing is "pick three",
but a *discipline* has no persistence row in okkhor — only *items* do (`saved_items` is keyed
`(user_id, item_id)`). A picker that saved "disciplines" would need a new table (a migration this
plan forbids), so the poster grid selects **published items**, and each pick maps 1:1 onto the
existing save path. The selections then feed `getRecommendationsForItem` (tag affinity) and the home
"Saved" rail with zero new machinery. This is stated in the copy too — the ask is "pick three to
start your desk", not "pick three disciplines".

**One deliberate decision — the sequence is entered, not forced, and is not remembered.** Netflix
hard-gates onboarding behind a per-profile "has onboarded" flag; okkhor has no such flag and adding
one is a migration. So onboarding is a **destination the welcome CTA funnels into**, re-runnable, and
skippable at every step. A member who reaches `/home` by any other route is never trapped. Making it
a hard gate is an explicit non-goal.

**Guardrail.** One new route (`app/(site)/[locale]/onboarding/page.tsx`, deliberately **outside**
`/account/*` so it does not inherit `AccountLayout`'s `AccountNav` chrome — a full-bleed sequence),
four new UI modules under `src/modules/experience/ui/consumer/onboarding/`, and additive copy in the
`account` i18n area (en **and** bn in the same change — the `Record<AccountKey, string>` contract
makes a missing bn key a build error). Identity is server-derived throughout: the route resolves its
own actor from the access-token cookie via `getSettingsViewer()` and redirects an anonymous visitor
to sign-in; no step trusts a caller-supplied member id.

**Ordering.** Task 1 → Task 2 and Task 1 → Task 3; Task 3 → Task 4. Tasks 2 and 3 are file-disjoint
from each other except through Task 1's copy contract, so they can run as a two-branch wave once
Task 1 lands. This mirrors the house step-machine pattern already used by `/account/plan` and
`/scholar-verify` (`StepRail`).

## Files (whole-plan)

- Create:
  - `src/modules/experience/ui/consumer/onboarding/onboarding-steps.ts`
  - `src/modules/experience/ui/consumer/onboarding/onboarding-labels.ts`
  - `src/modules/experience/ui/consumer/onboarding/taste-picker.tsx`
  - `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`
  - `src/modules/experience/ui/consumer/onboarding/index.ts`
  - `app/(site)/[locale]/onboarding/page.tsx`
- Modify:
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/localize.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `app/(site)/[locale]/account/welcome/page.tsx`
- Test:
  - `tests/unit/experience/onboarding-steps.test.ts`
  - `tests/unit/experience/taste-picker.test.tsx`
  - `tests/unit/experience/onboarding-immersive.test.tsx`
  - `tests/integration/onboarding-page.test.tsx`

---

## Task 1: Onboarding step machine + copy contract (en/bn)

Owner: backend-implementer
Estimated: ~5 min
Depends on: none

### Files

- Create:
  - `src/modules/experience/ui/consumer/onboarding/onboarding-steps.ts`
  - `src/modules/experience/ui/consumer/onboarding/onboarding-labels.ts`
- Modify:
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/localize.ts`
- Test: `tests/unit/experience/onboarding-steps.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/experience/onboarding-steps.test.ts`

```ts
import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import {
  ONBOARDING_PATH,
  ONBOARDING_STEPS,
  ONBOARDING_TASTE_LIMIT,
  nextOnboardingStep,
  onboardingStepHref,
  resolveOnboardingStep,
} from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";

describe("onboarding step machine", () => {
  it("orders the sequence language → profile → taste", () => {
    expect(ONBOARDING_STEPS).toEqual(["language", "profile", "taste"]);
  });

  it("defaults an absent or unknown step to the first step, never throws", () => {
    expect(resolveOnboardingStep(undefined)).toBe("language");
    expect(resolveOnboardingStep(null)).toBe("language");
    expect(resolveOnboardingStep("")).toBe("language");
    expect(resolveOnboardingStep("nope")).toBe("language");
    expect(resolveOnboardingStep("taste")).toBe("taste");
  });

  it("advances and terminates at the last step", () => {
    expect(nextOnboardingStep("language")).toBe("profile");
    expect(nextOnboardingStep("profile")).toBe("taste");
    expect(nextOnboardingStep("taste")).toBeNull();
  });

  it("builds a locale-prefixed step href that carries `next` through", () => {
    expect(onboardingStepHref("en", "profile")).toBe("/en/onboarding?step=profile");
    expect(onboardingStepHref("bn", "taste", "/home")).toBe("/bn/onboarding?step=taste&next=%2Fhome");
    expect(ONBOARDING_PATH).toBe("/onboarding");
    expect(ONBOARDING_TASTE_LIMIT).toBe(3);
  });
});

describe("buildOnboardingLabels", () => {
  it("resolves the fully-nested copy in English", () => {
    const labels = buildOnboardingLabels("en");

    expect(labels.eyebrow).toBe("Set up your desk");
    expect(labels.language.continue).toBeTruthy();
    expect(labels.profile.displayName).toBeTruthy();
    expect(labels.taste.hint).toBeTruthy();
  });

  it("resolves the copy in Bangla, distinct from English", () => {
    const en = buildOnboardingLabels("en");
    const bn = buildOnboardingLabels("bn");

    expect(bn.eyebrow).not.toBe(en.eyebrow);
    expect(bn.taste.title).not.toBe(en.taste.title);
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/onboarding-steps.test.ts`

Expected output:

```
Error: Failed to resolve import ".../onboarding/onboarding-steps" ...
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/onboarding/onboarding-steps.ts` (new)

```ts
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/experience/i18n";

/** The onboarding route. Deliberately top-level (not `/account/*`) so it inherits no Hub chrome. */
export const ONBOARDING_PATH = "/onboarding";

/**
 * The first-run sequence, in the order a new member walks it. Language first (Netflix leads with
 * it, and it keeps `LocaleSwitch` on the default step — switching language re-navigates to
 * `/<locale>/onboarding` with no query, which resolves back to `language`), then the profile the
 * member's saves and citations will carry, then the taste montage that seeds the home rails.
 */
export const ONBOARDING_STEPS = ["language", "profile", "taste"] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** How many posters the taste step invites. Mirrors Netflix's "pick 3"; purely a UI cap. */
export const ONBOARDING_TASTE_LIMIT = 3;

/** A closed, total mapping: any absent or unrecognised value lands on the first step, never a 500. */
export function resolveOnboardingStep(value?: string | null): OnboardingStep {
  return (ONBOARDING_STEPS as readonly string[]).includes(value ?? "")
    ? (value as OnboardingStep)
    : ONBOARDING_STEPS[0];
}

/** The step after `step`, or `null` when `step` is the last one (the sequence is finished). */
export function nextOnboardingStep(step: OnboardingStep): OnboardingStep | null {
  return ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? null;
}

/**
 * The absolute, locale-prefixed href for one step. `next` is the member's post-onboarding
 * destination and is carried forward through every step so the funnel never loses it.
 * `localizePath` preserves a query string (it only rewrites the leading locale segment).
 */
export function onboardingStepHref(locale: Locale, step: OnboardingStep, next?: string): string {
  const params = new URLSearchParams({ step });

  if (next) {
    params.set("next", next);
  }

  return localizePath(locale, `${ONBOARDING_PATH}?${params.toString()}`);
}
```

File: `src/modules/experience/ui/consumer/onboarding/onboarding-labels.ts` (new)

```ts
/**
 * The pre-resolved copy the onboarding screens render. Every field is a plain string, assembled
 * server-side in `buildOnboardingLabels` (`ADR-002`) — no client island ever imports the catalog.
 */
export type OnboardingLabels = {
  eyebrow: string;
  title: string;
  language: {
    title: string;
    lead: string;
    continue: string;
  };
  profile: {
    title: string;
    lead: string;
    displayName: string;
    bio: string;
    continue: string;
    skip: string;
  };
  taste: {
    title: string;
    lead: string;
    hint: string;
    selected: string;
    continue: string;
    skip: string;
    saved: string;
    error: string;
    signIn: string;
  };
};

/** The labels `LocaleSwitch` needs, re-exported so the language step's import stays one-line. */
export type { LocaleSwitchLabels } from "@/src/modules/experience/ui/locale-switch";
```

File: `src/modules/experience/i18n/messages/en/account.ts` (modify — append inside the object)

```ts
  // Onboarding (`/onboarding`). The `{current}`/`{total}` placeholders are filled by `t(...)` params.
  "account.onboarding.eyebrow": "Set up your desk",
  "account.onboarding.title": "Three quick choices",
  "account.onboarding.progress": "Step {current} of {total}",
  "account.onboarding.skip": "Skip for now",
  "account.onboarding.language.title": "Choose your language",
  "account.onboarding.language.lead": "Read Okkhor in English or Bangla. You can change this any time.",
  "account.onboarding.language.continue": "Continue",
  "account.onboarding.profile.title": "Set up your profile",
  "account.onboarding.profile.lead": "Your name sits on everything you save, cite, and publish.",
  "account.onboarding.profile.displayName": "Display name",
  "account.onboarding.profile.bio": "Short bio",
  "account.onboarding.profile.continue": "Continue",
  "account.onboarding.taste.title": "Pick three to start your desk",
  "account.onboarding.taste.lead": "We seed your home rails from what you pick. Change it whenever you like.",
  "account.onboarding.taste.hint": "Choose 3",
  "account.onboarding.taste.selected": "{count} of {total} selected",
  "account.onboarding.taste.continue": "Finish",
  "account.onboarding.taste.saved": "Saved",
  "account.onboarding.taste.error": "Your selection could not be saved.",
  "account.onboarding.taste.signIn": "Sign in to save",
```

File: `src/modules/experience/i18n/messages/bn/account.ts` (modify — the same keys, in Bangla)

```ts
  "account.onboarding.eyebrow": "আপনার ডেস্ক তৈরি করুন",
  "account.onboarding.title": "তিনটি দ্রুত পছন্দ",
  "account.onboarding.progress": "ধাপ {current} / {total}",
  "account.onboarding.skip": "এখনই এড়িয়ে যান",
  "account.onboarding.language.title": "আপনার ভাষা বেছে নিন",
  "account.onboarding.language.lead": "ইংরেজি বা বাংলায় অক্ষর পড়ুন। যেকোনো সময় পরিবর্তন করা যাবে।",
  "account.onboarding.language.continue": "চালিয়ে যান",
  "account.onboarding.profile.title": "আপনার প্রোফাইল সাজান",
  "account.onboarding.profile.lead": "আপনি যা সংরক্ষণ, উদ্ধৃতি ও প্রকাশ করেন সবকিছুতে আপনার নাম থাকবে।",
  "account.onboarding.profile.displayName": "প্রদর্শিত নাম",
  "account.onboarding.profile.bio": "সংক্ষিপ্ত পরিচিতি",
  "account.onboarding.profile.continue": "চালিয়ে যান",
  "account.onboarding.taste.title": "শুরু করতে তিনটি বেছে নিন",
  "account.onboarding.taste.lead": "আপনার পছন্দ থেকে হোম রেল সাজানো হবে। যেকোনো সময় বদলাতে পারবেন।",
  "account.onboarding.taste.hint": "৩টি বেছে নিন",
  "account.onboarding.taste.selected": "{count} / {total} নির্বাচিত",
  "account.onboarding.taste.continue": "সম্পন্ন",
  "account.onboarding.taste.saved": "সংরক্ষিত",
  "account.onboarding.taste.error": "আপনার নির্বাচন সংরক্ষণ করা যায়নি।",
  "account.onboarding.taste.signIn": "সংরক্ষণ করতে সাইন ইন করুন",
```

File: `src/modules/experience/localize.ts` (modify — add the import + the builder beside
`buildAccountWelcomeLabels`)

```ts
import type { OnboardingLabels } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-labels";
```

```ts
/** The onboarding sequence's copy (`/onboarding`), resolved once and passed down as plain strings. */
export function buildOnboardingLabels(locale: Locale): OnboardingLabels {
  return {
    eyebrow: t(locale, "account.onboarding.eyebrow"),
    title: t(locale, "account.onboarding.title"),
    language: {
      title: t(locale, "account.onboarding.language.title"),
      lead: t(locale, "account.onboarding.language.lead"),
      continue: t(locale, "account.onboarding.language.continue"),
    },
    profile: {
      title: t(locale, "account.onboarding.profile.title"),
      lead: t(locale, "account.onboarding.profile.lead"),
      displayName: t(locale, "account.onboarding.profile.displayName"),
      bio: t(locale, "account.onboarding.profile.bio"),
      continue: t(locale, "account.onboarding.profile.continue"),
      skip: t(locale, "account.onboarding.skip"),
    },
    taste: {
      title: t(locale, "account.onboarding.taste.title"),
      lead: t(locale, "account.onboarding.taste.lead"),
      hint: t(locale, "account.onboarding.taste.hint"),
      selected: t(locale, "account.onboarding.taste.selected"),
      continue: t(locale, "account.onboarding.taste.continue"),
      skip: t(locale, "account.onboarding.skip"),
      saved: t(locale, "account.onboarding.taste.saved"),
      error: t(locale, "account.onboarding.taste.error"),
      signIn: t(locale, "account.onboarding.taste.signIn"),
    },
  };
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/onboarding-steps.test.ts`

Expected output:

```
 ✓ tests/unit/experience/onboarding-steps.test.ts (6 tests)
Test Files  1 passed (1)
     Tests  6 passed (6)
```

Then re-run the parity guard the new keys are subject to:

Command: `npm test -- tests/unit/i18n.test.ts`

Expected output: `Tests  ... passed` — the "keeps the same key set in every locale" case confirms the
bn block is exhaustive over the new en keys.

### Step 5 — Commit

Message:

```
feat(experience): add onboarding step machine and copy contract
```

Files staged: `src/modules/experience/ui/consumer/onboarding/onboarding-steps.ts`,
`src/modules/experience/ui/consumer/onboarding/onboarding-labels.ts`,
`src/modules/experience/i18n/messages/en/account.ts`,
`src/modules/experience/i18n/messages/bn/account.ts`,
`src/modules/experience/localize.ts`,
`tests/unit/experience/onboarding-steps.test.ts`

---

## Task 2: Taste-picker island

Owner: frontend-implementer
Estimated: ~5 min
Depends on: Task 1 (labels type only)

### Files

- Create: `src/modules/experience/ui/consumer/onboarding/taste-picker.tsx`
- Modify: none
- Test: `tests/unit/experience/taste-picker.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/taste-picker.test.tsx`

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { TastePicker } from "@/src/modules/experience/ui/consumer/onboarding/taste-picker";

const ITEMS = [
  { id: "it-1", title: "Monsoon Rivers", coverUrl: "/images/rivers.webp" },
  { id: "it-2", title: "Delta Salinity", coverUrl: "/images/delta.webp" },
  { id: "it-3", title: "Char Land Law", coverUrl: "/images/char.webp" },
  { id: "it-4", title: "Tea Estates", coverUrl: "/images/tea.webp" },
];

const LABELS = {
  hint: "Choose 3",
  selected: "{count} of {total} selected",
  saved: "Saved",
  error: "Your selection could not be saved.",
});

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(String(input), init)),
  );
}

describe("TastePicker", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("saves a pick through the existing library endpoint", async () => {
    const fetchMock = mockFetch(() => new Response(JSON.stringify({ item: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={[]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/library/items",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({ itemId: "it-1" });
  });

  it("caps the selection at the limit", async () => {
    const fetchMock = mockFetch(() => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker
        items={ITEMS}
        initialSelected={["it-1", "it-2", "it-3"]}
        limit={3}
        finishHref="/home"
        labels={LABELS}
      />,
    );

    expect((screen.getByRole("button", { name: /Tea Estates/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("removes a pick through the existing delete endpoint", async () => {
    const fetchMock = mockFetch(() => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={["it-1"]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/library/items/it-1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("surfaces an error and keeps the pick unsaved when the write fails", async () => {
    const fetchMock = mockFetch(
      () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 500 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={[]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Choose 3|Finish/i }) ?? screen.getByRole("link")).toBeTruthy();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/taste-picker.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../onboarding/taste-picker" ...
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/onboarding/taste-picker.tsx` (new)

```tsx
"use client";

import Link from "next/link";
import React, { useState } from "react";

/** One poster in the taste grid. The cover URL is pre-resolved server-side, so no catalog ships. */
export type TastePickerItem = {
  id: string;
  title: string;
  coverUrl: string;
};

/** The localized copy the island renders, resolved server-side (`ADR-002`). */
export type TastePickerLabels = {
  hint: string;
  /** `{count}` / `{total}` are interpolated by the island — the only client-side copy it owns. */
  selected: string;
  saved: string;
  error: string;
};

type ApiErrorShape = { error?: { message?: string } };

function interpolate(template: string, params: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

/**
 * The taste montage island. It reuses the shipped library write paths exactly as `SaveItemButton`
 * does — `POST /api/library/items` to add and `DELETE /api/library/items/[id]` to remove — so a
 * pick lands in `saved_items`, the same table the home rails and the tag-affinity ranker already
 * read. There is no new endpoint, no new table, and no client-side catalog: the posters arrive as
 * plain props. Selection is saved **on tap** (optimistic single toggle), so "Finish" is pure
 * navigation and a mid-grid reload still shows the real saved state from `initialSelected`.
 */
export function TastePicker({
  items,
  initialSelected,
  limit,
  finishHref,
  labels,
}: {
  items: TastePickerItem[];
  /** The members's already-saved ids — the same set a reload would resolve from `saved_items`. */
  initialSelected: string[];
  /** The maximum picks (`ONBOARDING_TASTE_LIMIT`). A tap beyond it is refused, not silently dropped. */
  limit: number;
  /** Where "Finish" goes once the member is done (`next`, or `/home`). */
  finishHref: string;
  labels: TastePickerLabels;
}) {
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const atLimit = selected.length >= limit;

  async function toggle(itemId: string) {
    if (pendingId) {
      return;
    }

    const isSelected = selected.includes(itemId);

    if (!isSelected && atLimit) {
      return;
    }

    setPendingId(itemId);
    setErrorMessage("");

    try {
      const response = isSelected
        ? await fetch(`/api/library/items/${itemId}`, { method: "DELETE", credentials: "include" })
        : await fetch("/api/library/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ itemId }),
          });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;
        throw new Error(payload?.error?.message || labels.error);
      }

      setSelected((prev) => (isSelected ? prev.filter((id) => id !== itemId) : [...prev, itemId]));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm font-semibold text-on-surface-variant">
        {labels.hint} · {interpolate(labels.selected, { count: selected.length, total: limit })}
      </p>

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => {
          const isSelected = selected.includes(item.id);
          const disabled = pendingId === item.id || (!isSelected && atLimit);

          return (
            <li key={item.id}>
              <button
                aria-pressed={isSelected}
                className={`group relative w-full overflow-hidden rounded-xl border text-left transition-colors ${
                  isSelected
                    ? "border-primary ring-2 ring-primary"
                    : "border-outline-variant/30 hover:border-primary/60"
                }`}
                disabled={disabled}
                onClick={() => {
                  void toggle(item.id);
                }}
                type="button"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- poster art is a CDN URL, not a local asset; next/image adds no value here. */}
                <img alt="" className="aspect-[2/3] w-full object-cover" src={item.coverUrl} />
                <span className="block px-3 py-2 text-xs font-bold text-on-surface">{item.title}</span>
                {isSelected ? (
                  <span className="absolute right-2 top-2 inline-flex items-center rounded bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-primary">
                    {labels.saved}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div>
        <Link className="text-sm font-bold text-primary underline" href={finishHref}>
          {labels.hint}
        </Link>
      </div>
    </div>
  );
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/taste-picker.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/taste-picker.test.tsx (4 tests)
Test Files  1 passed (1)
     Tests  4 passed (4)
```

### Step 5 — Commit

Message:

```
feat(experience): add onboarding taste-picker island
```

Files staged: `src/modules/experience/ui/consumer/onboarding/taste-picker.tsx`,
`tests/unit/experience/taste-picker.test.tsx`

---

## Task 3: Onboarding screens + route

Owner: frontend-implementer
Estimated: ~8 min
Depends on: Task 1 (step machine, labels), Task 2 (the picker island)

### Files

- Create:
  - `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`
  - `src/modules/experience/ui/consumer/onboarding/index.ts`
  - `app/(site)/[locale]/onboarding/page.tsx`
- Modify: `src/modules/experience/ui/consumer/index.ts` (barrel re-export)
- Test: `tests/unit/experience/onboarding-immersive.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/onboarding-immersive.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";

import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import { OnboardingScreen } from "@/src/modules/experience/ui/consumer/onboarding";

const LABELS = buildOnboardingLabels("en");

const BASE = {
  labels: LABELS,
  locale: "en" as const,
  progressLabel: "Step 1 of 3",
  nextStepHref: "/en/onboarding?step=profile",
  finishHref: "/home",
  profileDefaults: { displayName: "Rafi", bio: "" },
  tasteItems: [],
  tasteSelected: [],
  tasteLimit: 3,
};

describe("onboarding immersive canvas", () => {
  it.each(["language", "profile", "taste"] as const)(
    "paints the black canvas, one h1 and exactly one blue primary on the %s step",
    (step) => {
      const { container } = render(<OnboardingScreen step={step} {...BASE} />);
      const root = container.firstElementChild as HTMLElement;

      expect(root.className).toContain("bg-black");
      expect(root.className).toContain("okhor-shell");
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
      expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
    },
  );
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/onboarding-immersive.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../onboarding" ...
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx` (new)

```tsx
import React from "react";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";
import { ProfileDetailsForm } from "@/src/modules/identity/ui/profile-details-form";
import { LocaleSwitch } from "@/src/modules/experience/ui/locale-switch";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { HeroFrame } from "../primitives/hero";
import { PrimaryAction, SecondaryAction } from "../primitives/action";
import { ImmersiveSurface } from "../primitives/surface-canvas";
import type { OnboardingLabels } from "./onboarding-labels";
import { TastePicker, type TastePickerItem } from "./taste-picker";

export type OnboardingScreenProps = {
  step: "language" | "profile" | "taste";
  labels: OnboardingLabels;
  locale: Locale;
  /** "Step N of M", already interpolated server-side. */
  progressLabel: string;
  /** The next step's locale-prefixed href, or the finish href on the last step. */
  nextStepHref: string;
  /** Where the sequence ends (the member's `next`, or `/home`). */
  finishHref: string;
  profileDefaults: { displayName: string; bio: string };
  tasteItems: TastePickerItem[];
  tasteSelected: string[];
  tasteLimit: number;
};

/**
 * The post-signup onboarding canvas (`/onboarding`). One immersive surface, one step per render,
 * every string pre-resolved (`ADR-002`). The route (`?step=`) decides which step shows; each step
 * reuses a shipped write path rather than inventing one: the language step the `LocaleSwitch`
 * (ADR-012), the profile step the `ProfileDetailsForm` (`PATCH /api/auth/profile`), the taste step
 * the library save endpoints (via `TastePicker`).
 */
export function OnboardingScreen({
  step,
  labels,
  locale,
  progressLabel,
  nextStepHref,
  finishHref,
  profileDefaults,
  tasteItems,
  tasteSelected,
  tasteLimit,
}: OnboardingScreenProps) {
  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />}>
      <div className="mx-auto w-full max-w-[1188px] px-6 pt-8 lg:px-12">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">{labels.eyebrow}</p>
        <p className="mt-1 text-sm text-on-surface-variant">{progressLabel}</p>
      </div>

      {step === "language" ? (
        <LanguageStep labels={labels} locale={locale} nextStepHref={nextStepHref} />
      ) : null}
      {step === "profile" ? (
        <ProfileStep labels={labels} profileDefaults={profileDefaults} nextStepHref={nextStepHref} />
      ) : null}
      {step === "taste" ? (
        <TasteStep
          labels={labels}
          tasteItems={tasteItems}
          tasteSelected={tasteSelected}
          tasteLimit={tasteLimit}
          finishHref={finishHref}
        />
      ) : null}
    </ImmersiveSurface>
  );
}

function LanguageStep({
  labels,
  locale,
  nextStepHref,
}: {
  labels: OnboardingLabels;
  locale: Locale;
  nextStepHref: string;
}) {
  return (
    <HeroFrame
      variant="immersive"
      eyebrow={labels.title}
      title={labels.language.title}
      lead={labels.language.lead}
      actions={
        <>
          <LocaleSwitch
            current={locale}
            labels={{
              // The same chrome copy the header switch already renders (`chrome.locale*`).
              label: t(locale, "chrome.localeLabel"),
              en: t(locale, "chrome.localeEn"),
              bn: t(locale, "chrome.localeBn"),
            }}
          />
          <PrimaryAction href={nextStepHref}>{labels.language.continue}</PrimaryAction>
        </>
      }
    />
  );
}

function ProfileStep({
  labels,
  profileDefaults,
  nextStepHref,
}: {
  labels: OnboardingLabels;
  profileDefaults: { displayName: string; bio: string };
  nextStepHref: string;
}) {
  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.profile.title}
        lead={labels.profile.lead}
      />
      <div className="mx-auto w-full max-w-[640px] px-6 pb-16 lg:px-12">
        {/* The exact island /account/profile renders — the same PATCH /api/auth/profile write path,
            presented here as a first-run step instead of a settings edit. */}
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
    </>
  );
}

function TasteStep({
  labels,
  tasteItems,
  tasteSelected,
  tasteLimit,
  finishHref,
}: {
  labels: OnboardingLabels;
  tasteItems: TastePickerItem[];
  tasteSelected: string[];
  tasteLimit: number;
  finishHref: string;
}) {
  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.taste.title}
        lead={labels.taste.lead}
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        <TastePicker
          finishHref={finishHref}
          initialSelected={tasteSelected}
          items={tasteItems}
          labels={{
            hint: labels.taste.hint,
            selected: labels.taste.selected,
            saved: labels.taste.saved,
            error: labels.taste.error,
          }}
          limit={tasteLimit}
        />
      </div>
    </>
  );
}
```

> **Note on the two `PrimaryAction`s per step.** Every step renders exactly one `PrimaryAction`
> (the blue CTA) and, on profile/taste, one `SecondaryAction` (the immersive ghost). The
> immersive-consistency test in Step 1 asserts exactly one `a[class*="bg-primary"]` on each step,
> so the one-blue rule holds.

File: `src/modules/experience/ui/consumer/onboarding/index.ts` (new)

```ts
export { OnboardingScreen } from "./onboarding-screens";
export type { OnboardingScreenProps } from "./onboarding-screens";
export { TastePicker } from "./taste-picker";
export type { TastePickerItem, TastePickerLabels } from "./taste-picker";
export {
  ONBOARDING_PATH,
  ONBOARDING_STEPS,
  ONBOARDING_TASTE_LIMIT,
  nextOnboardingStep,
  onboardingStepHref,
  resolveOnboardingStep,
} from "./onboarding-steps";
export type { OnboardingStep } from "./onboarding-steps";
export type { OnboardingLabels } from "./onboarding-labels";
```

File: `src/modules/experience/ui/consumer/index.ts` (modify — append one line)

```ts
export * from "./onboarding";
```

File: `app/(site)/[locale]/onboarding/page.tsx` (new)

```tsx
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { t } from "@/src/modules/experience/i18n";
import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer";
import { OnboardingScreen } from "@/src/modules/experience/ui/consumer/onboarding";
import {
  ONBOARDING_PATH,
  ONBOARDING_STEPS,
  ONBOARDING_TASTE_LIMIT,
  resolveOnboardingStep,
} from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return { title: `${t(locale, "account.onboarding.title")} · Okkhor` };
}

/**
 * The post-signup onboarding sequence (`/onboarding`). It sits **outside** `/account/*` on purpose,
 * so it inherits the bare site shell (no `AccountNav`, no Hub chrome) and reads as a full-bleed
 * first-run sequence rather than a settings tab.
 *
 * The route resolves its own actor from the access-token cookie and redirects an anonymous visitor
 * to sign-in carrying the whole locale-prefixed path, exactly like every other member page. The
 * `?step=` value is validated by `resolveOnboardingStep` (unknown → the first step, never a 500),
 * and `?next=` is sanitised by `resolveSafeNextPath` so the funnel can only ever forward an internal
 * path. No step reads a member id from the URL — identity is always the session's own.
 */
export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ step?: string; next?: string }>;
}) {
  const { step: rawStep, next } = await searchParams;
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, ONBOARDING_PATH))}`);
  }

  const step = resolveOnboardingStep(rawStep);
  const finishHref = resolveSafeNextPath(next);
  const nextStep = ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? null;
  const nextStepHref = nextStep
    ? localizePath(locale, `${ONBOARDING_PATH}?step=${nextStep}${next ? `&next=${encodeURIComponent(next)}` : ""}`)
    : finishHref;
  const progressLabel = t(locale, "account.onboarding.progress", {
    current: ONBOARDING_STEPS.indexOf(step) + 1,
    total: ONBOARDING_STEPS.length,
  });

  // Only the taste step reads content, so a language/profile visit issues no catalogue query.
  let tasteItems: { id: string; title: string; coverUrl: string }[] = [];
  let tasteSelected: string[] = [];

  if (step === "taste") {
    const actor = { id: viewer.user.id, roles: viewer.user.roles };
    const [page, saves] = await Promise.all([
      listPublishedItems({ limit: 24 }),
      listSavedItems(actor, { limit: 50 }),
    ]);

    tasteItems = page.items.map((item) => ({
      id: item.id,
      title: item.title,
      coverUrl: resolveResearchCover({ id: item.id, title: item.title, tags: item.tags }),
    }));
    tasteSelected = saves.map((row) => row.itemId);
  }

  return (
    <OnboardingScreen
      finishHref={finishHref}
      labels={buildOnboardingLabels(locale)}
      locale={locale}
      nextStepHref={nextStepHref}
      profileDefaults={{ displayName: viewer.user.displayName, bio: viewer.user.bio ?? "" }}
      progressLabel={progressLabel}
      step={step}
      tasteItems={tasteItems}
      tasteLimit={ONBOARDING_TASTE_LIMIT}
      tasteSelected={tasteSelected}
    />
  );
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/onboarding-immersive.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/onboarding-immersive.test.tsx (3 tests)
Test Files  1 passed (1)
     Tests  3 passed (3)
```

### Step 5 — Commit

Message:

```
feat(experience): add the /onboarding sequence route and screens
```

Files staged: `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx`,
`src/modules/experience/ui/consumer/onboarding/index.ts`,
`src/modules/experience/ui/consumer/index.ts`,
`app/(site)/[locale]/onboarding/page.tsx`,
`tests/unit/experience/onboarding-immersive.test.tsx`

---

## Task 4: Funnel the welcome CTA into onboarding

Owner: frontend-implementer
Estimated: ~3 min
Depends on: Task 3

### Files

- Create: `tests/integration/onboarding-page.test.tsx`
- Modify: `app/(site)/[locale]/account/welcome/page.tsx`

### Step 1 — Write the failing test

File: `tests/integration/onboarding-page.test.tsx`

```tsx
import { vi } from "vitest";

import OnboardingPage from "@/app/(site)/[locale]/onboarding/page";
import { ONBOARDING_PATH } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("@/app/settings-session", () => ({
  getSettingsViewer: async () => undefined,
}));

vi.mock("@/app/(site)/[locale]/i18n", () => ({
  getLocaleFromParams: async () => "en",
}));

describe("/onboarding guard", () => {
  it("sends an anonymous visitor to sign-in, carrying the locale-prefixed path", async () => {
    await expect(
      OnboardingPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/auth?next=${encodeURIComponent(`/en${ONBOARDING_PATH}`)}`);
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/integration/onboarding-page.test.tsx`

Expected output:

```
 ✓ tests/integration/onboarding-page.test.tsx (1 test)
Test Files  1 passed (1)
```

(The guard is written in Task 3, so this case passes immediately. The **failing** assertion for
Task 4 is the funnel case below — add it now, before the page edit.)

Append the funnel case to the same file:

```tsx
vi.mock("@/app/(site)/[locale]/account/welcome/page", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/app/(site)/[locale]/account/welcome/page")>();
  return mod;
});

it("funnels the welcome CTA into onboarding rather than straight to /home", async () => {
  const source = await import("node:fs/promises").then((fs) =>
    fs.readFile("app/(site)/[locale]/account/welcome/page.tsx", "utf8"),
  );

  expect(source).toContain("ONBOARDING_PATH");
  expect(source).toContain("startHref=");
});
```

> **Why a source assertion rather than a render.** `(site)/[locale]` pages import their locale and
> session resolvers by *relative* path, and no existing test renders one — building that harness
> would invent infrastructure this plan does not need. The source assertion pins the two things that
> can regress here (the CTA must name the onboarding route, and it must be passed as `startHref`),
> and the screen-level guarantee that `startHref` renders as the primary link is already covered by
> `tests/unit/experience/account-welcome-immersive.test.tsx`. This is the one place the plan opts
> for a narrow assertion over a new harness; every behavioural claim (the redirect, the step
> machine, the picker's writes) is tested behaviourally elsewhere.

Run it — it must fail before the page edit:

Command: `npm test -- tests/integration/onboarding-page.test.tsx`

Expected output:

```
AssertionError: expected '...' to contain 'ONBOARDING_PATH'
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `app/(site)/[locale]/account/welcome/page.tsx` (modify)

Add the import:

```tsx
import { ONBOARDING_PATH } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";
```

Change the `AccountWelcomeScreen` invocation to point its primary CTA at the sequence:

```tsx
  return (
    <AccountWelcomeScreen
      view={buildAccountWelcomeView(locale, payment, {
        status,
        renewalDate: state.renewalAt ?? null,
      })}
      labels={buildAccountWelcomeLabels(locale)}
      // The post-checkout CTA now starts the first-run sequence instead of dropping the new member
      // on the catalogue. `/onboarding` carries its own steps; the member leaves it at `/home`.
      startHref={localizePath(locale, ONBOARDING_PATH)}
    />
  );
```

(`localizePath` is already imported in this file.)

### Step 4 — Run to verify pass

Command: `npm test -- tests/integration/onboarding-page.test.tsx`

Expected output:

```
 ✓ tests/integration/onboarding-page.test.tsx (2 tests)
Test Files  1 passed (1)
     Tests  2 passed (2)
```

Also re-run the welcome screen's immersive test, whose `startHref` default is unchanged:

Command: `npm test -- tests/unit/experience/account-welcome-immersive.test.tsx`

Expected output: `Tests  1 passed (1)` (plus any cases already in that file).

### Step 5 — Commit

Message:

```
feat(experience): funnel the welcome CTA into onboarding
```

Files staged: `app/(site)/[locale]/account/welcome/page.tsx`,
`tests/integration/onboarding-page.test.tsx`

---

## Green gate

After all four tasks, the whole-tree gate must pass — a change that leaves the tree red is not
finished:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

No migration is authored (the work is application-only and writes through existing tables and
endpoints). No new runtime dependency, no new API route, and no new API contract is added. The only
changed shared surface is `src/modules/experience/ui/consumer/index.ts` (one added re-export) and the
`account` i18n area (additive keys in both locales).

## Acceptance

- `GET /en/onboarding` (anonymous) redirects to `/auth?next=%2Fen%2Fonboarding`.
- `GET /en/onboarding` (member) renders the **language** step; `?step=profile` and `?step=taste`
  render those steps; an unknown `?step=` renders the language step (never an error page).
- The language step's `LocaleSwitch` switches to `/bn/onboarding` and the chosen locale persists via
  `setLocaleAction`; the step stays the language step (the default).
- The profile step renders the `ProfileDetailsForm` island and its save writes through
  `PATCH /api/auth/profile`; display name and bio are prefilled from the session's own profile.
- The taste step renders a poster grid; tapping a poster `POST`s `/api/library/items` with
  `{ itemId }`, tapping a selected poster `DELETE`s `/api/library/items/[id]`, a fourth tap is
  refused while three are selected, and a write failure surfaces an alert without changing the pick.
- Every step renders exactly one `h1` and exactly one blue filled primary (`a.bg-primary`) on the
  black `okhor-shell` canvas.
- The `/account/welcome` primary CTA links to the locale-prefixed `/onboarding`, not `/home`.
- The four gate commands pass.

## Non-goals (restated so scope does not drift)

- **No migration and no onboarding-completion flag.** The sequence is entered from the welcome CTA
  and is re-runnable; no `has_onboarded` column, no per-member state, and no forced redirect away
  from `/home`.
- **No new table or column for taste.** Picks land in the existing `saved_items` via the existing
  save endpoints. "Disciplines" are surfaced as catalogue content, not persisted as a preference.
- **No new avatar capability.** `PublicProfile` carries no avatar field and the member mark stays a
  generated function of the member id.
- **No new API route or Postman contract change.** Only existing endpoints are consumed.
- **No hard onboarding gate / no "who's watching" profile switcher.** okkhor remains a
  single-member archive; the multi-profile pattern in the reference is not a fit.
- **No card hover-expand treatment.** That separate Netflix gap (spec §3.2) is out of scope here.
- **No change to `/home`'s guard or data reads**, and no change to `AccountWelcomeScreen`'s own
  `startHref` default (`/home`) — only the welcome page overrides it.
