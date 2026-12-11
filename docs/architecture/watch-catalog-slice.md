# Watch catalog slice — real-data adapter + server-side filtering

The `/archive` "Watch" catalog is the single canonical archive surface. It renders the app's real
published monographs as episode-oriented cards, and it resolves every catalogue-wide facet (query,
topic, discipline, ordering, pagination) on the server. This document records the three contracts
that keep that promise: the **real-data adapter**, the **facet source of truth**, and the
**server-side filter contract**.

Status: `Implemented` (workstream WP-D; audit items A6, A7, A9, A10).

---

## 1. Surfaces — one canonical archive (A9)

Three previously overlapping surfaces were consolidated into one:

| Surface | Before | After |
| --- | --- | --- |
| `/archive` | the video catalog (client-side filter only) | **the canonical catalog** — server-filtered, real data |
| `/content` | a second public list of content items | **`permanentRedirect("/archive")`**, forwarding `tag` and `cursor` |
| `/library` | saved items | unchanged — the member's saved list, not a browse surface |

`/content/[id]` (item detail) and the `/admin*/content` routes are **not** catalogue surfaces and were
left in place. The A9 redirect lives in [app/(site)/[locale]/content/page.tsx](../../app/(site)/[locale]/content/page.tsx); every
internal link that pointed at the old list now points at `/archive`.

## 2. The real-data adapter (A6)

`toArchiveEpisodes(items, episodeFacetsByItemId)` in
[watch-screen.tsx](../../src/modules/experience/ui/consumer/watch-screen.tsx) maps a real
`ArchiveCardItem` (plus its `ArchiveItemFacet`) to the `okhor-new` `ArchiveEpisode` view model. It is
**exported** so it can be unit-tested in isolation
([tests/unit/archive-adapter.test.ts](../../tests/unit/archive-adapter.test.ts)).

Every catalogue attribute is derived from real data — nothing is synthesized from the item id or its
position in the list:

| `ArchiveEpisode` field | Source of truth |
| --- | --- |
| `discipline` | `facet.discipline?.trim()` → else `item.tags[0]` → else `"General"` |
| `duration` | `facet.durationSeconds` only (rounded to minutes); **absent** when no episode reports a runtime |
| `isFree` | `facet.accessLevel === "free"` |
| `summary` | `item.abstract` → else `item.summaryBn` → else `item.title` |
| `keyTakeaways` | sentences (≥ 40 chars) split from `summary`, capped at 3 |
| `sections[0].banglaNote` | `item.summaryBn` |
| `sections[0].citation` | `item.sourceUrl` |
| `image` | `resolveResearchCover(item)` — the deterministic keyword/hash cover picker |
| `audioDurationSeconds` | `facet.durationSeconds ?? 0` |

The removed synthetic rails (`index % 4`, "first 6", `index % 7`) and the hash-assigned
discipline/category/difficulty are gone; a monograph with no published episode shows an **unknown**
runtime and degrades to a neutral discipline rather than an invented one. Personal state (resume
position, Up Next queue, offline list) lives on the device via `watch-state`, so a first-time visitor
sees no fabricated progress.

## 3. The facet source of truth

The page composes three real reads in
[`app/(site)/[locale]/archive/page.tsx`](../../app/(site)/[locale]/archive/page.tsx):

- **`listPublishedItems({ limit, cursor, query, discipline, sort })`** — the filtered keyset read
  (default path). Cursor is base64url of `publishedAt|id`, ordered `publishedAt` desc then `id` desc.
- **`listPublishedItemsByTag(tag, { limit })`** — the dedicated by-tag browse; a tag browse has no
  keyset cursor.
- **`listDistinctPublishedTags()`** — the tag facets (the sidebar's topic index).
- **`listPublishedEpisodes({ limit })`** — the discipline facets and the per-item facets, both grouped
  from the **real published episodes**, so the discipline rail, access filter, length filter and
  duration sort reflect the video that actually plays.

`episodeFacetsByItemId` is the `Map<itemId, ArchiveItemFacet>` built once by the page and handed to the
adapter; `ArchiveItemFacet` (in
[catalog-types.ts](../../src/modules/experience/ui/consumer/catalog-types.ts)) is the typed contract
between the episode read and the catalog view model.

## 4. The server-side filter contract (A7)

The catalog no longer loads 50 items and filters them in the browser. **Catalogue-wide facets live in
the URL and are resolved by the server**; the client island keeps only device-local facets (saved,
offline, queue, unwatched, resume).

URL parameters (all optional, all trimmed server-side):

| Param | Meaning | Handling |
| --- | --- | --- |
| `q` | free-text search | passed to `listPublishedItems({ query })` |
| `tag` | topic browse | served by `listPublishedItemsByTag`; no cursor |
| `discipline` | discipline filter | passed to `listPublishedItems({ discipline })` |
| `sort` | ordering — `newest` \| `oldest` \| `title` | `resolveSort`; anything else → `newest` |
| `cursor` | keyset page cursor | passed to `listPublishedItems({ cursor })` |

- The **GET form** in the island owns search + sort and navigates to `/archive?...` on submit; the
  discipline/topic rail entries are server-round-trip `<Link>`s built by `buildArchiveHref`.
- **"Load more monographs"** is a `Link` to `/archive?...&cursor=<nextCursor>`, rendered only when the
  server returned a `nextCursor`. A `title` ordering intentionally disables the publish-instant keyset,
  so `title` sorts never render "Load more".
- The client keeps `selectedFilter` for the device-local All/Free/Offline/Unwatched chips; the
  catalogue-wide selection is reflected in the heading and chips via the typed `initial*` props
  (`ADR-002`: user-facing copy resolved server-side).

## 5. Player accessibility (A10)

The player side of WP-D lives on the same screen and in
[watch-player.tsx](../../src/modules/experience/ui/consumer/watch-player.tsx) /
[player-menus.tsx](../../src/modules/experience/ui/consumer/player-menus.tsx): a captions **language
menu** (not just a toggle), a buffered-track indicator with tooltip, persistent study notes
([watch-notes.ts](../../src/modules/experience/ui/consumer/watch-notes.ts)), and ARIA `menu` semantics
for the speed control. Covered by
[player-menus.test.tsx](../../tests/unit/player-menus.test.tsx),
[watch-notes.test.ts](../../tests/unit/watch-notes.test.ts) and
[watch-player.test.tsx](../../tests/integration/watch-player.test.tsx).
