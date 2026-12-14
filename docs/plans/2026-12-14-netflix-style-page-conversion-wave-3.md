# Plan: Netflix-style Page Conversion — Wave 3 (Browse family)

**Source:** docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
**Created:** 2026-12-14
**Status:** draft

## Summary

Wave 1 landed the seven shared primitives; Wave 2 rebuilt the immersive tail. Wave 3 rebuilds the
**Browse family** named by the spec's §8 wave roadmap and §6.1 family table: `/archive` with its
tag/discipline variants, `/library`, `/learning` with `/learning/[level]`, `/topics` with
`/topics/community`, and `/search`.

Four of the five surfaces are **dense** — they keep `app/theme.css` exactly as it is and adopt the
Netflix *structure* (§3.1, §6): a compressed hero band from the shared `HeroFrame` in place of each
page's ad-hoc header, content-shaping preserved, one blue primary at most. `/library` is the one
**immersive** surface in this wave (spec §4.1), so it takes the literal black-and-blue canvas already
proven on `/auth`, `/`, `/home`, and the Wave-2 tail.

Presentation only: no route, data, service, gating, dependency or migration change. Every island
keeps its fetch, state machine, handler, aria role and link targets; only the hero band, the surface
tones and the primitive composition change. `/topics` and `/topics/community` have no island — the
two page files are the whole diff.

The plan resolves five questions the reconnaissance raised:

1. **The dense hero needs an eyebrow, which one island does not yet carry.** `HeroFrame` renders
   `eyebrow` + one `h1` + one supporting line. Three surfaces already resolve an eyebrow
   (`marketing.learning.eyebrow` = "Learning Path", `marketing.topics.eyebrow` = "Discovery",
   `marketing.topics.communityEyebrow` = "Community"), so their pages are untouched. `WatchScreen`
   and `SearchScreen` carry only `title`/`lead`, so their label types gain an `eyebrow` field fed
   from keys that already exist in **both** locales — `content.hero.eyebrow` ("Discovery Engine")
   for the archive index and `layout.search.eyebrow` ("DISCOVERY") for search. **No new i18n key is
   introduced anywhere in this wave**, so `tests/unit/i18n.test.ts` stays green untouched.
