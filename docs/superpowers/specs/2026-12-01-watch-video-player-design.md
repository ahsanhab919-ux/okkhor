# Watch — video-first player for the All Episodes surface

- **Date:** 2026-12-01
- **Status:** Draft — awaiting spec review
- **Author:** brainstorming session (user-directed)
- **Scope:** consumer-facing episode surfaces only

## 1. Problem

The "All Episodes" surface (`/archive`) is a reading-first experience:

- `/archive` renders `EpisodesScreen`, a 2,333-line literal port of the `okhor-new` archive screen.
- `/archive/[id]` renders `EpisodeDetailScreen`, a **reading-only** bilingual EN/BN reader (`ReaderMode = "split" | "bn" | "en"`, font-size controls, BibTeX/HTML/Markdown exports). It contains no `<video>` element at all.

A real `<video>` player exists, but on a *different* route (`/episodes/[id]` → `EpisodePlayerScreen`), reached from a *second, duplicate* navigation entry (`Episodes`).

The result is two overlapping catalogs with the same content, a reading-only detail page on the surface the navigation calls "All Episodes", and the word "episode" scattered across listings, rails, navigation and toasts.

## 2. Goals

1. Replace the reading-only detail experience with a functional video player.
2. Collapse the two overlapping surfaces and navigation entries into one.
3. Remove redundant "episode" text from the consumer UI.
4. Preserve every existing catalog behaviour (search, filters, save, queue, offline, reminders, progress, scroll restore).
5. Design deliberately for **first-time**, **returning** and **guest** users.
6. Keep playback responsive across all viewports and accessible.

## 3. Non-goals

- Server-side watch-progress sync (no new table, no new API).
- Real offline download caching (no service worker).
- Streaming-provider adapters (`mux`, `cloudflare_stream`) — see §5.
- Hover-preview video on rail cards (no preview assets exist).
- Admin Console copy or internal code-identifier renames.

## 4. Decisions log

| # | Decision | Chosen |
|---|---|---|
| 1 | Two surfaces | **Unify** into one video-first experience |
| 2 | Navigation label | **"Watch"**, single entry; `/episodes` redirects in |
| 3 | Reading content | Demoted to tabs on the title page (Overview / Notes / Paper) |
| 4 | Player chrome | **Custom Netflix-style chrome** (not native controls) |
| 5 | Browse motion | **Hero preview + calm rows** (no hover video) |
| 6 | Rebuild vs. patch | **Rebuild the catalog from scratch**, preserving all behaviour |

## 5. Playback resolution

Every episode in the repository, in every test fixture and in `scripts/seed-episode.ts` uses
`videoProvider: "url"` with a direct MP4 reference. `docs/architecture/episodes-slice.md` states
this explicitly: there is no Mux/Cloudflare-Stream adapter, and "playable" *means* a direct URL.

Today that check is inlined in the `/episodes/[id]` page. It becomes one pure, server-safe unit —
the only place that knows the provider contract:

- **New:** `src/modules/experience/ui/consumer/playback-source.ts`

```ts
export type PlaybackSource = { kind: "file"; src: string } | { kind: "unavailable" };

export function resolvePlaybackSource(episode: {
  videoProvider?: string;
  videoReference?: string;
}): PlaybackSource {
  if (episode.videoProvider === "url" && episode.videoReference) {
    return { kind: "file", src: episode.videoReference };
  }
  return { kind: "unavailable" };
}
```

Any future provider is added here and nowhere else. `kind: "unavailable"` renders the poster state.

## 6. Surfaces and routing

| Route | Today | After |
|---|---|---|
| `/archive` | `EpisodesScreen` replica | **`WatchScreen`** — catalog with hero + rows |
| `/archive/[id]` | `EpisodeDetailScreen` (reader) | **`WatchTitleScreen`** — player + tabs |
| `/episodes` | `EpisodeCatalogScreen` | server `redirect("/archive")` |
| `/episodes/[id]` | `EpisodePlayerScreen` | server `redirect(\`/archive/${id}\`)` |

