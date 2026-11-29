# Learning Path Slice

- Status: `Implemented` (twenty-seventh product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-004` (Persistence Driver Selection), `ADR-009` (NB-UX)
- Related slice notes: `curriculum-slice.md`, `content-comprehension-slice.md`, `topic-browse-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [security-settings-slice.md](security-settings-slice.md) (the twenty-sixth slice)

## 1. Purpose

The Stitch design system carries a **"Learning Path - Okkhor"** screen
(`projects/12602671275614808942`, screen `79c7409be65a4613bbbba94b671b1679` and its desktop variants) — a
learner-facing view of the class-level syllabus. The curriculum slice built the **administrator's**
curation console (`/admin/curriculum`) and explicitly deferred the learner-facing read:

> "**a learner-facing curriculum read surface** — this slice is the administrator's curation console
> only; no public `/curriculum` route is added, and the published status is a curation state with no
> downstream consumer yet." ([curriculum-slice.md](curriculum-slice.md) §4)

This document is the design/architecture note and Definition of Ready for the **twenty-seventh product
slice — the learning path** — which gives that deferred surface a real home:

- a new public **`/learning`** page, reached from a new "Learning Path" entry in the shared nav;
- one new **ungated** use case, `listPublishedCurriculumUnits`, returning only published units;
- a shared class-level label map (`curriculum-labels.ts`) so the console and the page read one source.

It is a **read-only, no-migration, no-endpoint slice.** It adds one page, one use case, one domain label
file, and one nav item — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A learner can open `/learning` and read the published class-level syllabus, grouped Class 6 → HSC, and narrow it by class level (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `curriculum` module (already built — `CurriculumUnit` already carries `level`/`subject`/`status`/`summary`); the existing public page chrome (`marketing-shell`, `PublicTopNav`, `page-hero`, `explore-pill`, `curriculum-grid` CSS — all already built); the shared `publicNavItems` (§5) |
| Risk level understood | **Low** — the slice is additive and read-only, but a draft unit must never be exposed and the read must be honest about what the record can back (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** Anyone — a signed-in learner or an anonymous visitor — opens `/learning` and reads the
published syllabus, grouped by class level from Class 6 to HSC, with a "Published units" count. They can
pick a class level to narrow the page to that level's units. Draft units never appear. No unit can be
created, edited, or published from this surface.

Acceptance criteria:

- [ ] `/learning` is a public route (NOT in the edge middleware matcher) reached from a new "Learning
      Path" entry in `publicNavItems`.
- [ ] The page lists **only** `published` units, ordered by class level (Class 6 → HSC) then title, so
      the path reads as a progression.
- [ ] A `draft` unit is never rendered, and the hero count reflects published units only.
- [ ] The page groups units under one section per class level that actually has a published unit — no
      empty "Class 7" section when nothing is published for it.
- [ ] `?level=<level>` narrows the page to that class level; an unsupported value is ignored and the
      whole path is shown.
- [ ] An empty state ("No published units yet.") renders when nothing has been published.
- [ ] Unit tests cover the published-only filter and the level-then-title ordering; component tests cover
      the grouped render, the draft exclusion, the count, the `?level=` narrowing, the unsupported-level
      fallback, and the empty state.
- [ ] The page is a **server component** — the learning-path slice adds **no** client island, so the
      client inventory is unchanged.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- one new ungated use case, `listPublishedCurriculumUnits`, in the `curriculum` module's `application`
  layer (published-only, ordered by class level then title)
- one shared `domain` file, `curriculum-labels.ts`, holding `CURRICULUM_LEVEL_LABELS`/`levelLabel` (the
  console is updated to import it, so the two surfaces share one source)
- one public server-component page, `app/learning/page.tsx`, with a `?level=` filter rendered as plain
  links
- one nav entry in `publicNavItems` (`src/modules/experience/site-content.ts`)

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **per-learner progress, completion rings, or streaks** — the curriculum record holds no per-member
  state, so a progress ring would be fabricated; the page shows the published syllabus, not a personal
  journey.
- **unit detail pages / lesson content** — a unit carries a title, a level, a subject, and an optional
  summary; there is no lesson body, no media, and no attachment, so `/learning/[id]` is deferred until it
  is asked for.
- **enrolment, save-to-library, or "start unit" actions** — no enrolment record exists, and the library
  stores research items, not curriculum units.
- **editing or publishing from this surface** — curation stays administrator-only at
  `/admin/curriculum`; the learner read is strictly read-only.

Keeping the slice to one page, one use case, and one nav item keeps it on `ADR-004` (no new table) and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

The slice adds **one domain file** and **reuses** the existing `CurriculumUnit` entity unchanged.

- `src/modules/curriculum/domain/curriculum-labels.ts` — new:
  ```ts
  export const CURRICULUM_LEVEL_LABELS: Record<CurriculumLevel, string> = {
    "class-6": "Class 6", /* … */ hsc: "HSC",
  };
  export function levelLabel(level: CurriculumLevel): string { … }
  ```
  The label map moves here from `ui/curriculum-console.tsx` so the `"use client"` console island and the
  server page share one source of wording instead of keeping two copies.
- `src/modules/curriculum/application/curriculum-service.ts` — add:
  ```ts
  export async function listPublishedCurriculumUnits(): Promise<CurriculumUnit[]> { … }
  ```
  It takes **no actor** (unlike `listCurriculumUnits`, which calls `requireCurator`), filters
  `listUnits()` to `status === "published"`, and orders by a module-local `LEVEL_ORDER` (Class 6 → HSC)
  then `title`. No repository method, no type, and no column is added.

## 6. API Contracts

**None.** The slice adds **no HTTP endpoint**. `/learning` is a server component that reads the
`curriculum` module's `listPublishedCurriculumUnits` use case in-process at the composition root
(mirroring how `/admin/curriculum` reads `listCurriculumUnits` and how the topic-browse pages read the
content/community modules), so there is no request/response contract to version
([api-contracts.md](api-contracts.md) §4.71).

## 7. Authorization Model

- **The read is public.** A published unit is public content, identical in kind to a published research
  item at `/content`, so no session and no role are required. `/learning` is deliberately **outside**
  every `middleware.ts` matcher, so an anonymous visitor sees the same published syllabus as a signed-in
  one.
- **The published filter is the whole gate.** The only per-row state that matters is `status`:
  `listPublishedCurriculumUnits` returns published units and nothing else, so a draft curated at
  `/admin/curriculum` is never exposed on the learner surface. There is no draft-leak path, because the
  filter is applied in the use case rather than in the page.
- **No administrator path and no write path.** The surface reads and nothing more; all mutation stays at
  the administrator-gated `/api/curriculum` endpoints (`curriculum-slice.md` §7).

## 8. Module Placement and Dependencies

```
src/modules/curriculum/
  domain/         curriculum-labels.ts       (new: CURRICULUM_LEVEL_LABELS + levelLabel)
  application/    curriculum-service.ts      (change: + listPublishedCurriculumUnits + LEVEL_ORDER)
  ui/             curriculum-console.tsx     (change: imports the shared label map)
app/
  learning/page.tsx                          (new: the public learner read page)
src/modules/experience/site-content.ts       (change: + a "Learning Path" nav entry)
```

- **No new module and no new edge.** The use case and the label file live in the existing `curriculum`
  module; `curriculum` still imports no other domain module (its only edge remains `platform`, the shared
  Postgres pool config). The page is composed in `app/**`, the only composition root.
- **No client island.** `learning/page.tsx` is a server component; the filter is server-rendered links, so
  the client inventory in
  [server-vs-client-components.md](server-vs-client-components.md) §5 is unchanged. The label map now
  lives in a plain domain module (no `"use client"`), so it is importable by both the island and the page.
- **No middleware change.** `/learning` is intentionally public, so `middleware.ts` is untouched — the
  route is added to no matcher.

## 9. Persistence and Migration

**No migration.** `listPublishedCurriculumUnits` reads the existing `listUnits()` (the `curriculum_units`
table, or the in-memory store), filters in the service, and sorts in memory — the syllabus is small. No
new column, index, table, or repository method, and no new environment variable or driver selector.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a unit is text and the read serves no asset.
- **`ADR-005` (Redis)** — no caching or rate limiting; the read is a plain durable list.
- **`ADR-006` (Qdrant)** — no semantic search; the path is a grouped list with a level filter.
- **`ADR-007` (offline)** — the page is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (the existing table), `ADR-001` (module boundaries — read at the composition root),
and `ADR-009` (NB-UX — the mobile-first layout the screen aligns), plus the already-built `curriculum`
module.

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/learning-path.test.ts`): `listPublishedCurriculumUnits` returns only published
  units; it orders by class level then title; it needs no actor (the ungated read); it returns nothing
  while every unit is a draft; and a unit moved back to draft drops out of the read.
- **Component** (`tests/integration/learning-page.test.tsx`): `/learning` renders only published units,
  grouped under their class-level headings; a draft is never rendered; the hero counts published units
  only; `?level=` narrows the page; an unsupported level is ignored and the whole path shows; and the
  empty state renders when nothing is published.
- **Manual:** seed a unit at `/admin/curriculum`, publish it, and confirm it appears at `/learning` under
  its class level; move it back to draft and confirm it disappears; open `/learning?level=class-9` and
  confirm the filter.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **draft** unit leaks to the learner surface | Medium | The published filter is applied inside `listPublishedCurriculumUnits`, not in the page, and tests assert a draft is never returned or rendered (§7, §11) |
| A **decorative Stitch figure** (progress ring, completion %, streak) is faked with no backing | Medium | The curriculum record holds no per-member state, so those figures are omitted rather than faked per `ADR-001`; the page shows only the published syllabus and its count (§1, §4) |
| A **learnable** surface exposes administrative data | Low | A unit stores only a title, level, subject, and optional summary — no credential and no personal data — so the published read exposes nothing sensitive (§5, §7) |
| The learner read is **gated** and dead-ends an anonymous visitor | Low | The route is intentionally public and absent from every matcher, so it renders for a visitor with no session (§7, §8) |
| A **second label copy** drifts from the console's wording | Low | The label map moves to one shared `domain` file (`curriculum-labels.ts`); both surfaces import it (§5) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is the
> resolved form of the Definition of Ready.

1. **Surface — a new public `/learning` page.** The Stitch "Learning Path" screen becomes a real
   `/learning` route reached from a "Learning Path" entry in the shared nav. It is **public** (outside
   every middleware matcher), because a published curriculum unit is public content — the same audience
   as the `/content` read path and the `/topics`/`/tags` browse surfaces (§3, §7).
2. **Backend — one ungated use case, no new module.** The read lives in the existing `curriculum`
   module's `application` layer as `listPublishedCurriculumUnits`; it takes no actor and returns
   published units only. No module, table, column, repository method, endpoint, or environment variable
   is added (§5, §8, §9).
3. **Ordering and grouping — Class 6 → HSC, then title.** The units are ordered by a module-local
   `LEVEL_ORDER` so the path reads as a progression, and grouped under one section per class level that
   has a published unit, with a `?level=` filter over the same order (§3, §5).
4. **Lifecycle unchanged — draft is invisible.** The learning path consumes the existing two-state
   `draft → published` lifecycle as a visibility gate; there is no review queue and no third state, so a
   unit appears on the path exactly when an administrator publishes it (§5, §7).
5. **Honesty — omit the unbacked Stitch elements.** The per-learner progress rings, completion figures,
   and streaks have no backing record, and there is no lesson body or media behind a unit, so they are
   omitted rather than faked; the page reports only the published syllabus and its count
   (`ADR-001`, §4).
6. **No client island.** The filter is server-rendered links against `?level=`, so the page is a server
   component and the client inventory is unchanged (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit and component tests are added; [api-contracts.md](api-contracts.md) (the note that `/learning` adds
no endpoint, §4.71, and the public-read paragraph in §7), [data-models.md](data-models.md) (the note that
the slice adds no type/column and that the read is `listPublishedCurriculumUnits` over the existing
`CurriculumUnit`), [module-boundaries.md](module-boundaries.md) (the `curriculum` module's widened
`application`/`domain` surface with no new edge), [system-overview.md](system-overview.md) (the
`/learning` surface and the `curriculum` module row), and
[server-vs-client-components.md](server-vs-client-components.md) (the no-new-island note), and the
[index](README.md) entry are updated; and the slice status plus the index entry are flipped to
`Implemented`.

## 15. Recommended Implementation Order

On acceptance: the shared domain labels (`curriculum-labels.ts`) → the `listPublishedCurriculumUnits`
use case (with `LEVEL_ORDER`) → the console switch to the shared labels → the `app/learning/page.tsx`
page → the `publicNavItems` entry → tests → docs update. Follow the order used by the settings and
security-settings slices ([settings-slice.md](settings-slice.md) §15,
[security-settings-slice.md](security-settings-slice.md) §15). **No migration step** — this slice adds
none.