2. **Two `h1`s are not possible.** Every surface here already renders exactly one `h1`; the dense
   rebuild swaps that `h1`'s ad-hoc `<header>` (or gradient `<section>`) for `HeroFrame`, which by
   contract renders exactly one `h1`. `/library`'s in-island `h1` moves into `HeroFrame
   variant="immersive"`; its breadcrumb `<nav>` is dropped with it (Netflix title surfaces carry no
   breadcrumb), so the three `crumb*` label fields come out of `LibraryScreenLabels` and its
   `buildLabels`.
3. **One blue primary, per branch.** `/archive`'s filtered-empty branch already carries a filled
   `bg-primary` "Show Full Archive" link and its results view carries a filled "Load more"; those are
   pre-existing and stay. The dense hero itself adds **no** filled action, so the compact-band
   branches never gain a second blue primary. `/library` is a read-only list and carries **zero**
   filled primaries — the spec's rule is "exactly one blue primary", and a read surface with no CTA
   satisfies it; every affordance there is a link.
4. **The learning hero's unit count must keep its markup.** `tests/integration/learning-page.test.tsx`
   reads `getByText("Published units").parentElement.querySelector("strong")`. The count box moves
   into `HeroFrame`'s `actions` slot as the same `span > strong + span` nesting, so the assertion
   survives.
5. **`/library` stays card-based, no poster tiles.** The library repository returns text saves (title,
   Bangla summary, tags, source language) — there is no poster per save to fake. The immersive hero's
   `backdrop` is the shared `AuthBackdrop` cover wall, which is what makes the surface poster-led;
   the saved items stay the existing text cards, retoned for the black canvas.

Two contracts must survive untouched:

- `tests/integration/watch-catalog-page.test.tsx` — the catalog still heads with one level-1 heading
  reading `Watch`, still shows no `EPISODE` wording, still renders the `New Releases` and
  `Continue Watching` rails, and still shows `Nothing published yet` on an empty catalogue.
- `tests/integration/library-pages.test.tsx` — the library still heads with `My Library`, still links
  `Read the summary` to `/content/a`, and still shows `Nothing saved yet` when empty.

Waves 4–5 are sequenced after this wave's green gate and browser walk; see *Wave roadmap* at the end.

## Files

**Create**
- `tests/unit/experience/watch-catalog-dense.test.tsx`
- `tests/unit/experience/library-immersive.test.tsx`
- `tests/unit/experience/learning-path-dense.test.tsx`
- `tests/unit/experience/search-dense.test.tsx`

**Modify**
- `src/modules/experience/ui/consumer/watch-screen.tsx`
- `app/(site)/[locale]/archive/archive-content.tsx`
- `src/modules/experience/ui/consumer/library/library-screen.tsx`
- `app/(site)/[locale]/library/page.tsx`
- `src/modules/experience/ui/consumer/learning/learning-path-screen.tsx`
- `app/(site)/[locale]/topics/page.tsx`
- `app/(site)/[locale]/topics/community/page.tsx`
- `src/modules/experience/ui/consumer/search/search-screen.tsx`
- `app/(site)/[locale]/search/page.tsx`
- `tests/integration/watch-catalog-page.test.tsx`
- `tests/integration/topic-browse-pages.test.tsx`

**Test** — every created/modified file above is exercised by the gate commands
`npm run typecheck`, `npm run lint`, `npm test`, `npm run docs:check`.

---

## Task 1: Band the archive catalogue with the shared dense hero

Owner: frontend-implementer
Estimated: ~8 min

### Files
- Modify: `src/modules/experience/ui/consumer/watch-screen.tsx`
- Modify: `app/(site)/[locale]/archive/archive-content.tsx`
- Modify: `tests/integration/watch-catalog-page.test.tsx`
- Create: `tests/unit/experience/watch-catalog-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/watch-catalog-dense.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const ITEMS = [
  {
    id: "item-1",
    title: "Abrupt weakening of deep Atlantic circulation",
    abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
    summaryBn: "উত্তর আটলান্টিকের কোরগুলো AMOC-এর দুর্বলতা দেখায়।",
    tags: ["oceanography", "climate"],
    sourceLanguage: "en",
    authorName: "Okkhor Editorial Fellow",
    publishedAt: "2026-03-12T00:00:00.000Z",
  },
];

const LABELS = {
  eyebrow: "Discovery Engine",
  title: "Watch",
  lead: "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page.",
};

describe("watch catalog dense head", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders the shared dense hero band instead of an ad-hoc header", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <WatchScreen items={ITEMS} labels={LABELS} initialSavedIds={[]} isAuthenticated={false} />
      </ScholarOsChromeProvider>,
    );

    expect(screen.getByText("Discovery Engine")).toBeInTheDocument();

    const headlines = screen.getAllByRole("heading", { level: 1 });
    expect(headlines).toHaveLength(1);
    expect(headlines[0]).toHaveTextContent("Watch");

    const hero = headlines[0].closest("section");
    expect(hero?.className).toContain("border-b");
    expect(container.querySelector("section.border-b")).not.toBeNull();
  });
});
```

Why: it pins the dense treatment — an eyebrow line, exactly one level-1 headline, and a hero region
that carries the shared band edge (`border-b`) rather than the island's ad-hoc `<header>`.

Also modify `tests/integration/watch-catalog-page.test.tsx` so the existing contract compiles against
the widened label type — add the eyebrow to its fixture:

```tsx
const LABELS = {
  eyebrow: "Discovery Engine",
  title: "Watch",
  lead: "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page. Free to watch without signing in.",
};
```

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/watch-catalog-dense.test.tsx
```