Redirects are page-level `redirect()` calls in the App Router (not `next.config`), so the shim is
type-checked and testable in the existing route tests.

### 6.1 New files

- `src/modules/experience/ui/consumer/playback-source.ts`
- `src/modules/experience/ui/consumer/watch-state.ts` — typed localStorage helpers (§9)
- `src/modules/experience/ui/consumer/watch-player.tsx` — the player island
- `src/modules/experience/ui/consumer/watch-title-screen.tsx` — title page island
- `src/modules/experience/ui/consumer/watch-screen.tsx` — catalog island
- `src/modules/experience/ui/consumer/catalog-types.ts` — `ArchiveCardItem`, `DisciplineFacet`

### 6.2 Deleted files

- `src/modules/experience/ui/consumer/episodes-screen.tsx`
- `src/modules/experience/ui/consumer/episode-detail-screen.tsx`
- `src/modules/experience/ui/consumer/episode-catalog-screen.tsx`
- `src/modules/experience/ui/consumer/episode-player-screen.tsx`

`ArchiveCardItem` and `DisciplineFacet` currently live in `episodes-screen.tsx` and are imported by
`archive-landing-screen.tsx`, `home-screen.tsx`, `episode-detail-screen.tsx` and
`app/(okhor)/archive/page.tsx`. They move to `catalog-types.ts` and all four importers are updated.

### 6.3 Modified files

- `src/modules/experience/ui/consumer/consumer-shell.tsx` — navigation (§10.1)
- `src/modules/experience/ui/consumer/index.ts` — exports
- `app/(okhor)/archive/page.tsx` — imports, metadata title
- `app/(okhor)/archive/[id]/page.tsx` — full rewrite (§8)
- `app/(okhor)/episodes/page.tsx` — body replaced with `redirect("/archive")`
- `app/(okhor)/episodes/[id]/page.tsx` — body replaced with `redirect(\`/archive/${id}\`)`
- `docs/architecture/episodes-slice.md` — components table and player references
- Existing tests that import the deleted components (e.g. `tests/integration/episode-pages.test.tsx`)
  are updated to target the new surfaces

### 6.4 Kept and modified: `archive-rail.tsx`

`archive-rail.tsx` (~1,200 lines) is the catalog's shared component library, not part of the screen
being replaced: `ArchiveShelfRow` (the row primitive), `ArchiveShowcaseCard`, `SmartImage`,
`ThumbnailProgressOverlay`, `ThumbnailStatusBadge`, `HorizontalScrollControl`, and the helpers
`getThumbnailSeed`, `parseReadCount`, `parseEpisodeDate`, `formatTimestamp`, `getEpisodeWatchStats`,
`isEpisodeWatched`, `getEpisodeStatusBadge`, `getRelatedEpisodes`, `downloadEpisodeMonograph`.

**`WatchScreen` reuses these primitives** rather than re-writing them. The file is modified only where
it produces redundant "episode" text:

- `ArchiveEpisode.episodeCode` ("EPISODE 01"), rendered as the card badge in `ArchiveShowcaseCard`
  (line ~860) and used in the `downloadEpisodeMonograph` export title (lines ~636, ~645, ~677).
  After the rewrite nothing displays it, so the field and its five use sites are **deleted**, and the
  card badge falls back to the discipline.

## 7. Player island (`watch-player.tsx`)

A `"use client"` island. Per ADR-002 it receives plain props only — no entities, no repository types:

```ts
export type WatchPlayerTrack = { language: "bn" | "en"; label: string; src: string };

export type WatchPlayerProps = {
  id: string;
  title: string;
  posterSrc: string;
  source: PlaybackSource;
  captions: WatchPlayerTrack[];
  nextUp?: { id: string; title: string; posterSrc: string };
  autoplayMuted?: boolean; // hero only
  compact?: boolean;       // hero variant, no full chrome
};
```

