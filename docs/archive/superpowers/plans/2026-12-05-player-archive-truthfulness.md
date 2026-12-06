# Player / Archive Truthfulness + Scale — WP-D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This plan has five ordered parts.** **A** — A6 truthfulness (kill the synthetic rails/attributes in the Watch catalog; drive every rail and attribute from the real published `Episode`). **B** — A10 player a11y/UX (captions language menu, speed ARIA `menu`, buffered track + tooltip, persistent study notes). **C** — A7 scale (`/archive` filtering, search, sort and pagination move server-side). **D** — A9 IA consolidation (`/archive` becomes the one canonical catalogue surface). **E** — tests + docs close-out. Execute **A → B → C → D → E** in order; A and B are independent, C depends on A, D depends on C.

**Goal:** Make the Watch catalogue and the player tell the truth. Every rail, attribute, badge and label derives from a real published field; where no real field exists the surface is **removed, not invented**. The archive filters, searches, sorts and paginates on the server. The three overlapping archive surfaces converge on one canonical catalogue. The player's caption, speed, seek and note controls are accessible and honest.

**Architecture:** Two seams change.

1. **The real catalogue attributes live on the published `Episode`, not on the research item.** `Episode` already carries `discipline` (required to publish), `accessLevel` (`free` | `members_only`), `durationSeconds` (required to publish), `narrationLanguage`, and `captionTracks` ([episode-types.ts](../../../src/modules/episodes/domain/episode-types.ts#L56-L90)). The `/archive` server page **already loads** `listPublishedEpisodes` for playback and durations ([archive/page.tsx](../../../app/(okhor)/archive/page.tsx#L35)); A6 widens that one map into a per-item **episode-facet map** and the catalog stops hashing item ids to invent disciplines, categories and difficulty.

2. **The archive's public reads already support server-side keyset pagination and tag filtering.** `listPublishedItems({ limit, cursor })` and `listPublishedItemsByTag(tag, { limit })` exist ([content-service.ts](../../../src/modules/content/application/content-service.ts#L134-L205)). A7 widens `listPublishedItems` with an optional `query` / `discipline` / `sort` filter and has `/archive` read `searchParams`.

The catalog island (`WatchScreen`) keeps only the facets that are **inherently device-local** (saved, offline, queue, unwatched, resume) — those cannot move to the server. Every facet that is a property of the catalogue (search, tag, discipline, access, sort) becomes a URL parameter and a server read.

**Tech Stack:** TypeScript (strict), Next.js 15 App Router / React 19, vitest 4, `pg`, the `@` root alias, Tailwind + the okhor design system. Shell is PowerShell 5. **No new npm dependency.**

**Workplan:** [2026-12-05-master-workplan.md](2026-12-05-master-workplan.md) §2 WP-D, §4 Wave 4.
**Audit items:** A6 (synthetic rails), A7 (`/archive` client-only scale), A9 (three overlapping archive surfaces), A10 (player a11y).

## Global Constraints

- **No synthetic catalogue data may remain.** After Part A, no rail, badge, attribute or label is derived from an item's id hash, its array index, or a hardcoded taxonomy list. If a field has no real backing it is deleted from the view model and from the UI.
- **The real source of a catalogue attribute is the published `Episode`.** `discipline`, `accessLevel`, and `durationSeconds` come from the episode that explains the item. An item with no published episode has an **unknown** runtime and **no** discipline — the UI degrades to "General" / no-duration, never to an invented value.
- **The content module's public read contract is additive.** A7 adds optional fields to `ListPublishedItemsOptions`; it changes no existing caller's behaviour and keeps the keyset cursor (`publishedAt` desc, `id` desc).
- **`/archive` stays reachable unauthenticated** and stays `force-dynamic`. It is not in the middleware matcher.
- **Device-local facets stay client-side.** Saved (`/api/library`), offline cache, Up Next queue, unwatched and resume position are device- or account-scoped and are **not** URL parameters.
- **The archive page tolerates a missing `searchParams`.** `tests/integration/consumer-archive-screens.test.tsx` calls `EpisodesPage({})`; every new `searchParams` key is optional with a default.
- **Every user-facing string on a localized surface is `t(locale, key)`-resolved server-side and passed as a typed `labels` prop (`ADR-002`).** `WatchScreen` currently renders hardcoded English; A6/A7 do **not** newly localize it (out of scope — recorded as a risk), but they must not break the existing localized surfaces (`/content` → redirect, `/library` unchanged).
- **The player never fabricates a caption, a buffered range, or a note.** The caption menu lists only the episode's real `captionTracks`; the buffered track reads the media element's real `buffered` ranges; the note list is the member's own stored text.
- **Four gates green after every part:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

### Resolved decisions (correct before implementing if any is wrong)

- **W-D1 (A6)** — the real catalogue attributes (`discipline`, `accessLevel`, `durationSeconds`) come from the published `Episode`, plumbed as a per-item facet map. `episodeDurationByItemId` is replaced by `episodeFacetsByItemId`.
- **W-D2 (A6)** — `category` and `difficulty` have **no real backing** and are **removed** from `ArchiveEpisode`, from the card, from the filters, and from `getRelatedEpisodes`. `ArchiveDifficulty`, `DifficultyFilter`, `DIFFICULTIES`, `ARCHIVE_CATEGORIES` are deleted.
- **W-D3 (A6)** — exclusivity has **no real backing**: `isExclusive`, the "Okkhor Exclusives" rail, the "Exclusive" badge, `getEpisodeStatusBadge`, `ThumbnailStatusBadge` and `ThumbnailReleaseStatus` are deleted.
- **W-D4 (A6)** — the single recency rail is **"New Releases"** (real `publishedAt`, newest first). **"Trending Now" is removed** — its "most-read … this week" claim has no read-count backing. The `Trending Now` sidebar tab and filter branch are removed with it.
- **W-D5 (A6)** — **"Free to Watch"** is driven by `episode.accessLevel === "free"` (real). `isFreeSample` (`index % 4`) is replaced by `isFree`.
- **W-D6 (A6)** — the "Energy Science Spotlight" becomes a generic **discipline spotlight** over the most-populated real discipline; it is omitted when no discipline has ≥ 2 items. `energySpotlight` / `batterySpotlight` index picks are removed.
- **W-D7 (A6)** — the sidebar discipline list and `disciplineSections` are **derived from the disciplines present in the loaded page**; the hardcoded 13-item `ARCHIVE_DISCIPLINES` and `ARCHIVE_DISCIPLINE_META` are deleted. The unused `disciplines` prop is either wired in or removed (A6 wires it in as the tag index).
- **W-D8 (A7)** — `/archive` search/tag/discipline/access/sort/pagination are URL `searchParams` and server reads. `listPublishedItems` gains optional `query`, `discipline`, `sort`. Device-local facets stay client-side.
- **W-D9 (A9)** — `/archive` is the one canonical catalogue. `/content` becomes a permanent redirect to `/archive`. `/library` stays (distinct: personal saves). `/tags/[tag]` stays as the SEO tag page. The `marketing-shell` archive hero is retired.
- **W-D10 (A10)** — captions become a **language menu** with an "Off" option; speed gets ARIA `menu`/`menuitemradio` semantics + keyboard nav; the seek bar gains a real buffered track and a pointer time tooltip; study notes persist per-title in device-local storage (mirroring `watch-state`).

## File Structure

**Create**
- `src/modules/experience/ui/consumer/watch-notes.ts` — device-local study-note persistence (mirrors `watch-state.ts`).
- `src/modules/experience/ui/consumer/player-menus.tsx` — the shared `role="menu"` popup primitive used by the speed and caption controls.
- `tests/unit/watch-notes.test.ts` — the notes store round-trip.
- `tests/unit/player-menus.test.tsx` — keyboard + ARIA behaviour of the menu primitive.
- `tests/unit/content-list-filter.test.ts` — the content-service filter (query/tag/discipline/sort).
- `tests/unit/archive-adapter.test.ts` — the item→episode adapter driven by real facets.

**Modify**
- `src/modules/experience/ui/consumer/archive-rail.tsx` — `ArchiveEpisode` view model; delete `category`/`difficulty`/`isLatest`/`isExclusive`/`isFreeSample`; add `isFree`; delete the exclusivity badge primitives.
- `src/modules/experience/ui/consumer/watch-screen.tsx` — the adapter, rails, sidebar, filters, spotlight.
- `app/(okhor)/archive/page.tsx` — the episode-facet map (A6) then the server filter (A7).
- `src/modules/content/domain/content-types.ts` — `ListPublishedItemsOptions` (+ `query`, `discipline`, `sort`).
- `src/modules/content/infrastructure/postgres-content-repository.ts` — the filtered query.
- `src/modules/content/infrastructure/content-store.ts` — the in-memory filter (test parity).
- `src/modules/content/application/content-service.ts` — pass the filter through.
- `src/modules/experience/ui/consumer/watch-player.tsx` — caption menu, speed menu, buffered track + tooltip.
- `src/modules/experience/ui/consumer/watch-title-screen.tsx` — load + persist study notes.
- `app/content/page.tsx` — becomes a redirect (A9).
- `tests/integration/watch-catalog-page.test.tsx`, `tests/integration/archive-rail.test.tsx`, `tests/integration/watch-player.test.tsx`, `tests/integration/consumer-archive-screens.test.tsx` — updated to the real-data model.

---

## Part A — A6 Truthfulness (the synthetic catalogue)

### Task A1 — Real episode-facet plumbing

**Files:**
- Modify `app/(okhor)/archive/page.tsx`
- Create `tests/unit/archive-adapter.test.ts`

**Interfaces**

```ts
// A real, published per-item facet — every field comes from the episode, never invented.
export type ArchiveItemFacet = {
  discipline?: string;              // episode.discipline (required to publish, so usually present)
  accessLevel: "free" | "members_only"; // episode.accessLevel; absent episode ⇒ "free" only if none exists
  durationSeconds?: number;         // episode.durationSeconds (required to publish)
};
```

- In the page, build `episodeFacetsByItemId: Map<string, ArchiveItemFacet>` from `episodePage.episodes` (replace the duration-only map). Keep `heroPlaybackByItemId`.
- Pass `episodeFacetsByItemId` to `WatchScreen`; **remove** the `episodeDurationByItemId` prop.
- An item with no published episode gets **no** map entry.

### Task A2 — Rewrite the item→episode adapter

**Files:**
- Modify `src/modules/experience/ui/consumer/watch-screen.tsx` (`toArchiveEpisodes`, constants)

- Delete `ARCHIVE_DISCIPLINES`, `ARCHIVE_DISCIPLINE_META`, `ARCHIVE_CATEGORIES`, `DIFFICULTIES`.
- `toArchiveEpisodes(items, facetByItemId)`:
  - `discipline = facet?.discipline?.trim() || item.tags[0] || "General"` (real episode discipline, else the item's own first real tag).
  - `duration` from `facet?.durationSeconds` only.
  - `isFree = facet?.accessLevel === "free"`.
  - Remove `category`, `difficulty`, `isLatest`, `isExclusive`.
- Keep `summary`, `keyTakeaways`, `sections`, `audioDurationSeconds` behaviour ([watch-screen.tsx](../../../src/modules/experience/ui/consumer/watch-screen.tsx#L181-L228)).

### Task A3 — The `ArchiveEpisode` view model + card

**Files:**
- Modify `src/modules/experience/ui/consumer/archive-rail.tsx`

- `ArchiveEpisode`: delete `category`, `difficulty`, `isLatest`, `isExclusive`, `isFreeSample`; add `isFree: boolean`.
- Delete `ArchiveDifficulty`, `ThumbnailReleaseStatus`, `getEpisodeStatusBadge`, `ThumbnailStatusBadge`.
- `getRelatedEpisodes`: remove the `sameDifficulty` and `category` signals; score on shared discipline + shared tags + same scholar.
- `ArchiveShowcaseCard`: remove the `difficulty` metadata line and the "Exclusive" text; render `episode.discipline` and, when `isFree`, a neutral "Free to watch" chip; keep the watch-progress overlay.

### Task A4 — Rails, sidebar, filters, spotlight

**Files:**
- Modify `src/modules/experience/ui/consumer/watch-screen.tsx`

- **Rails:** keep `resumeWatchingEpisodes` (real device progress), `trendingEpisodes` renamed to `latestEpisodes` (real `publishedAt`, newest `TRENDING_LIMIT`), `sampleEpisodes = episodes.filter(ep => ep.isFree)`. Delete `exclusiveEpisodes`. Delete the "Trending Now" shelf and its tab/filter branch; keep **"New Releases"** as the single recency shelf.
- **Spotlight:** delete `energySpotlight`/`batterySpotlight`. Add `disciplineSpotlight` = the two items of the most-populated real discipline; render a `"<discipline> Spotlight"` section only when a discipline has ≥ 2 items.
- **Disciplines:** `disciplineSections` groups `episodes` by real `discipline` (count desc). `primaryIndexTabs` uses the real disciplines (top N) instead of the hardcoded "Energy Science"/"Telecommunication"/"Data Science". `disciplineCounts` unchanged.
- **Filters:** delete `difficultyFilter`, `DifficultyFilter`, `DurationFilter`'s difficulty coupling, the difficulty chip row, and the `category` branch of `matchesFilter`. Keep the length filter and the offline/unwatched toggles.
- **`disciplines` prop:** wire the real tag facets from the page into the sidebar as the tag index (or remove the prop if the derived disciplines already cover it — decide in-task and keep the type honest).

**Exit criteria (Part A):** `grep` for `index % 4`, `index < 6`, `index % 7`, `getThumbnailSeed`-driven discipline/difficulty, `ARCHIVE_DISCIPLINES`, `ARCHIVE_CATEGORIES`, `DIFFICULTIES`, `isExclusive`, `ENERGY` yields no catalogue-fabricating hits. The catalog renders with real disciplines only. `watch-catalog-page.test.tsx` still passes (H1 "Watch", "New Releases" heading, Continue Watching, empty state).

---

## Part B — A10 Player a11y/UX

### Task B1 — The shared menu primitive

**Files:**
- Create `src/modules/experience/ui/consumer/player-menus.tsx`
- Create `tests/unit/player-menus.test.tsx`

**Interfaces**

```tsx
export type PlayerMenuOption = {
  value: string;
  label: string;
  selected: boolean;
};

export function PlayerMenu({
  id, triggerLabel, triggerContent, options, onSelect, open, onOpenChange, align,
}: {
  id: string;
  triggerLabel: string;             // the trigger's aria-label
  triggerContent: React.ReactNode;  // what the trigger shows (e.g. "1.5×")
  options: PlayerMenuOption[];
  onSelect: (value: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  align?: "left" | "right";
}): React.JSX.Element;
```

- Trigger: `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`.
- Popup: `role="menu"`; each option `role="menuitemradio"` with `aria-checked`; **Escape** closes and returns focus to the trigger; **ArrowUp/ArrowDown** move a roving focus; **Enter/Space** selects and closes.
- Clicking outside closes.

### Task B2 — Speed menu

**Files:**
- Modify `src/modules/experience/ui/consumer/watch-player.tsx`

- Replace the speed button + plain `<div>` ([L1259-L1283](../../../src/modules/experience/ui/consumer/watch-player.tsx#L1259-L1283)) with `PlayerMenu` (`id="speed"`, options from `PLAYBACK_RATES`, `selected = rate === option`).
- Keep the current `setRate` behaviour on select.

### Task B3 — Captions language menu + buffered track + tooltip

**Files:**
- Modify `src/modules/experience/ui/consumer/watch-player.tsx`

- Replace the captions toggle ([L1285-L1296](../../../src/modules/experience/ui/consumer/watch-player.tsx#L1285-L1296)) with `PlayerMenu` (`id="captions"`) whose options are the episode's **real** `captions` (`label`) plus an explicit **"Off"** option; disable the trigger when `captions.length === 0`. Track the selected caption track in state (`selectedCaption: string | null`); render the active track.
- **Buffered track:** read `video.buffered` on `timeupdate`/`progress` and render the buffered share as a `<div>` behind the seek `<input>`; keep `aria-valuetext`.
- **Tooltip:** on pointer move / focus over the seek bar, show a small time bubble at the position (`formatClock(ratio * duration)`).

### Task B4 — Persistent study notes

**Files:**
- Create `src/modules/experience/ui/consumer/watch-notes.ts`
- Create `tests/unit/watch-notes.test.ts`
- Modify `src/modules/experience/ui/consumer/watch-title-screen.tsx`

**Interfaces**

```ts
export const WATCH_NOTES_KEY = "okkhor-study-notes-v1";
export type StudyNote = { id: string; text: string; createdAt: string };
export function readStudyNotes(titleId: string): StudyNote[];
export function writeStudyNotes(titleId: string, notes: StudyNote[]): void;
export function addStudyNote(titleId: string, text: string): StudyNote[];
export function removeStudyNote(titleId: string, noteId: string): StudyNote[];
```

- Mirror the storage-tolerance of [watch-state.ts](../../../src/modules/experience/ui/consumer/watch-state.ts) (absent / malformed / disabled storage ⇒ empty, never throw).
- In `watch-title-screen.tsx`, initialise `notes` from `readStudyNotes(title.id)` in an effect (device storage is not available during SSR) and write on every change.
- Update the empty-state copy from "Notes stay in this session…" to state the notes are saved on this device.

**Exit criteria (Part B):** the player's speed and caption controls expose `role="menu"`/`menuitemradio` with keyboard traversal; the seek bar shows a real buffered range and a time tooltip; study notes survive a reload of the same title. `watch-player.test.tsx` updated + green.

---

## Part C — A7 Server-side archive

### Task C1 — A filtered public read

**Files:**
- Modify `src/modules/content/domain/content-types.ts`
- Modify `src/modules/content/infrastructure/postgres-content-repository.ts`
- Modify `src/modules/content/infrastructure/content-store.ts`
- Modify `src/modules/content/application/content-service.ts`
- Create `tests/unit/content-list-filter.test.ts`

**Interfaces**

```ts
export type ListPublishedItemsOptions = {
  limit: number;
  cursor?: ContentCursor;
  query?: string;                          // case-insensitive match on title / abstract / summaryBn
  discipline?: string;                     // exact match against a real episode discipline
  sort?: "newest" | "oldest" | "title";    // default "newest"
};
```

- The repository filters on the item's own columns for `query`/`sort`, and joins the published episode's `discipline` for `discipline` (or resolves ids first, then filters — pick the approach that keeps the keyset cursor valid).
- The in-memory store implements the same predicate so the unit test and the dev/test driver agree.
- `content-service.listPublishedItems` passes the new options through; the cursor encode/decode is unchanged.

### Task C2 — `/archive` reads `searchParams`

**Files:**
- Modify `app/(okhor)/archive/page.tsx`

- Read `searchParams`: `q`, `tag`, `discipline`, `sort`, `cursor` (all optional).
- Call `listPublishedItems({ limit, cursor, query: q, discipline, sort })` (and `listPublishedItemsByTag(tag, …)` when `tag` is set).
- Pass `nextCursor` and the active filters to `WatchScreen`.
- The page keeps `searchParams ?? Promise.resolve({})` so `EpisodesPage({})` still works.

### Task C3 — `WatchScreen` becomes server-filtered

**Files:**
- Modify `src/modules/experience/ui/consumer/watch-screen.tsx`

- The filter UI (search box, tag/discipline pills, sort select) becomes a **GET form / links** that navigate to `/archive?…` (server round-trip) instead of client state.
- The island keeps only device-local facets: saved, offline, queue, unwatched, resume. `filteredEpisodes` shrinks to a device-local filter over the server-returned page.
- Add a **"Load more"** link driven by `nextCursor` (mirrors `app/content/page.tsx`'s cursor pattern).

**Exit criteria (Part C):** a search, a tag/discipline filter and a sort change each produce a new server render (assertable by calling the page with different `searchParams`); no full-catalogue client filter remains.

---

## Part D — A9 IA consolidation

### Task D1 — One canonical archive surface

**Files:**
- Modify `app/content/page.tsx`
- Update internal links to `/content`

- `app/content/page.tsx` becomes `import { permanentRedirect } from "next/navigation"; export default function Page() { permanentRedirect("/archive"); }` (preserving any `?cursor`/`?tag` by forwarding where sensible).
- Update internal links and nav entries that point at `/content` to point at `/archive`; keep `/tags/[tag]` links working server-side.
- Leave `/library` and `/tags/[tag]` in place; they carry distinct purposes.

**Exit criteria (Part D):** `/content` no longer renders its own marketing-shell catalogue; `/archive` is the single catalogue. No dead link to `/content`.

---

## Part E — Tests + docs close-out

- Update `tests/integration/watch-catalog-page.test.tsx`, `archive-rail.test.tsx`, `watch-player.test.tsx`, `consumer-archive-screens.test.tsx`, `watch-title-page.test.tsx` to the real-data model.
- Add `tests/unit/archive-adapter.test.ts`, `watch-notes.test.ts`, `player-menus.test.tsx`, `content-list-filter.test.ts`.
- Run all four gates; confirm the WP-D exit gate: **no synthetic data remains; `/archive` pages server-side; a11y checks on the player menus**.
- Write `docs/architecture/watch-catalog-slice.md` (the real-data adapter, the facet source of truth, the server-side filter contract) and index it in `docs/architecture/README.md`.
- Update the master workplan §2 WP-D to "done" and record the A9 redirect decision.

---

## Out of scope (this plan)

- Localizing `WatchScreen` (it renders hardcoded English today). Recorded as a risk, not fixed here.
- Account-backed (server-synced) study notes — device-local only (W-D10).
- Any new catalogue taxonomy (a real `category`/`difficulty`/`exclusive` field would need a content/episode schema change and a migration; not requested).
- Read-scaling / replica (WP-F D4).

<!-- END OF DOCUMENT -->