Expected: fails at the first assertion — `Unable to find an element with the text: Discovery Engine`.
The catalogue still renders `pageHeader` as `<header className="space-y-2">` with no eyebrow, and the
`h1`'s nearest `section` is `null` (the header hangs directly off `main`).

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/watch-screen.tsx`:

1. Add the primitive import beside the existing `./cover-art` import:
   ```ts
   import { HeroFrame } from "./primitives";
   ```
2. Widen the catalogue label type (line 149) with the eyebrow the hero band needs:
   ```ts
   export type WatchCatalogueLabels = {
     eyebrow: string;
     title: string;
     lead: string;
   };
   ```
3. Replace the ad-hoc header (line 957) with the shared dense band — `HeroFrame`'s default variant
   is `dense`, so no variant prop is needed:
   ```tsx
   const pageHeader = <HeroFrame eyebrow={labels.eyebrow} title={pageTitle} lead={labels.lead} />;
   ```
   `pageTitle` (the filter/query-aware title) and `labels.lead` feed the same two slots they did
   before, so the filtered views keep their derived headings and the page keeps exactly one `h1`.
   Both empty-state early returns and the main return keep consuming `{pageHeader}` unchanged.

In `app/(site)/[locale]/archive/archive-content.tsx`:

4. Feed the new field from the archive index eyebrow key (`content.hero.eyebrow`), which already
   exists in `en` and `bn`:
   ```tsx
   <WatchScreen
     labels={{
       eyebrow: t(locale, "content.hero.eyebrow"),
       title: t(locale, "content.catalogue.title"),
       lead: t(locale, "content.catalogue.lead"),
     }}
   ```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/watch-catalog-dense.test.tsx
npm test -- tests/integration/watch-catalog-page.test.tsx
npm run typecheck
```

Expected:
```
✓ watch catalog dense head > renders the shared dense hero band instead of an ad-hoc header
Tests  1 passed
```
and the existing catalogue contract (4 tests) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/watch-screen.tsx app/\(site\)/\[locale\]/archive/archive-content.tsx tests/unit/experience/watch-catalog-dense.test.tsx tests/integration/watch-catalog-page.test.tsx
git commit -m "feat(archive): band the watch catalogue with the dense hero"
```

---

## Task 2: Rebuild the library on the immersive canvas

Owner: frontend-implementer
Estimated: ~10 min

### Files
- Modify: `src/modules/experience/ui/consumer/library/library-screen.tsx`
- Modify: `app/(site)/[locale]/library/page.tsx`
- Create: `tests/unit/experience/library-immersive.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/library-immersive.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  LibraryScreen,
  type LibraryScreenLabels,
} from "@/src/modules/experience/ui/consumer/library/library-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: LibraryScreenLabels = {
  eyebrow: "YOUR READING LIST",
  title: "My Library",
  lead: "Everything you saved, newest first.",
  count: "1 saved item",
  emptyLead: "Nothing saved yet. Browse the",
  emptyLink: "research archive",
  emptyTrail: "and tap Save on anything you want to read again.",
  badge: "Saved",
  savedOn: "Saved {date}",
  readSummary: "Read the summary",
  remove: "Remove",
  removing: "Removing...",
  removeError: "The request could not be completed.",
};

const ENTRIES = [
  {
    item: {
      id: "a",
      title: "Sediment cores reveal rapid shifts",
      summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
      sourceLanguage: "en",
      tags: ["climate"],
    },
    savedAt: "2026-02-10T00:00:00.000Z",
  },
];

describe("library immersive head", () => {
  it("paints the black canvas, one h1, and keeps the saved-item link", () => {
    const { container } = render(<LibraryScreen entries={ENTRIES} labels={LABELS} />);

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("My Library");
    expect(container.querySelector('a[href="/content/a"]')).not.toBeNull();
  });
});
```

Why: it pins the immersive treatment — the literal black canvas with the locally overridden blue,
exactly one level-1 headline, and the saved-item link preserved.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/library-immersive.test.tsx
```