### 7.1 Chrome

Back chevron + title (top), centred −10s / play-pause / +10s, and a bottom bar: scrubber with
buffered track and hover time tooltip, current/total time, volume + mute, speed menu
(0.5/0.75/1/1.25/1.5/2), captions menu built from `captions`, picture-in-picture, fullscreen.
Chrome auto-hides after 3s of no pointer movement while playing; any pointer movement, tap or
keypress restores it.

### 7.2 Keyboard

`space`/`k` play-pause · `←`/`→` and `j`/`l` ±10s · `↑`/`↓` volume · `m` mute · `f` fullscreen ·
`c` captions · `0`–`9` seek to 0–90%.

### 7.3 Next up

A "Next up" card appears in the final 20 seconds; on `ended` the island pushes `/archive/{nextUp.id}`.

### 7.4 Preserved states

- `members_only` + unauthenticated → poster + sign-in prompt, **no player mounted**.
- `source.kind === "unavailable"` or a media error → poster + "This video is not available yet."
- Bilingual EN/BN captions remain real `<track>` elements, so native caption rendering keeps working.
  Bangla stays the default track, as today.

### 7.5 Responsive

16:9 via `aspect-video`. Under `sm`, volume and speed collapse into an overflow menu and the
scrubber keeps a 44px touch target; chrome never overlaps at 320px.

### 7.6 Accessibility

Every control is a labelled `<button>`; the scrubber is an `<input type="range">` with `aria-label`
and `aria-valuetext`. Focus-visible rings on all controls. Captions are toggleable from the keyboard.
`prefers-reduced-motion: reduce` disables chrome transitions and all autoplay.

## 8. Title page (`app/(okhor)/archive/[id]/page.tsx`)

The server page resolves the episode, its source paper (`getPublishedItem`), related episodes,
`initialSaved`, `isAuthenticated`, and maps caption tracks to `WatchPlayerTrack[]`, then renders
`WatchTitleScreen`.

- `WatchPlayer` at the top.
- Tabs, defaulting to **Overview**:
  - **Overview** — synopsis, editorial brief, source-paper card.
  - **Notes** — the bilingual EN/BN notes.
  - **Paper** — the paper's bilingual summary plus the BibTeX / HTML / Markdown exports moved over
    from the old reader, so no capability is lost.
- Save-to-library button reusing `POST /api/library/items` and `DELETE /api/library/items/{id}`.
- **More like this** row of related episodes.

**On "no reading-only mode remains accessible":** video is the default view; reading is one
explicitly chosen tab inside a video-first page, never a standalone reading surface. The old
`ReaderMode` toggle and font-size controls are deleted, so no reading-only state is reachable.

`generateMetadata` → `` `${episode.title} · Okkhor` `` — the `"Episode · Okkhor"` fallback disappears
with the deleted route.

## 9. First-time, returning and guest users

This section is the reason the personal rows change from synthetic to real. The current catalog seeds
*fake* resume positions and a *fake* queue on first load — `seedWatchProgress` invents 35%/62%/82%
progress on three episodes and `seedIds(episodes, [3, 6])` invents a queue. A first-time visitor
therefore sees fabricated state, and nothing persists between visits.

### 9.1 Storage

Device-local, versioned keys (matching the existing `okkhor-release-reminders-v1` convention):

| Key | Shape | Written by |
|---|---|---|
| `okkhor-watch-progress-v1` | `{ [episodeId]: { positionSeconds, durationSeconds, updatedAt } }` | player, throttled to ~5s |
| `okkhor-up-next-v1` | `string[]` ordered ids | catalog queue actions |
| `okkhor-offline-v1` | `string[]` ids | catalog offline actions |
| `okkhor-release-reminders-v1` | `string[]` ids | **unchanged, reused** |
| `okkhor-archive-scroll-y` | number | **unchanged, reused** |

`seedWatchProgress` and `seedIds` are removed. My List stays server-backed via
`/api/library/items` for signed-in users.

### 9.2 Behaviour matrix

| | First-time | Returning | Guest (signed out) |
|---|---|---|---|
| Hero | Newest published release, "Play" | The in-progress episode if any (billboard + progress bar, "Resume"), else newest | Same as first-time, newest release, poster only |
| Continue Watching | **Row hidden** | Sorted by `updatedAt` desc; entries ≥95% complete drop out | Row shown if device has progress |
| Up Next | **Row hidden** | The saved queue | Row shown if device has a queue |
| My List | **Row hidden** | Server-backed saved items | Hidden; the save action shows the existing sign-in prompt |
| Offline filter | Inactive until the device holds at least one entry | Device-local list | Device-local list |
| Coming Soon | Row hidden when empty | Shown when reminders exist | Same |
| Hero autoplay preview | Muted preview after a delay | Same | Same |

Rules: **a row with no items is never rendered**, so a first-time visitor sees a clean hero + New
Releases + By Discipline rather than six empty rails. Progress is written only through real playback,
so resume positions are always real.

### 9.3 Deliberate behaviour change

Replacing synthetic seeding with real persistence is a conscious amendment to "preserve all existing
behaviour": the *features* (Resume Watching, Up Next, Offline) all survive, but their *demo data*
does not. Preserving the fabricated values would directly contradict the first-time/returning
requirement. This is called out here for explicit review.

## 10. Catalog (`watch-screen.tsx`)

Props are unchanged from today's `EpisodesScreen` — `items`, `disciplines`, `initialQuery`,
`initialSavedIds`, `initialTag`, `isAuthenticated` — so `app/(okhor)/archive/page.tsx` barely moves.

- **Heading.** The page `<h1>` reads `Watch` when no discipline filter is active, and the active
  discipline name when one is. This replaces the removed `Paper-backed episodes` heading.
- **Hero.** Keeps the existing `heroIndex` / `heroPaused` carousel. The active slide autoplays
  **muted** after 3 seconds of no interaction, with `preload="metadata"` — at most one video
  request, cancelled on user interaction, and poster-only under `prefers-reduced-motion` or when the
  source is unavailable.
- **Rows.** The existing rail set is preserved and re-ordered into Netflix priority, each a
  `ArchiveShelfRow` with chevron paging:

  | Today | After |
  |---|---|
  | Resume Watching | Continue Watching |
  | Free Samples | Free to Watch |
  | Trending | Trending Now |
  | Latest Episodes | New Releases |
  | Okkhor Exclusives | Okkhor Exclusives (unchanged) |
  | Coming Soon Premieres | Coming Soon |
  | the 13 discipline rails | **kept as-is** — already genre-shaped rows |
  | Energy Science / battery spotlights | **kept as-is** |
  | "Up Next Study Queue" strip + `Up Next Queue` sidebar filter | Up Next |
  | Quick-Peek preview modal | **kept as-is**, minus the `Watch Episode` tooltip |
  | *(no such row today)* | **My List — new**, over the existing server-backed saved set (`initialSavedIds`, `POST`/`DELETE /api/library/items`). The only row added; it is the returning-user row Netflix leads with, and hides when empty |
- **Cards.** Static poster, title, duration, discipline; hover reveals a metadata overlay with a play
  affordance. No hover video.
- **Preserved, same APIs and keys.** Search + scope + sort, difficulty/duration filters, offline-only,
  unwatched-only, library save (`/api/library/items`), Up Next queue, offline list, release reminders,
  watch progress, scroll restore (`okkhor-archive-scroll-y`), back-to-top, mobile filter drawer.

### 10.1 Navigation

`consumer-shell.tsx` drops `{ href: "/episodes", label: "Episodes", icon: "play_circle" }` and
relabels `{ href: "/archive" }` to **"Watch"**, leaving six entries: Home · Watch · Scholars ·
Community · Sessions · Library.