Expected: fails to compile/render at the first assertion — `LibraryScreenLabels` has no `eyebrow`
field yet, and `root.className` is `space-y-6` (the current light `div`), which carries neither
`bg-black` nor `okhor-shell`.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/library/library-screen.tsx`:

1. Add the canvas + primitive imports:
   ```ts
   import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

   import { HeroFrame, ImmersiveSurface } from "../primitives";
   ```
2. Swap the breadcrumb labels for the hero eyebrow in `LibraryScreenLabels` (lines 26–42):
   ```ts
   export type LibraryScreenLabels = {
     eyebrow: string;
     title: string;
     lead: string;
     count: string;
     emptyLead: string;
     emptyLink: string;
     emptyTrail: string;
     badge: string;
     savedOn: string;
     readSummary: string;
     remove: string;
     removing: string;
     removeError: string;
   };
   ```
3. Retone the saved card for the black canvas — the article edge, the tag chip tone and the footer
   rule move from the Okkhor token surfaces to the canvas idiom (spec §5):
   ```tsx
   <article className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-5 transition-colors hover:border-white/25">
   ```
   ```tsx
   <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-semibold text-on-surface-variant" key={tag}>
   ```
   ```tsx
   <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
   ```
   ```tsx
   <span className="text-[11px] text-white/55">
   ```
   The kind badge, the title link, the Bangla summary and the `Read the summary` / remove actions are
   unchanged.
4. Replace the screen body (lines 168–203): wrap the tree in the canvas, replace the gradient hero
   with the immersive `HeroFrame` (the count chip rides in its `actions` slot), drop the breadcrumb
   `<nav>`, and retone the empty state:
   ```tsx
   return (
     <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
       <HeroFrame
         variant="immersive"
         eyebrow={labels.eyebrow}
         title={labels.title}
         lead={labels.lead}
         actions={
           entries.length > 0 ? (
             <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold text-white/80">
               {labels.count}
             </span>
           ) : undefined
         }
       />
       <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
         {entries.length === 0 ? (
           <p className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-on-surface-variant">
             {labels.emptyLead}{" "}
             <Link className="font-bold text-primary hover:underline" href="/archive">
               {labels.emptyLink}
             </Link>{" "}
             {labels.emptyTrail}
           </p>
         ) : (
           <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
             {entries.map((entry) => (
               <LibraryCard entry={entry} key={entry.item.id} labels={labels} />
             ))}
           </div>
         )}
       </div>
     </ImmersiveSurface>
   );
   ```
   The negative margins let the black canvas reach the shell's content gutters, exactly as the
   Wave-2 immersive islands do.

In `app/(site)/[locale]/library/page.tsx`:

5. Replace the three breadcrumb fields with the eyebrow in `buildLabels` (lines 22–40), feeding it
   from the layout eyebrow key that already exists in both locales:
   ```ts
   function buildLabels(locale: Locale, count: number): LibraryScreenLabels {
     return {
       eyebrow: t(locale, "layout.library.eyebrow"),
       title: t(locale, "library.hero.title"),
       lead: t(locale, "library.hero.lead"),
       count: t(locale, count === 1 ? "library.hero.count.one" : "library.hero.count.other", { count }),
       emptyLead: t(locale, "library.list.emptyLead"),
       emptyLink: t(locale, "library.list.emptyLink"),
       emptyTrail: t(locale, "library.list.emptyTrail"),
       badge: t(locale, "library.list.badge"),
       savedOn: t(locale, "library.list.savedOn"),
       readSummary: t(locale, "library.list.readSummary"),
       remove: t(locale, "library.list.remove"),
       removing: t(locale, "library.list.removing"),
       removeError: t(locale, "library.list.removeError"),
     };
   }
   ```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/library-immersive.test.tsx
npm test -- tests/integration/library-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ library immersive head > paints the black canvas, one h1, and keeps the saved-item link
Tests  1 passed
```
and the existing library pages contract (`My Library`, `Read the summary` → `/content/a`,
`Nothing saved yet`) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/library/library-screen.tsx app/\(site\)/\[locale\]/library/page.tsx tests/unit/experience/library-immersive.test.tsx
git commit -m "feat(library): rebuild the reading list on the immersive canvas"
```

---

## Task 3: Band the learning path with the shared dense hero

Owner: frontend-implementer
Estimated: ~6 min

### Files
- Modify: `src/modules/experience/ui/consumer/learning/learning-path-screen.tsx`
- Create: `tests/unit/experience/learning-path-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/learning-path-dense.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LearningPathScreen } from "@/src/modules/experience/ui/consumer/learning/learning-path-screen";

const LABELS = {
  eyebrow: "Learning Path",
  title: "Learning Path",
  lead: "The published syllabus, class by class.",
  publishedUnits: "Published units",
  filterAria: "Filter the learning path by class level",
  allLevels: "All Levels",
  empty: "No published units yet.",
};

const GROUPS = [
  { level: "class-9", label: "Class 9", units: [{ id: "u1", title: "Algebra", subject: "Math" }] },
];