## 11. Copy purge

Consumer-visible strings only.

| Where | Before | After |
|---|---|---|
| Nav | `All Episodes`, `Episodes` | `Watch` (one entry) |
| Catalog | eyebrow `Episodes` | removed — no eyebrow |
| Catalog | H1 `Paper-backed episodes` | `Watch`, or the active discipline name when filtered (§10) |
| Catalog empty | `No episodes published yet` / `The editorial team is preparing the first episode.` | `Nothing published yet` / `The editorial team is preparing the first release.` |
| Rail | `Latest Episodes` | `New Releases` |
| Rail | `Up Next Queue` | `Up Next` |
| Title page | `All episodes` | `Back to Watch` |
| Title page | `This episode is for members` | `This video is for members` |
| Title page | `More episodes` | `More like this` |
| Toast | `Cached {code} for offline reading.` | `Saved {code} for offline viewing.` |
| Metadata | `All Episodes · Okkhor` | `Watch · Okkhor` |

**Boundary.** The Admin Console keeps its staff-facing wording ("Video provider", "Episodes" studio
heading) — it is not the consumer user interface. Module names, file names and type names under
`src/modules/episodes/**` are also untouched; they are code, not UI text.

## 12. Testing and verification

### 12.1 Unit
- `tests/unit/playback-source.test.ts` — `url` + reference → `{ kind: "file" }`; missing reference,
  other provider, or no provider → `{ kind: "unavailable" }`.

### 12.2 Integration (Vitest + RTL)
- Catalog chrome — navigation, page heading, rail labels, empty states, toasts — contains no
  case-insensitive "episode". The assertion targets those chrome nodes by role rather than the entire
  page body, because research summaries in the seed data are outside this change's control.
- First-time user (empty storage): Continue Watching, Up Next, My List and Offline rows are absent;
  hero is the newest release.
- Returning user (seeded `okkhor-watch-progress-v1`): Continue Watching appears, ordered by
  `updatedAt`, and an entry at ≥95% is excluded.
- Title page renders a `<video>` with the expected `src`, one `<track>` per caption, all three tabs,
  and **no** `ReaderMode` control.
- `members_only` + unauthenticated → no `<video>`; sign-in prompt present.
- Keyboard shortcuts change playback state; the scrubber is a labelled range input.
- `/episodes` and `/episodes/[id]` each respond with a redirect to their `/archive` equivalent.
- Navigation renders six links and no "Episodes".

### 12.3 Live pass
Run the dev server and check `/`, `/archive`, `/archive/{id}`, `/episodes`, `/episodes/{id}`: the MP4
plays, captions load, the redirect resolves, and a case-insensitive search of the rendered HTML for
`episode` yields no consumer-visible occurrence.

### 12.4 Gates
`npm run typecheck`, `npm run lint`, `npm test` and `npm run build` all green. Baselines to preserve:
typecheck 0, lint 0, **896 passed | 4 skipped** across 900 tests.

## 13. Risks

| Risk | Mitigation |
|---|---|
| Rebuild drops a catalog behaviour | §12.2 per-behaviour tests; §9 behaviour matrix |
| Custom chrome regresses accessibility | Labelled buttons, range-input scrubber, keyboard map, focus-visible, reduced-motion |
| Hero autoplay costs bandwidth | One muted request, `preload="metadata"`, poster-only under reduced-motion |
| Deep links to `/episodes/{id}` break | Server redirect preserves the path |
| Deleting the reader loses exports | BibTeX/HTML/Markdown move to the Paper tab |
| Deleting `episodes-screen.tsx` breaks type imports | `ArchiveCardItem`/`DisciplineFacet` move to `catalog-types.ts`; four importers updated |

## 14. Open questions

None outstanding. Decision 6 (rebuild from scratch) knowingly supersedes the earlier requirement to
keep the `okhor-new` screen as a literal replica.