const LEVELS = [{ value: "class-9", label: "Class 9" }];

describe("learning path dense head", () => {
  it("renders the shared dense hero band around the path", () => {
    render(<LearningPathScreen groups={GROUPS} unitCount={1} levels={LEVELS} labels={LABELS} />);

    const hero = screen.getByRole("heading", { name: "Learning Path" }).closest("section");
    expect(hero?.className).toContain("border-b");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
```

Why: it pins the dense treatment — the hero region carries the shared band edge (`border-b`) instead
of the ad-hoc gradient card, and the page keeps exactly one level-1 headline.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/learning-path-dense.test.tsx
```

Expected: fails at the first assertion — `expected 'p-6 sm:p-8 rounded-3xl bg-gradient-to-br …
border-outline-variant/25 flex flex-col …' to contain 'border-b'`. The level-1 heading is still inside
the gradient hero `<section>`, which has no band edge.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/learning/learning-path-screen.tsx`:

1. Add the primitive import:
   ```ts
   import { HeroFrame } from "../primitives";
   ```
2. Replace the gradient hero `<section>` (lines 68–84) with the shared dense band, moving the
   published-unit count box into the hero's `actions` slot with its nesting intact:
   ```tsx
   <HeroFrame
     eyebrow={labels.eyebrow}
     title={labels.title}
     lead={labels.lead}
     actions={
       <span className="px-4 py-3 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-center">
         <strong className="block font-headline text-2xl font-extrabold text-on-surface">
           {unitCount}
         </strong>
         <span className="text-[11px] font-semibold text-on-surface-variant">{labels.publishedUnits}</span>
       </span>
     }
   />
   ```
   The `span > strong + span` nesting is preserved so
   `getByText("Published units").parentElement.querySelector("strong")` still resolves the count.
   The level filter `<nav>`, the grouped `<section>`s and the empty state are unchanged.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/learning-path-dense.test.tsx
npm test -- tests/integration/learning-page.test.tsx
npm run typecheck
```

Expected:
```
✓ learning path dense head > renders the shared dense hero band around the path
Tests  1 passed
```
and the existing learning-page contract (`Learning Path`, `Class 9`, `HSC`, the hero count `2`, the
empty state) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/learning/learning-path-screen.tsx tests/unit/experience/learning-path-dense.test.tsx
git commit -m "feat(learning): band the learning path with the dense hero"
```

---

## Task 4: Band the topic and community indexes with the shared dense hero

Owner: frontend-implementer
Estimated: ~6 min

### Files
- Modify: `app/(site)/[locale]/topics/page.tsx`
- Modify: `app/(site)/[locale]/topics/community/page.tsx`
- Modify: `tests/integration/topic-browse-pages.test.tsx`

### Step 1 — Write the failing test

Modify `tests/integration/topic-browse-pages.test.tsx` — add a band assertion to each of the two
index tests. In `it("renders research tag counts to everyone and prompts to sign in for categories")`,
after the existing heading assertion:

```tsx
    expect(screen.getByRole("heading", { name: "Topics" }).closest("section")?.className).toContain(
      "border-b",
    );
```

In `it("renders community category counts on the members-only route to a signed-in viewer")`, after
the existing link assertion:

```tsx
    expect(screen.getByRole("heading", { name: "Categories" }).closest("section")?.className).toContain(
      "border-b",
    );
```

Why: it pins the dense treatment on both browse indexes — the hero region each level-1 heading sits
in carries the shared band edge (`border-b`) instead of the ad-hoc gradient card.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/integration/topic-browse-pages.test.tsx
```

Expected: both assertions fail — `expected 'p-6 sm:p-8 rounded-3xl bg-gradient-to-br …
border-outline-variant/25' to contain 'border-b'` for `/topics`, and the same for the community
index. Both heroes are still the gradient `<section>`s.

### Step 3 — Implement the complete code

In `app/(site)/[locale]/topics/page.tsx`:

1. Import the shared primitive:
   ```ts
   import { HeroFrame } from "@/src/modules/experience/ui/consumer";
   ```
2. Replace the hero `<section>` (lines 45–53) with the dense band:
   ```tsx
   <HeroFrame
     eyebrow={t(locale, "marketing.topics.eyebrow")}
     title={t(locale, "marketing.topics.title")}
     lead={t(locale, "marketing.topics.lead")}
   />
   ```
   The research-tag `<ul>` grid and the community-prompt `<section>` (with its own `<h2>Categories</h2>`)
   are unchanged.

In `app/(site)/[locale]/topics/community/page.tsx`:

3. Import the same primitive:
   ```ts
   import { HeroFrame } from "@/src/modules/experience/ui/consumer";
   ```
4. Replace the hero wrapper (lines 34–42) — the eyebrow + `<h1>` become the dense band, and the
   viewer/empty/list branch moves into its own `<section>` beneath it:
   ```tsx
   <HeroFrame
     eyebrow={t(locale, "marketing.topics.communityEyebrow")}
     title={t(locale, "marketing.topics.categoriesTitle")}
   />
   <section>
     {!viewer ? (
       <p className="text-sm text-on-surface-variant">
         <Link
           className="text-primary hover:underline font-bold"
           href={`/auth?next=${encodeURIComponent("/topics")}`}
         >
           {t(locale, "marketing.topics.signIn")}
         </Link>{" "}
         {t(locale, "marketing.topics.signInSuffix")}
       </p>
     ) : categories.length === 0 ? (
       <p className="text-sm text-on-surface-variant">{t(locale, "marketing.topics.categoriesEmpty")}</p>
     ) : (
       <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
         {categories.map((topic) => (
           <li
             className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
             key={topic.category}
           >
             <Link
               className="font-headline font-bold text-on-surface hover:text-primary transition-colors"
               href={`/categories/${encodeURIComponent(topic.category)}`}
             >
               {topic.category}
             </Link>
             <span className="text-[11px] font-semibold text-on-surface-variant">
               {t(
                 locale,
                 topic.count === 1 ? "marketing.topics.threadCount" : "marketing.topics.threadsCount",
                 { count: topic.count },
               )}
             </span>
           </li>
         ))}
       </ul>
     )}
   </section>
   ```
   The page keeps its `max-w-5xl flex flex-col gap-8` column and exactly one `h1`.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/integration/topic-browse-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ topic browse pages > renders research tag counts to everyone and prompts to sign in for categories
✓ topic browse pages > renders community category counts on the members-only route to a signed-in viewer
Tests  5 passed
```

### Step 5 — Commit

```
git add "app/(site)/[locale]/topics/page.tsx" "app/(site)/[locale]/topics/community/page.tsx" tests/integration/topic-browse-pages.test.tsx
git commit -m "feat(topics): band the topic and community indexes with the dense hero"
```

---

## Task 5: Band the search explorer with the shared dense hero

Owner: frontend-implementer
Estimated: ~7 min

### Files
- Modify: `src/modules/experience/ui/consumer/search/search-screen.tsx`
- Modify: `app/(site)/[locale]/search/page.tsx`
- Create: `tests/unit/experience/search-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/search-dense.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  SearchScreen,
  type SearchScreenLabels,
} from "@/src/modules/experience/ui/consumer/search/search-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: SearchScreenLabels = {
  eyebrow: "DISCOVERY",
  title: "Deep Archive Explorer",
  lead: "Search published research and community threads across the Okkhor corpus.",
  form: {
    heading: "Refine your search",
    lead: "Combine a query with a tag, a category, or an author.",
    queryLabel: "Query",
    placeholder: "Search the archive...",
    kindLabel: "Kind",
    kindAll: "All",
    kindResearch: "Research",
    kindThread: "Thread",
    sortLabel: "Sort",
    sortRelevance: "Relevance",
    sortNewest: "Newest",
    tagLabel: "Research tag",
    categoryLabel: "Community category",
    authorLabel: "Author",
    anyAuthor: "Any author",
    submit: "Search",
  },
  resultsTitle: "Results",
  matchCount: "2 matches",
  query: 'for "climate"',
  empty: "No results matched your search.",
  prompt: "Enter a query to search the archive.",
  researchBadge: "Research",
  communityBadge: "Discussion",
  byline: "by {name}",
};

describe("search dense head", () => {
  it("renders the shared dense hero band above the explorer form", () => {
    render(
      <SearchScreen
        initial={{ q: "", kind: "all", tag: "", category: "", author: "", sort: "relevance" }}
        authors={[]}
        hits={[]}
        hasQuery={false}
        errorMessage=""
        labels={LABELS}
      />,
    );

    const hero = screen.getByRole("heading", { level: 1 }).closest("section");
    expect(hero?.className).toContain("border-b");
    expect(screen.getByText("DISCOVERY")).toBeInTheDocument();
  });
});
```

Why: it pins the dense treatment — an eyebrow line above exactly one level-1 headline, and a hero
region that carries the shared band edge (`border-b`) instead of the ad-hoc gradient card.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/search-dense.test.tsx
```

Expected: fails to compile/render at the first assertion — `SearchScreenLabels` has no `eyebrow`
field yet, and the level-1 heading's `<section>` is the gradient hero
(`p-6 sm:p-8 rounded-3xl bg-gradient-to-br … border-outline-variant/25`), which has no `border-b`.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/search/search-screen.tsx`:

1. Add the primitive import beside the `./search-form` import:
   ```ts
   import { HeroFrame } from "../primitives";
   ```
2. Widen the label type (lines 26–41) with the eyebrow the hero band needs:
   ```ts
   export type SearchScreenLabels = {
     eyebrow: string;
     title: string;
     lead: string;
     form: ConsumerSearchFormLabels;
     resultsTitle: string;
     matchCount: string;
     query: string;
     empty: string;
     prompt: string;
     researchBadge: string;
     communityBadge: string;
     byline: string;
   };
   ```
3. Replace the gradient hero `<section>` (lines 105–110) with the shared dense band — `HeroFrame`'s
   default variant is `dense`:
   ```tsx
   <HeroFrame eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead} />
   ```
   The `ConsumerSearchForm`, the error `role="alert"`, the results `<section>` and the prompt branch
   are unchanged.

In `app/(site)/[locale]/search/page.tsx`:

4. Feed the new field in the `labels` object (lines 142–157) from the search layout eyebrow key that
   already exists in both locales:
   ```ts
   const labels: SearchScreenLabels = {
     eyebrow: t(locale, "layout.search.eyebrow"),
     title: t(locale, "search.hero.title"),
     lead: t(locale, "search.hero.lead"),
     form: buildFormLabels(locale),
     resultsTitle: t(locale, "search.results.title"),
     matchCount:
       total === 1
         ? t(locale, "search.results.matchOne", { count: total })
         : t(locale, "search.results.matchOther", { count: total }),
     query: t(locale, "search.results.query", { query: q }),
     empty: t(locale, "search.results.empty"),
     prompt: t(locale, "search.results.prompt"),
     researchBadge: t(locale, "search.results.researchBadge"),
     communityBadge: t(locale, "search.results.communityBadge"),
     byline: t(locale, "search.results.byline"),
   };
   ```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/search-dense.test.tsx
npm test -- tests/integration/search-page.test.tsx
npm run typecheck
```

Expected:
```
✓ search dense head > renders the shared dense hero band above the explorer form
Tests  1 passed
```
and the existing search-page contract (unified hits, the query reflected in the form, the empty and
prompt states, the form navigation) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/search/search-screen.tsx "app/(site)/[locale]/search/page.tsx" tests/unit/experience/search-dense.test.tsx
git commit -m "feat(search): band the explorer with the dense hero"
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

Then walk `/archive`, `/archive/tag/<tag>` (or `/archive/discipline/<discipline>`), `/learning`,
`/topics`, `/search` and `/library` with chrome-devtools against the local dev server and confirm,
per the spec's acceptance rule: the four dense surfaces render on the Okkhor token treatment with the
compressed hero band, `/library` renders on the literal black-and-blue canvas, no surface carries
more than one blue primary, and every one composes only the shared primitives.

## Wave roadmap (Waves 4–5)

Each later wave gets its own plan document, written after its predecessor's green gate and browser
walk.

| Wave | Surfaces | Notes |
|---|---|---|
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
already shipped in Wave 1. Every eyebrow key the wave adds to a label type (`content.hero.eyebrow`,
`layout.library.eyebrow`, `layout.search.eyebrow`) already exists in `en` and `bn`, so no locale file
is edited and the i18n parity test is untouched.
-->
