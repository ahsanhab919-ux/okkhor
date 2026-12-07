# Plan: Watch — video-first player for the All Episodes surface

Source: `docs/superpowers/specs/2026-12-01-watch-video-player-design.md`
Created: 2026-12-01
Status: ready for execution

## Summary

Replace the reading-only `/archive/[id]` experience with a video-first title page, collapse the
duplicate `/archive` and `/episodes` catalogs into one `Watch` surface, purge consumer-visible
"episode" wording, and replace the catalog's fabricated resume/queue state with real device-local
persistence so first-time, returning and guest visitors each get a correct experience. The player is
a custom Netflix-style chrome island built on plain props (`ADR-002`); the catalog keeps every
existing behaviour but is rebuilt from `archive-rail.tsx` primitives.

## Files (whole-plan)

- Create:
  - `src/modules/experience/ui/consumer/playback-source.ts`
  - `src/modules/experience/ui/consumer/watch-state.ts`
  - `src/modules/experience/ui/consumer/catalog-types.ts`
  - `src/modules/experience/ui/consumer/watch-player.tsx`
  - `src/modules/experience/ui/consumer/watch-title-screen.tsx`
  - `src/modules/experience/ui/consumer/watch-screen.tsx`
  - `tests/unit/playback-source.test.ts`
  - `tests/unit/watch-state.test.ts`
  - `tests/unit/catalog-types.test.ts`
  - `tests/integration/archive-rail.test.tsx`
  - `tests/integration/watch-player.test.tsx`
  - `tests/integration/watch-title-page.test.tsx`
  - `tests/integration/watch-catalog-page.test.tsx`
  - `tests/integration/consumer-navigation.test.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/archive-rail.tsx`
  - `src/modules/experience/ui/consumer/episodes-screen.tsx`
  - `src/modules/experience/ui/consumer/archive-landing-screen.tsx`
  - `src/modules/experience/ui/consumer/home-screen.tsx`
  - `src/modules/experience/ui/consumer/episode-detail-screen.tsx`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/ui/consumer/consumer-shell.tsx`
  - `app/(okhor)/archive/page.tsx`
  - `app/(okhor)/archive/[id]/page.tsx`
  - `app/(okhor)/episodes/page.tsx`
  - `app/(okhor)/episodes/[id]/page.tsx`
  - `tests/integration/episode-pages.test.tsx`
  - `docs/architecture/episodes-slice.md`
- Delete:
  - `src/modules/experience/ui/consumer/episodes-screen.tsx`
  - `src/modules/experience/ui/consumer/episode-detail-screen.tsx`
  - `src/modules/experience/ui/consumer/episode-catalog-screen.tsx`
  - `src/modules/experience/ui/consumer/episode-player-screen.tsx`
  - `app/(okhor)/episodes/episode-view.ts`

## Decomposition

- Task 1: Playback resolver — code-implementer — ~3 min — Files: `playback-source.ts`, `tests/unit/playback-source.test.ts`
- Task 2: Device-local watch state — code-implementer — ~5 min — Files: `watch-state.ts`, `tests/unit/watch-state.test.ts`
- Task 3: Extract catalog types — code-implementer — ~4 min — Files: `catalog-types.ts`, `episodes-screen.tsx`, `archive-landing-screen.tsx`, `home-screen.tsx`, `episode-detail-screen.tsx`, `tests/unit/catalog-types.test.ts`
- Task 4: De-episode the archive primitives — code-implementer — ~5 min — Files: `archive-rail.tsx`, `tests/integration/archive-rail.test.tsx`
- Task 5: The player island — code-implementer — ~5 min — Files: `watch-player.tsx`, `tests/integration/watch-player.test.tsx`
- Task 6: Title page — code-implementer — ~5 min — Files: `watch-title-screen.tsx`, `app/(okhor)/archive/[id]/page.tsx`, `tests/integration/watch-title-page.test.tsx`
- Task 7: Catalog — code-implementer — ~5 min — Files: `watch-screen.tsx`, `app/(okhor)/archive/page.tsx`, `tests/integration/watch-catalog-page.test.tsx`
- Task 8: Retire `/episodes` — code-implementer — ~4 min — Files: `app/(okhor)/episodes/page.tsx`, `app/(okhor)/episodes/[id]/page.tsx`, `app/(okhor)/episodes/episode-view.ts`, `tests/integration/episode-pages.test.tsx`
- Task 9: Swap exports, navigation and remove legacy screens — code-implementer — ~5 min — Files: `index.ts`, `consumer-shell.tsx`, `tests/integration/consumer-navigation.test.tsx`, 3 deleted screens, `docs/architecture/episodes-slice.md`
- Task 10: Whole-repo verification — verifier — ~5 min — Files: none

No file appears in more than one Task. Tasks 6 and 7 import the new screens by direct module path
(an established pattern — `episode-view.ts` already imports `cover-art` directly), so the
`index.ts` barrel is owned solely by Task 9.

Two ordering constraints hold across Tasks, both one-directional and satisfied by running the Tasks
in numeric order:

- Task 4 removes `episodeCode` from `ArchiveEpisode` (the interface) while `episodes-screen.tsx`
  still reads that field. Task 4's Step 4 runs only its own test file, never `tsc`, so the gap is
  never executed. **Task 7 closes the gap** by deleting every `episodeCode` read site as part of the
  rename to `watch-screen.tsx`. Do not run a repo-wide `tsc` between Task 4 and Task 7.
- Task 8 deletes `app/(okhor)/episodes/episode-view.ts`, the last importer of
  `EpisodeCardSummary`. **Task 9 then deletes the file that declares it.**

---

## Task 1: Playback resolver

Owner: code-implementer
Estimated: 3 min

### Files

- Create: `src/modules/experience/ui/consumer/playback-source.ts`
- Modify: none
- Test: `tests/unit/playback-source.test.ts`

### Step 1: Write the failing test

File: `tests/unit/playback-source.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { resolvePlaybackSource } from "@/src/modules/experience/ui/consumer/playback-source";

describe("resolvePlaybackSource", () => {
  it("resolves a url provider with a reference to a playable file", () => {
    expect(
      resolvePlaybackSource({
        videoProvider: "url",
        videoReference: "https://cdn.example.test/episode-1.mp4",
      }),
    ).toEqual({ kind: "file", src: "https://cdn.example.test/episode-1.mp4" });
  });

  it("returns unavailable when a url provider carries no reference", () => {
    expect(resolvePlaybackSource({ videoProvider: "url" })).toEqual({ kind: "unavailable" });
  });

  it("returns unavailable for a provider with no adapter", () => {
    expect(resolvePlaybackSource({ videoProvider: "mux", videoReference: "abc123" })).toEqual({
      kind: "unavailable",
    });
  });

  it("returns unavailable when no provider is recorded", () => {
    expect(resolvePlaybackSource({})).toEqual({ kind: "unavailable" });
  });
});
```

Why: it pins the single provider contract the title page and the player both depend on, including the
fallback for providers that have no adapter yet.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/playback-source.test.ts`

Expected output:
```
FAIL  tests/unit/playback-source.test.ts
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/playback-source" from "tests/unit/playback-source.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/experience/ui/consumer/playback-source.ts`

```ts
/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 */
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

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/playback-source.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/playback-source.test.ts (4 tests)
  ✓ resolvePlaybackSource > resolves a url provider with a reference to a playable file
Test Files  1 passed (1)
      Tests  4 passed (4)
```

### Step 5: Commit

Message:
```
feat(watch): add playback source resolver for episode providers
```

Files staged: `src/modules/experience/ui/consumer/playback-source.ts`, `tests/unit/playback-source.test.ts`

---

## Task 2: Device-local watch state

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/experience/ui/consumer/watch-state.ts`
- Modify: none
- Test: `tests/unit/watch-state.test.ts`

### Step 1: Write the failing test

File: `tests/unit/watch-state.test.ts`

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import {
  COMPLETION_RATIO,
  OFFLINE_KEY,
  UP_NEXT_KEY,
  WATCH_PROGRESS_KEY,
  clearWatchProgress,
  isResumable,
  readOffline,
  readUpNext,
  readWatchProgress,
  writeOffline,
  writeUpNext,
  writeWatchProgress,
} from "@/src/modules/experience/ui/consumer/watch-state";

describe("device-local watch state", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("reports empty state before this device has watched anything", () => {
    expect(readWatchProgress()).toEqual({});
    expect(readUpNext()).toEqual([]);
    expect(readOffline()).toEqual([]);
  });

  it("records a resume position under the versioned progress key", () => {
    writeWatchProgress("ep-1", 120, 600);

    const stored = JSON.parse(window.localStorage.getItem(WATCH_PROGRESS_KEY) ?? "{}");

    expect(stored["ep-1"].positionSeconds).toBe(120);
    expect(stored["ep-1"].durationSeconds).toBe(600);
    expect(typeof stored["ep-1"].updatedAt).toBe("string");
  });

  it("clamps a playhead to the runtime", () => {
    writeWatchProgress("ep-1", 900, 600);

    expect(readWatchProgress()["ep-1"].positionSeconds).toBe(600);
  });

  it("removes a stored position", () => {
    writeWatchProgress("ep-1", 120, 600);
    clearWatchProgress("ep-1");

    expect(readWatchProgress()).toEqual({});
  });

  it("refuses to resume a playhead past the completion ratio", () => {
    const finished = { positionSeconds: 600 * COMPLETION_RATIO, durationSeconds: 600, updatedAt: "x" };
    const partial = { positionSeconds: 100, durationSeconds: 600, updatedAt: "x" };

    expect(isResumable(finished)).toBe(false);
    expect(isResumable(partial)).toBe(true);
    expect(isResumable(undefined)).toBe(false);
  });

  it("ignores progress that is not valid JSON", () => {
    window.localStorage.setItem(WATCH_PROGRESS_KEY, "{not json");

    expect(readWatchProgress()).toEqual({});
  });

  it("round-trips the up next queue", () => {
    writeUpNext(["a", "b"]);

    expect(JSON.parse(window.localStorage.getItem(UP_NEXT_KEY) ?? "[]")).toEqual(["a", "b"]);
    expect(readUpNext()).toEqual(["a", "b"]);
  });

  it("round-trips the offline list and drops non-string entries", () => {
    window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(["a", 7, null, "b"]));

    expect(readOffline()).toEqual(["a", "b"]);

    writeOffline(["c"]);

    expect(readOffline()).toEqual(["c"]);
  });
});
```

Why: it proves resume positions are written and read back through the versioned device key, that a
finished title drops out of Continue Watching, and that corrupt storage degrades to empty state.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/watch-state.test.ts`

Expected output:
```
FAIL  tests/unit/watch-state.test.ts
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/watch-state" from "tests/unit/watch-state.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/experience/ui/consumer/watch-state.ts`

```ts
/**
 * Device-local watch state, keyed to match the existing `okkhor-release-reminders-v1` convention.
 * Every reader tolerates absent, malformed or unavailable storage so a server render and a browser
 * with storage disabled both degrade to "no local state" instead of throwing.
 */

export const WATCH_PROGRESS_KEY = "okkhor-watch-progress-v1";
export const UP_NEXT_KEY = "okkhor-up-next-v1";
export const OFFLINE_KEY = "okkhor-offline-v1";

/** A title counts as finished once this share of its runtime has played. */
export const COMPLETION_RATIO = 0.95;

/** The resume position stored for one title on this device. */
export type WatchProgressEntry = {
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
};

export type WatchProgressMap = Record<string, WatchProgressEntry>;

function storage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const store = storage();
  if (!store) {
    return null;
  }

  const raw = store.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const store = storage();
  if (!store) {
    return;
  }

  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // A full or disabled quota must never interrupt playback.
  }
}

/** True when a stored position is worth offering to resume. */
export function isResumable(entry: WatchProgressEntry | undefined): boolean {
  if (!entry) {
    return false;
  }

  if (entry.positionSeconds <= 0 || entry.durationSeconds <= 0) {
    return false;
  }

  return entry.positionSeconds < entry.durationSeconds * COMPLETION_RATIO;
}

export function readWatchProgress(): WatchProgressMap {
  const raw = readJson(WATCH_PROGRESS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const result: WatchProgressMap = {};

  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") {
      continue;
    }

    const entry = value as Record<string, unknown>;
    if (
      typeof entry.positionSeconds === "number" &&
      typeof entry.durationSeconds === "number" &&
      typeof entry.updatedAt === "string"
    ) {
      result[id] = {
        positionSeconds: entry.positionSeconds,
        durationSeconds: entry.durationSeconds,
        updatedAt: entry.updatedAt,
      };
    }
  }

  return result;
}

export function writeWatchProgress(
  id: string,
  positionSeconds: number,
  durationSeconds: number,
): void {
  if (!id || durationSeconds <= 0) {
    return;
  }

  const map = readWatchProgress();
  map[id] = {
    positionSeconds: Math.max(0, Math.min(positionSeconds, durationSeconds)),
    durationSeconds,
    updatedAt: new Date().toISOString(),
  };

  writeJson(WATCH_PROGRESS_KEY, map);
}

export function clearWatchProgress(id: string): void {
  const map = readWatchProgress();
  if (!(id in map)) {
    return;
  }

  delete map[id];
  writeJson(WATCH_PROGRESS_KEY, map);
}

function readIdList(key: string): string[] {
  const raw = readJson(key);
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((value): value is string => typeof value === "string");
}

export function readUpNext(): string[] {
  return readIdList(UP_NEXT_KEY);
}

export function writeUpNext(ids: string[]): void {
  writeJson(UP_NEXT_KEY, ids);
}

export function readOffline(): string[] {
  return readIdList(OFFLINE_KEY);
}

export function writeOffline(ids: string[]): void {
  writeJson(OFFLINE_KEY, ids);
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/watch-state.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/watch-state.test.ts (8 tests)
Test Files  1 passed (1)
      Tests  8 passed (8)
```

### Step 5: Commit

Message:
```
feat(watch): persist resume, up-next and offline state per device
```

Files staged: `src/modules/experience/ui/consumer/watch-state.ts`, `tests/unit/watch-state.test.ts`

---

## Task 3: Extract catalog types

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/experience/ui/consumer/catalog-types.ts`
- Modify: `src/modules/experience/ui/consumer/episodes-screen.tsx`, `src/modules/experience/ui/consumer/archive-landing-screen.tsx`, `src/modules/experience/ui/consumer/home-screen.tsx`, `src/modules/experience/ui/consumer/episode-detail-screen.tsx`
- Test: `tests/unit/catalog-types.test.ts`

### Step 1: Write the failing test

File: `tests/unit/catalog-types.test.ts`

```ts
import { describe, expect, it } from "vitest";

import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";

describe("catalog types", () => {
  it("describes a published monograph card with server-resolved fields", () => {
    const item: ArchiveCardItem = {
      id: "item-1",
      title: "Abrupt weakening of deep Atlantic circulation",
      abstract: "Pa/Th records from three cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের কোরগুলো AMOC-এর দুর্বলতা দেখায়।",
      tags: ["oceanography", "climate"],
      sourceLanguage: "en",
      authorName: "Okkhor Editorial Fellow",
      publishedAt: "2026-03-12T00:00:00.000Z",
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
    };

    expect(item.tags).toHaveLength(2);
    expect(item.authorName).toBe("Okkhor Editorial Fellow");
  });

  it("describes a discipline facet with its published count", () => {
    const facet: DisciplineFacet = { name: "oceanography", count: 3 };

    expect(facet.name).toBe("oceanography");
    expect(facet.count).toBe(3);
  });
});
```

Why: it pins the two shapes the catalog and the `/archive` server page exchange, and fails at import
resolution while they still live inside the 2,333-line replica.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/catalog-types.test.ts`

Expected output:
```
FAIL  tests/unit/catalog-types.test.ts
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/catalog-types" from "tests/unit/catalog-types.test.ts". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/experience/ui/consumer/catalog-types.ts`
- Modify: `src/modules/experience/ui/consumer/episodes-screen.tsx` (replace the two type declarations at lines 27-45 with a re-export)
- Modify: `src/modules/experience/ui/consumer/archive-landing-screen.tsx` (line 9), `home-screen.tsx` (line 6), `episode-detail-screen.tsx` (line 9)

`src/modules/experience/ui/consumer/catalog-types.ts`:

```ts
/** A published monograph as the archive catalog presents it. */
export type ArchiveCardItem = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  tags: string[];
  sourceLanguage: string;
  authorId?: string;
  authorName: string;
  publishedAt: string;
  sourceUrl?: string;
};

/** A discipline (the archive's topical index) with how many published monographs carry it. */
export type DisciplineFacet = {
  name: string;
  count: number;
};
```

In `src/modules/experience/ui/consumer/episodes-screen.tsx`, delete lines 28-45 (the
`export type ArchiveCardItem = { ... }` and `export type DisciplineFacet = { ... }` blocks, keeping the
`/** A published monograph as the archive catalog presents it. */` and
`/** A discipline (the archive's topical index) ... */` doc comments above their new home) and add
this import next to the existing `import { resolveResearchCover } from "./cover-art";` line:

```ts
import type { ArchiveCardItem, DisciplineFacet } from "./catalog-types";

export type { ArchiveCardItem, DisciplineFacet };
```

In `src/modules/experience/ui/consumer/archive-landing-screen.tsx` line 9, replace:

```ts
import type { ArchiveCardItem } from "./episodes-screen";
```

with:

```ts
import type { ArchiveCardItem } from "./catalog-types";
```

In `src/modules/experience/ui/consumer/home-screen.tsx` line 6, replace:

```ts
import type { ArchiveCardItem } from "./episodes-screen";
```

with:

```ts
import type { ArchiveCardItem } from "./catalog-types";
```

In `src/modules/experience/ui/consumer/episode-detail-screen.tsx` line 9, replace:

```ts
import type { ArchiveCardItem } from "./episodes-screen";
```

with:

```ts
import type { ArchiveCardItem } from "./catalog-types";
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/catalog-types.test.ts` (same as Step 2)

Expected output:
```
✓ tests/unit/catalog-types.test.ts (2 tests)
Test Files  1 passed (1)
      Tests  2 passed (2)
```

Then confirm nothing else broke: `npx tsc --noEmit`

Expected output:
```
(no output, exit code 0)
```

### Step 5: Commit

Message:
```
refactor(watch): move catalog view types into their own module
```

Files staged: `src/modules/experience/ui/consumer/catalog-types.ts`, `src/modules/experience/ui/consumer/episodes-screen.tsx`, `src/modules/experience/ui/consumer/archive-landing-screen.tsx`, `src/modules/experience/ui/consumer/home-screen.tsx`, `src/modules/experience/ui/consumer/episode-detail-screen.tsx`, `tests/unit/catalog-types.test.ts`

---

## Task 4: De-episode the archive primitives

Owner: code-implementer
Estimated: 5 min

### Files

- Create: none
- Modify: `src/modules/experience/ui/consumer/archive-rail.tsx`
- Test: `tests/integration/archive-rail.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/archive-rail.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  ArchiveShowcaseCard,
  type ArchiveEpisode,
} from "@/src/modules/experience/ui/consumer/archive-rail";

const EPISODE: ArchiveEpisode = {
  id: "ep-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "Oceanography",
  category: "Science",
  duration: "7m 00s",
  difficulty: "Beginner",
  rating: 4.6,
  authors: "Dr. Samira Karim",
  scholarId: "scholar-1",
  date: "2026-03-12",
  reads: "1.2k",
  image: "/images/archive-hero.jpg",
  summary: "Pa/Th records from three cores show an abrupt AMOC slowdown.",
  keyTakeaways: [],
  sections: [],
  audioDurationSeconds: 420,
};

function noop() {}

function renderCard() {
  return render(
    <ArchiveShowcaseCard
      episode={EPISODE}
      isSaved={false}
      isQueued={false}
      isOfflineCached={false}
      onCardClick={noop}
      onPlayClick={noop}
      onPreviewClick={noop}
      onToggleSave={noop}
      onToggleQueue={noop}
      onToggleOffline={noop}
    />,
  );
}

describe("archive showcase card", () => {
  it("falls back to the discipline badge when no badge text is supplied", () => {
    renderCard();

    expect(screen.queryByText(/EPISODE/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("Oceanography").length).toBeGreaterThan(0);
  });

  it("exposes no tooltip containing the word episode", () => {
    renderCard();

    expect(screen.queryByTitle(/episode/i)).not.toBeInTheDocument();
  });

  it("names the play affordance as watch or resume", () => {
    renderCard();

    expect(
      screen.getByRole("button", { name: /^(Watch|Resume) Why did the deep Atlantic/i }),
    ).toBeInTheDocument();
  });
});
```

Why: it locks in that the shared card no longer renders an `EPISODE 01` chip, carries no
"episode" tooltip, and still exposes an accessible play affordance.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/archive-rail.test.tsx`

Expected output:
```
FAIL  tests/integration/archive-rail.test.tsx > archive showcase card > falls back to the discipline badge when no badge text is supplied
Error: expect(element).not.toBeInTheDocument()
Expected the element not to be present
Received: <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-black/75 text-white backdrop-blur-sm">EPISODE 01</span>
```

### Step 3: Implement

Files:
- Modify: `src/modules/experience/ui/consumer/archive-rail.tsx`

Apply these six edits.

1. Delete the `episodeCode` field from `ArchiveEpisode` (line 29):

```ts
export interface ArchiveEpisode {
  id: string;
  title: string;
```

2. Replace the printable-export document title (line 636):

```ts
  <title>${escapeHtml(episode.title)} | Okkhor Archive</title>
```

3. Replace the printable-export masthead (line 645):

```ts
      Okkhor Library • ${escapeHtml(episode.discipline)}
```

4. Replace the printable-export filename (line 677):

```ts
  downloadFile(`${slugify(episode.title)}.html`, html, "text/html;charset=utf-8");
```

5. Replace the card badge fallback (line 860):

```tsx
            {badgeText ?? episode.discipline}
```

6. Replace the card's remaining user-facing episode wording:

```tsx
            aria-label={
              isQueued
                ? `Remove ${episode.title} from Up Next`
                : `Add ${episode.title} to Up Next`
            }
            aria-pressed={isQueued}
            title={isQueued ? "In Up Next" : "Add to Up Next"}
```

```tsx
            title={isOfflineCached ? "Available Offline (Click to remove)" : "Save for Offline Viewing"}
```

```tsx
              title="Remove from Continue Watching"
```

```tsx
            title={hasProgress ? "Resume in the player" : "Play"}
```

```tsx
              aria-label={`Remove ${episode.title} from Continue Watching`}
```

Also inside `ThumbnailStatusBadge`, replace the coming-soon tooltip (line 233):

```tsx
        title={releaseWindow ? `Premiering ${releaseWindow}` : "Coming Soon to Okkhor"}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/archive-rail.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/archive-rail.test.tsx (3 tests)
  ✓ archive showcase card > falls back to the discipline badge when no badge text is supplied
  ✓ archive showcase card > exposes no tooltip containing the word episode
  ✓ archive showcase card > names the play affordance as watch or resume
Test Files  1 passed (1)
      Tests  3 passed (3)
```

### Step 5: Commit

Message:
```
refactor(watch): drop the episode code chip and episode wording from archive cards
```

Files staged: `src/modules/experience/ui/consumer/archive-rail.tsx`, `tests/integration/archive-rail.test.tsx`

## Task 5: The player island

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/experience/ui/consumer/watch-player.tsx`
- Modify: none
- Test: `tests/integration/watch-player.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/watch-player.test.tsx`

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchPlayer } from "@/src/modules/experience/ui/consumer/watch-player";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const playSpy = vi.fn(async () => {});
const pauseSpy = vi.fn(() => {});

function renderPlayer() {
  return render(
    <WatchPlayer
      id="ep-1"
      title="Why did the deep Atlantic circulation weaken 115,000 years ago?"
      posterSrc="/images/archive-hero.jpg"
      source={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
      captions={[
        { language: "bn", label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
        { language: "en", label: "English", src: "/captions/ep-1.en.vtt" },
      ]}
    />,
  );
}

describe("watch player island", () => {
  beforeEach(() => {
    window.localStorage.clear();
    playSpy.mockClear();
    pauseSpy.mockClear();
    // jsdom does not implement media playback; the island only needs the calls to be observable.
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  it("mounts a video with the resolved source and one track per caption", () => {
    const { container } = renderPlayer();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);
    expect(container.querySelector('track[srcLang="bn"]')).toHaveAttribute("default");
  });

  it("exposes the scrubber as a labelled range input", () => {
    renderPlayer();

    expect(screen.getByRole("slider", { name: /seek/i })).toHaveAttribute("type", "range");
  });

  it("starts playback from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "k" });

    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("toggles mute from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "m" });

    expect(container.querySelector("video")).toHaveProperty("muted", true);
  });
});
```

Why: it pins the island's public contract — a real `<video>` bound to the resolved source, one
`<track>` per caption with Bangla defaulted, a labelled range-input scrubber, and a keyboard map that
actually drives playback state.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/watch-player.test.tsx`

Expected output:
```
FAIL  tests/integration/watch-player.test.tsx
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/watch-player" from "tests/integration/watch-player.test.tsx". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/experience/ui/consumer/watch-player.tsx`

```tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";

import type { PlaybackSource } from "./playback-source";
import { isResumable, readWatchProgress, writeWatchProgress } from "./watch-state";

/** A caption track resolved to a browser-playable URL by the server page. */
export type WatchPlayerTrack = { language: "bn" | "en"; label: string; src: string };

/** The player island's whole contract (`ADR-002`): plain data in, no entities, no repository. */
export type WatchPlayerProps = {
  id: string;
  title: string;
  posterSrc: string;
  source: PlaybackSource;
  captions: WatchPlayerTrack[];
  nextUp?: { id: string; title: string; posterSrc: string };
  /** Hero variant: begin muted and playing. Ignored under `prefers-reduced-motion`. */
  autoplayMuted?: boolean;
  /** Hero variant: no back chevron, no full chrome saturation. */
  compact?: boolean;
};

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const PROGRESS_WRITE_INTERVAL_MS = 5000;
const CHROME_HIDE_DELAY_MS = 3000;
const NEXT_UP_WINDOW_SECONDS = 20;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const CONTROL_CLASS =
  "inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * The consumer video player: custom Netflix-style chrome over a real `<video>` element, so the
 * experience is identical on every viewport and every control is a labelled button. Captions stay
 * real `<track>` elements, so native rendering and the browser's own caption menu keep working.
 *
 * The island writes a resume position to the device every ~5s through `watch-state`, and pushes the
 * next title when the current one ends.
 */
export function WatchPlayer({
  id,
  title,
  posterSrc,
  source,
  captions,
  nextUp,
  autoplayMuted = false,
  compact = false,
}: WatchPlayerProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWriteRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(autoplayMuted);
  const [rate, setRate] = useState<number>(1);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [menu, setMenu] = useState<"none" | "speed" | "captions">("none");
  const [failed, setFailed] = useState(false);
  const [showNextUp, setShowNextUp] = useState(false);

  const playable = source.kind === "file" && !failed;

  // Restore a real resume position for this title before the visitor touches anything.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || source.kind !== "file") {
      return;
    }

    const entry = readWatchProgress()[id];
    if (isResumable(entry)) {
      video.currentTime = entry.positionSeconds;
      setCurrentTime(entry.positionSeconds);
    }
  }, [id, source.kind]);

  const persist = useCallback(
    (positionSeconds: number, durationSeconds: number) => {
      writeWatchProgress(id, positionSeconds, durationSeconds);
    },
    [id],
  );

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    setCurrentTime(video.currentTime);
    setDuration(video.duration || 0);

    const now = Date.now();
    if (now - lastWriteRef.current >= PROGRESS_WRITE_INTERVAL_MS) {
      lastWriteRef.current = now;
      persist(video.currentTime, video.duration || 0);
    }

    if (nextUp && video.duration > 0) {
      setShowNextUp(video.duration - video.currentTime <= NEXT_UP_WINDOW_SECONDS);
    }
  }, [nextUp, persist]);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }

    hideTimerRef.current = setTimeout(() => setChromeVisible(false), CHROME_HIDE_DELAY_MS);
  }, []);

  useEffect(() => {
    if (playing) {
      revealChrome();

      return;
    }

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    setChromeVisible(true);
  }, [playing, revealChrome]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!autoplayMuted || prefersReducedMotion()) {
      return;
    }

    const video = videoRef.current;
    if (!video) {
      return;
    }

    video.muted = true;
    setMuted(true);
    void video.play().catch(() => {
      // A blocked autoplay just leaves the poster in place; the visitor can press play.
    });
  }, [autoplayMuted]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    if (video.paused) {
      void video.play().catch(() => setFailed(true));

      return;
    }

    video.pause();
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    const next = Math.min(Math.max(video.currentTime + delta, 0), video.duration || 0);
    video.currentTime = next;
    setCurrentTime(next);
  }, []);

  const seekToRatio = useCallback((ratio: number) => {
    const video = videoRef.current;
    if (!video || !video.duration) {
      return;
    }

    video.currentTime = video.duration * ratio;
    setCurrentTime(video.currentTime);
  }, []);

  const setVolumeLevel = useCallback((next: number) => {
    const video = videoRef.current;
    const clamped = Math.min(Math.max(next, 0), 1);

    setVolume(clamped);
    setMuted(clamped === 0);

    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;

    setMuted((value) => {
      const next = !value;
      if (video) {
        video.muted = next;
      }

      return next;
    });
  }, []);

  const changeRate = useCallback((next: number) => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = next;
    }

    setRate(next);
    setMenu("none");
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen?.();

      return;
    }

    await container.requestFullscreen?.();
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> })
      | null;
    const doc = document as Document & { exitPictureInPicture?: () => Promise<void> };

    if (!video?.requestPictureInPicture) {
      return;
    }

    try {
      if (doc.pictureInPictureElement) {
        await doc.exitPictureInPicture?.();

        return;
      }

      await video.requestPictureInPicture();
    } catch {
      // Picture-in-picture can be refused; playback continues in place.
    }
  }, []);

  const handleScrub = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const next = Number(event.target.value);

    if (video) {
      video.currentTime = next;
    }

    setCurrentTime(next);
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const key = event.key;

      if (key === " " || key === "k") {
        event.preventDefault();
        togglePlay();

        return;
      }

      if (key === "ArrowLeft" || key === "j") {
        event.preventDefault();
        seekBy(-10);

        return;
      }

      if (key === "ArrowRight" || key === "l") {
        event.preventDefault();
        seekBy(10);

        return;
      }

      if (key === "ArrowUp") {
        event.preventDefault();
        setVolumeLevel(volume + 0.1);

        return;
      }

      if (key === "ArrowDown") {
        event.preventDefault();
        setVolumeLevel(volume - 0.1);

        return;
      }

      if (key === "m") {
        toggleMute();

        return;
      }

      if (key === "f") {
        void toggleFullscreen();

        return;
      }

      if (key === "c") {
        setCaptionsOn((value) => !value);

        return;
      }

      if (/^[0-9]$/.test(key)) {
        seekToRatio(Number(key) / 10);
      }
    },
    [seekBy, seekToRatio, setVolumeLevel, toggleFullscreen, toggleMute, togglePlay, volume],
  );

  if (source.kind === "unavailable" || failed) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-surface-container">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterSrc}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="relative flex h-full items-center justify-center px-6 text-center">
          <div>
            <span className="material-symbols-outlined text-4xl text-on-surface-variant">
              movie_off
            </span>
            <p className="mt-2 text-sm text-on-surface-variant">This video is not available yet.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      aria-label={`${title} player`}
      onKeyDown={handleKeyDown}
      onPointerMove={revealChrome}
      onPointerLeave={() => playing && setChromeVisible(false)}
      className="group relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <video
        ref={videoRef}
        className="h-full w-full bg-black motion-reduce:transition-none"
        poster={posterSrc}
        preload="metadata"
        playsInline
        src={source.src}
        muted={muted}
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleTimeUpdate}
        onError={() => setFailed(true)}
        onEnded={() => {
          persist(duration, duration);
          setShowNextUp(false);

          if (nextUp) {
            router.push(`/archive/${nextUp.id}`);
          }
        }}
      >
        {captions.map((track) => (
          <track
            key={track.language}
            kind="captions"
            src={track.src}
            srcLang={track.language}
            label={track.label}
            default={captionsOn && track.language === "bn"}
          />
        ))}
      </video>

      {!compact && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-3 transition-opacity sm:p-4 ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          <Link
            href="/archive"
            className={`pointer-events-auto ${CONTROL_CLASS}`}
            aria-label="Back to Watch"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </Link>
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">
            {title}
          </p>
        </div>
      )}

      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-3 transition-opacity sm:gap-6 ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={() => seekBy(-10)}
          aria-label="Rewind 10 seconds"
          className={`pointer-events-auto ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined">replay_10</span>
        </button>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause" : "Play"}
          className={`pointer-events-auto h-14 w-14 sm:h-16 sm:w-16 ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined text-3xl">
            {playing ? "pause" : "play_arrow"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => seekBy(10)}
          aria-label="Forward 10 seconds"
          className={`pointer-events-auto ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined">forward_10</span>
        </button>
      </div>

      {showNextUp && nextUp && (
        <div className="absolute bottom-20 right-3 w-64 overflow-hidden rounded-2xl border border-white/20 bg-black/80 p-3 sm:bottom-24 sm:right-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/70">
            Next up
          </p>
          <Link href={`/archive/${nextUp.id}`} className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={nextUp.posterSrc} alt="" className="h-12 w-20 rounded-lg object-cover" />
            <span className="line-clamp-2 text-xs font-bold text-white">{nextUp.title}</span>
          </Link>
        </div>
      )}

      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 transition-opacity sm:p-4 ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
          min={0}
          max={duration || 0}
          step="any"
          value={currentTime}
          onChange={handleScrub}
          className="h-11 w-full cursor-pointer appearance-none bg-transparent accent-primary"
        />

        <div className="relative flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause" : "Play"}
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">{playing ? "pause" : "play_arrow"}</span>
          </button>

          <span className="mr-1 text-[11px] font-bold tabular-nums text-white/85 sm:text-xs">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className={`${CONTROL_CLASS} hidden sm:inline-flex`}
          >
            <span className="material-symbols-outlined">
              {muted ? "volume_off" : "volume_up"}
            </span>
          </button>

          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(event) => setVolumeLevel(Number(event.target.value))}
            className="hidden h-11 w-24 cursor-pointer appearance-none bg-transparent accent-primary sm:block"
          />

          <button
            type="button"
            onClick={() => setMenu(menu === "speed" ? "none" : "speed")}
            aria-expanded={menu === "speed"}
            className="hidden h-11 items-center rounded-full px-3 text-xs font-bold text-white/90 hover:bg-white/15 sm:inline-flex"
          >
            {rate}×
          </button>

          {menu === "speed" && (
            <div className="absolute bottom-14 right-24 rounded-2xl border border-white/20 bg-black/90 p-1">
              {PLAYBACK_RATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => changeRate(option)}
                  className={`block w-full rounded-lg px-4 py-2 text-left text-xs font-bold ${
                    rate === option ? "text-primary" : "text-white/85 hover:bg-white/10"
                  }`}
                >
                  {option}×
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setCaptionsOn((value) => !value)}
            aria-pressed={captionsOn}
            aria-label={
              captions.length > 0 ? "Captions and subtitles" : "Captions and subtitles (unavailable)"
            }
            disabled={captions.length === 0}
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">
              {captionsOn ? "subtitles" : "subtitles_off"}
            </span>
          </button>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => void togglePip()}
            aria-label="Picture in picture"
            className={`${CONTROL_CLASS} hidden sm:inline-flex`}
          >
            <span className="material-symbols-outlined">picture_in_picture_alt</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Fullscreen"
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">fullscreen</span>
          </button>
        </div>
      </div>

      {!playable && (
        <p className="absolute inset-x-0 top-1/2 px-6 text-center text-sm text-white">
          This video is not available yet.
        </p>
      )}
    </div>
  );
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/watch-player.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/watch-player.test.tsx (4 tests)
Test Files  1 passed (1)
      Tests  4 passed (4)
```

### Step 5: Commit

Message:
```
feat(watch): add the custom-chrome video player island
```

Files staged: `src/modules/experience/ui/consumer/watch-player.tsx`, `tests/integration/watch-player.test.tsx`

---

## Task 6: Title page

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/experience/ui/consumer/watch-title-screen.tsx`
- Modify: `app/(okhor)/archive/[id]/page.tsx`
- Test: `tests/integration/watch-title-page.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/watch-title-page.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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
  posterSrc: "/images/archive-hero.jpg",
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

function renderTitle(overrides: Partial<Parameters<typeof WatchTitleScreen>[0]> = {}) {
  return render(
    <ScholarOsChromeProvider showToast={vi.fn()}>
      <WatchTitleScreen
        title={TITLE}
        paper={PAPER}
        related={[]}
        initialSaved={false}
        isAuthenticated
        playback={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
        {...overrides}
      />
    </ScholarOsChromeProvider>,
  );
}

describe("watch title page", () => {
  it("mounts the player, its captions and all three tabs", () => {
    const { container } = renderTitle();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);

    for (const tab of ["Overview", "Notes", "Paper"]) {
      expect(screen.getByRole("tab", { name: tab })).toBeInTheDocument();
    }
  });

  it("offers no reading-only mode control", () => {
    renderTitle();

    expect(
      screen.queryByRole("button", { name: /Side-by-Side|বাংলা Summary|English Abstract/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Text size/i })).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in instead of mounting a members-only video", () => {
    const { container } = renderTitle({
      isAuthenticated: false,
      title: { ...TITLE, accessLevel: "members_only" },
    });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/This video is for members/i)).toBeInTheDocument();
  });

  it("shows the poster state when no provider resolves to a playable source", () => {
    const { container } = renderTitle({ playback: { kind: "unavailable" } });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });

  it("carries the reader's exports into the Paper tab", () => {
    renderTitle();

    fireEvent.click(screen.getByRole("tab", { name: "Paper" }));

    expect(screen.getByRole("button", { name: /BibTeX/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export HTML/i })).toBeInTheDocument();
  });
});
```

Add `fireEvent` to the `@testing-library/react` import on the first line of the file:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
```

Why: it proves the title surface is video-first (a real `<video>` with every caption track and all
three reading tabs), that no reading-only control survives, that members-only and unavailable
sources never mount a player, and that the deleted reader's exports still exist.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/watch-title-page.test.tsx`

Expected output:
```
FAIL  tests/integration/watch-title-page.test.tsx
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/watch-title-screen" from "tests/integration/watch-title-page.test.tsx". Does the file exist?
```

### Step 3: Implement

Files:
- Create: `src/modules/experience/ui/consumer/watch-title-screen.tsx`
- Modify: `app/(okhor)/archive/[id]/page.tsx` (full rewrite)

`src/modules/experience/ui/consumer/watch-title-screen.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import type { ArchiveCardItem } from "./catalog-types";
import type { PlaybackSource } from "./playback-source";
import {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
  downloadResearchNotesMarkdown,
} from "./research-exports";
import { WatchPlayer, type WatchPlayerTrack } from "./watch-player";

/** The title, resolved to plain strings by the server page (`ADR-002`). */
export type WatchTitleView = {
  id: string;
  title: string;
  discipline: string;
  durationSeconds?: number;
  publishedAt: string;
  accessLevel: "free" | "members_only";
  posterSrc: string;
  captions: WatchPlayerTrack[];
  notesEn: string;
  notesBn: string;
  abstract: string;
  summaryBn: string;
  authorName: string;
  tags: string[];
};

/** The source paper behind the video; its link opens the original study. */
export type WatchTitlePaper = {
  title: string;
  abstract: string;
  summaryBn: string;
  sourceUrl?: string;
};

type Tab = "overview" | "notes" | "paper";

type StudyNote = { id: string; text: string; createdAt: string };

function formatRuntime(seconds?: number): string {
  if (!seconds || seconds <= 0) {
    return "—";
  }

  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;

  return minutes > 0 ? `${minutes}m ${rest.toString().padStart(2, "0")}s` : `${rest}s`;
}

/**
 * The title page. Video first: the player is the top of the page and the only default view. Reading
 * material lives in three explicit tabs, so no reading-only mode is ever the landing state.
 */
export function WatchTitleScreen({
  title,
  paper,
  related,
  initialSaved,
  isAuthenticated,
  playback,
  nextUp,
}: {
  title: WatchTitleView;
  paper: WatchTitlePaper;
  related: ArchiveCardItem[];
  initialSaved: boolean;
  isAuthenticated: boolean;
  playback: PlaybackSource;
  nextUp?: { id: string; title: string; posterSrc: string };
}) {
  const { showToast } = useScholarOsChrome();
  const [tab, setTab] = useState<Tab>("overview");
  const [saved, setSaved] = useState(initialSaved);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");

  const locked = title.accessLevel === "members_only" && !isAuthenticated;

  const exportable = {
    id: title.id,
    title: paper.title,
    abstract: paper.abstract,
    summaryBn: paper.summaryBn,
    authorName: title.authorName,
    tags: title.tags,
    publishedAt: title.publishedAt,
    sourceUrl: paper.sourceUrl,
  };

  async function handleToggleSave() {
    if (!isAuthenticated) {
      showToast("Sign in to save this to your library.", "info");

      return;
    }

    const next = !saved;
    setSaved(next);

    try {
      const response = next
        ? await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId: title.id }),
          })
        : await fetch(`/api/library/items/${encodeURIComponent(title.id)}`, {
            method: "DELETE",
            credentials: "include",
          });

      if (!response.ok) {
        throw new Error("Save toggle failed");
      }

      showToast(next ? "Saved to your library." : "Removed from your library.", "success");
    } catch {
      setSaved(saved);
      showToast("Could not update your library right now.", "warning");
    }
  }

  function handleAddNote(event: FormEvent) {
    event.preventDefault();
    const trimmed = noteDraft.trim();

    if (!trimmed) {
      return;
    }

    setNotes((prev) => [
      { id: `note-${Date.now()}`, text: trimmed, createdAt: new Date().toISOString() },
      ...prev,
    ]);
    setNoteDraft("");
    showToast("Study note added.", "success");
  }

  const tabs: readonly [Tab, string][] = [
    ["overview", "Overview"],
    ["notes", "Notes"],
    ["paper", "Paper"],
  ];

  return (
    <>
      <div className="mb-5">
        <Link
          href="/archive"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:text-primary"
        >
          <span className="material-symbols-outlined text-base">arrow_back</span>
          <span>Back to Watch</span>
        </Link>
      </div>

      <section className="mb-8">
        {locked ? (
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-3xl border border-outline-variant/25 bg-surface-container">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={title.posterSrc}
              alt={title.title}
              className="absolute inset-0 h-full w-full object-cover opacity-30"
            />
            <div className="relative px-6 text-center">
              <span className="material-symbols-outlined text-4xl text-on-surface-variant">
                lock
              </span>
              <p className="mt-2 font-headline font-bold text-on-surface">
                This video is for members
              </p>
              <Link
                href={`/auth?next=${encodeURIComponent(`/archive/${title.id}`)}`}
                className="mt-3 inline-block rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary-container"
              >
                Sign in to watch
              </Link>
            </div>
          </div>
        ) : (
          <WatchPlayer
            id={title.id}
            title={title.title}
            posterSrc={title.posterSrc}
            source={playback}
            captions={title.captions}
            nextUp={nextUp}
          />
        )}

        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary">
              {title.discipline}
            </span>
            <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 text-[11px] font-bold text-on-surface-variant">
              {formatRuntime(title.durationSeconds)}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                title.accessLevel === "free"
                  ? "bg-primary text-on-primary-container"
                  : "bg-surface-container-high text-on-surface"
              }`}
            >
              {title.accessLevel === "free" ? "Free" : "Members"}
            </span>
          </div>

          <h1 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
            {title.title}
          </h1>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-on-surface-variant">
              {title.authorName} · Published {title.publishedAt.slice(0, 10)}
            </p>
            <button
              type="button"
              onClick={() => void handleToggleSave()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                saved
                  ? "border-primary bg-primary text-on-primary-container"
                  : "border-outline-variant/25 bg-surface-container-high text-on-surface hover:border-primary"
              }`}
            >
              <span className="material-symbols-outlined text-base">
                {saved ? "bookmark_added" : "bookmark_add"}
              </span>
              <span>{saved ? "Saved in Library" : "Save"}</span>
            </button>
          </div>
        </div>
      </section>

      <div role="tablist" aria-label="Title details" className="mb-6 inline-flex gap-1 rounded-xl bg-surface-container-low p-1">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
              tab === value
                ? "bg-primary text-on-primary-container"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <section className="space-y-6 xl:col-span-8">
            <div className="rounded-2xl border border-outline-variant/20 bg-surface-container p-6">
              <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                Synopsis
              </h2>
              <p className="whitespace-pre-line text-base leading-relaxed text-on-surface">
                {title.abstract || title.summaryBn}
              </p>
            </div>
          </section>

          <aside className="xl:col-span-4">
            <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5">
              <h2 className="mb-3 flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                <span className="material-symbols-outlined text-lg text-primary">menu_book</span>
                Source paper
              </h2>
              <p className="text-sm font-bold text-on-surface">{paper.title}</p>
              <p className="mt-2 whitespace-pre-line text-xs text-on-surface-variant">
                {paper.abstract}
              </p>
              {paper.sourceUrl ? (
                <a
                  href={paper.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-outline-variant/25 bg-surface-container-high px-4 py-2.5 text-xs font-bold text-primary transition-colors hover:border-primary"
                >
                  <span className="material-symbols-outlined text-base">open_in_new</span>
                  <span>Open the original paper</span>
                </a>
              ) : (
                <p className="mt-3 text-[11px] text-on-surface-variant">
                  The official paper link is being verified.
                </p>
              )}
            </section>
          </aside>
        </div>
      )}

      {tab === "notes" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-8">
            {title.notesBn && (
              <section className="rounded-2xl border border-primary/25 bg-surface-container p-6">
                <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-tertiary">
                  বাংলা নোট
                </h2>
                <p className="whitespace-pre-line font-bangla text-base leading-relaxed text-on-surface">
                  {title.notesBn}
                </p>
              </section>
            )}

            {title.notesEn && (
              <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-6">
                <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                  English notes
                </h2>
                <p className="whitespace-pre-line text-base leading-relaxed text-on-surface">
                  {title.notesEn}
                </p>
              </section>
            )}
          </div>

          <aside className="xl:col-span-4">
            <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                  <span className="material-symbols-outlined text-lg text-primary">edit_note</span>
                  Study Notes
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    downloadResearchNotesMarkdown(exportable, notes);
                    showToast("Exported study notes as Markdown.", "success");
                  }}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Export .md
                </button>
              </div>

              <form onSubmit={handleAddNote} className="mb-4 space-y-2">
                <textarea
                  aria-label="Add a study note"
                  rows={3}
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder="Capture a key takeaway, question, or citation note…"
                  className="w-full rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-xs text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl border border-outline-variant/25 bg-surface-container-high py-2 text-xs font-bold text-on-surface transition-colors hover:border-primary"
                >
                  Add Note
                </button>
              </form>

              {notes.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  Notes stay in this session and can be exported anytime as Markdown.
                </p>
              ) : (
                <ul className="space-y-2">
                  {notes.map((note) => (
                    <li
                      key={note.id}
                      className="rounded-xl border border-outline-variant/15 bg-surface-container-low p-3 text-xs text-on-surface"
                    >
                      <p>{note.text}</p>
                      <span className="mt-1 block text-[10px] text-on-surface-variant">
                        {note.createdAt.slice(11, 16)} UTC
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}

      {tab === "paper" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-8">
            <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-6">
              <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                English abstract
              </h2>
              <p className="whitespace-pre-line text-base leading-relaxed text-on-surface">
                {paper.abstract}
              </p>
            </section>

            {paper.summaryBn && (
              <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-6">
                <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-tertiary">
                  সারসংক্ষেপ
                </h2>
                <p className="whitespace-pre-line font-bangla text-sm leading-relaxed text-on-surface">
                  {paper.summaryBn}
                </p>
              </section>
            )}
          </div>

          <aside className="xl:col-span-4">
            <section className="rounded-2xl border border-outline-variant/20 bg-surface-container p-5">
              <h2 className="mb-3 flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                <span className="material-symbols-outlined text-lg text-tertiary">download</span>
                Cite and export
              </h2>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    downloadResearchBibtex(exportable);
                    showToast("Downloaded BibTeX citation.", "success");
                  }}
                  className="rounded-xl border border-outline-variant/25 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-primary"
                >
                  BibTeX
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadResearchMonographHtml(exportable);
                    showToast("Downloaded printable monograph.", "success");
                  }}
                  className="rounded-xl border border-outline-variant/25 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-primary"
                >
                  Export HTML
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(buildResearchBibtex(exportable));
                    showToast("Citation copied to clipboard.", "info");
                  }}
                  className="rounded-xl border border-outline-variant/25 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-primary"
                >
                  Copy Cite
                </button>
              </div>
            </section>
          </aside>
        </div>
      )}

      {related.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-headline text-sm font-bold text-on-surface">More like this</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {related.map((entry) => (
              <Link
                key={entry.id}
                href={`/archive/${entry.id}`}
                className="block rounded-xl border border-outline-variant/15 bg-surface-container-low p-3 transition-colors hover:border-primary/40"
              >
                <div className="line-clamp-2 text-xs font-bold text-on-surface">{entry.title}</div>
                <div className="mt-1 text-[11px] text-on-surface-variant">
                  {entry.authorName} · {entry.tags.slice(0, 2).join(", ")}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
```

`app/(okhor)/archive/[id]/page.tsx` — full file replacement:

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  getPublishedItem,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import type { ArchiveCardItem } from "@/src/modules/experience/ui/consumer/catalog-types";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import { resolvePlaybackSource } from "@/src/modules/experience/ui/consumer/playback-source";
import { WatchTitleScreen } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { isItemSaved } from "@/src/modules/library/application/library-service";

import { getSettingsViewer } from "../../../settings-session";

import { ConsumerShellServer } from "../../consumer-shell-server";

export const dynamic = "force-dynamic";

const CAPTION_LABELS: Record<"bn" | "en", string> = {
  en: "English",
  bn: "বাংলা",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  try {
    const item = await getPublishedItem(id);
    return {
      title: `${item.title} · Okkhor`,
      description: item.abstract.slice(0, 160),
    };
  } catch {
    return { title: "Research Monograph · Okkhor" };
  }
}

/**
 * The public Watch title page. The catalog links a published monograph by its own id, so this page
 * resolves the monograph first and then the episode that explains it (`researchItemId`), keeping a
 * single id space for `/archive/{id}`. The episode resolves to plain strings for the player island
 * (`ADR-002`); a monograph with no published episode still renders its tabs, with the poster state
 * instead of a video.
 */
export default async function ArchiveTitlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let item;

  try {
    item = await getPublishedItem(id);
  } catch {
    notFound();
  }

  const [viewer, publishedPage, episodePage] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 30 }),
    listPublishedEpisodes({ limit: 50 }),
  ]);
  const published = publishedPage.items;
  const episodesByItemId = new Map(
    episodePage.episodes.map((entry) => [entry.researchItemId, entry]),
  );
  const episode = episodesByItemId.get(item.id);

  const itemTags = new Set(item.tags.map((tag) => tag.toLowerCase()));
  const relatedRaw = published
    .filter((candidate) => candidate.id !== item.id)
    .map((candidate) => ({
      candidate,
      overlap: candidate.tags.filter((tag) => itemTags.has(tag.toLowerCase())).length,
    }))
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 4)
    .map((entry) => entry.candidate);

  const authorIds = [item, ...relatedRaw]
    .map((entry) => entry.authorId)
    .filter((aid): aid is string => Boolean(aid));

  const [profiles, saved] = await Promise.all([
    authorIds.length > 0 ? getUserProfilesByIds(authorIds) : Promise.resolve([]),
    viewer
      ? isItemSaved({ id: viewer.user.id, roles: viewer.user.roles }, item.id)
      : Promise.resolve(false),
  ]);

  const authorMap = new Map(profiles.map((profile) => [profile.id, profile.displayName]));

  const toCard = (entry: typeof item): ArchiveCardItem => ({
    id: entry.id,
    title: entry.title,
    abstract: entry.abstract,
    summaryBn: entry.summaryBn,
    tags: entry.tags,
    sourceLanguage: entry.sourceLanguage,
    authorId: entry.authorId,
    authorName: (entry.authorId && authorMap.get(entry.authorId)) || "Okkhor Editorial Fellow",
    publishedAt: entry.publishedAt ?? entry.createdAt,
    sourceUrl: entry.sourceUrl,
  });

  const captions = (episode?.captionTracks ?? [])
    .filter((track) => Boolean(track.providerReference))
    .map((track) => ({
      language: track.language,
      label: CAPTION_LABELS[track.language],
      src: track.providerReference as string,
    }));

  const nextUpItem = relatedRaw.find((candidate) => episodesByItemId.has(candidate.id));

  return (
    <ConsumerShellServer>
      <WatchTitleScreen
        title={{
          id: item.id,
          title: item.title,
          discipline: item.tags[0] ?? "General",
          durationSeconds: episode?.durationSeconds,
          publishedAt: item.publishedAt ?? item.createdAt,
          accessLevel: episode?.accessLevel ?? "free",
          posterSrc: resolveResearchCover(item),
          captions,
          notesEn: episode?.notesEn ?? "",
          notesBn: episode?.notesBn ?? "",
          abstract: item.abstract,
          summaryBn: item.summaryBn,
          authorName: toCard(item).authorName,
          tags: item.tags,
        }}
        paper={{
          title: item.title,
          abstract: item.abstract,
          summaryBn: item.summaryBn,
          sourceUrl: item.sourceUrl,
        }}
        related={relatedRaw.map(toCard)}
        initialSaved={saved}
        isAuthenticated={Boolean(viewer)}
        playback={resolvePlaybackSource({
          videoProvider: episode?.videoProvider,
          videoReference: episode?.videoReference,
        })}
        nextUp={
          nextUpItem
            ? {
                id: nextUpItem.id,
                title: nextUpItem.title,
                posterSrc: resolveResearchCover(nextUpItem),
              }
            : undefined
        }
      />
    </ConsumerShellServer>
  );
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/watch-title-page.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/watch-title-page.test.tsx (5 tests)
Test Files  1 passed (1)
      Tests  5 passed (5)
```

Then confirm the rewritten page still type-checks: `npx tsc --noEmit`

Expected output:
```
(no output, exit code 0)
```

### Step 5: Commit

Message:
```
feat(watch): make the archive title page video-first with reader tabs
```

Files staged: `src/modules/experience/ui/consumer/watch-title-screen.tsx`, `app/(okhor)/archive/[id]/page.tsx`, `tests/integration/watch-title-page.test.tsx`

---

## Task 7: Catalog

Owner: code-implementer
Estimated: 5 min

**Approach (user-approved refinement of spec decision 6).** `episodes-screen.tsx` is 2,192 lines and
every existing behaviour must survive. The "rebuild" is therefore a **rename plus the enumerated
edits below** — the diff shows only what actually changes, and every preserved behaviour is preserved
by construction rather than by re-typing it. This is the refactor-not-rewrite reading of the Netflix
framing, and it was confirmed with the user before this plan was written.

### Files

- Create: `src/modules/experience/ui/consumer/watch-screen.tsx` (via `git mv`)
- Modify: `app/(okhor)/archive/page.tsx`
- Test: `tests/integration/watch-catalog-page.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/watch-catalog-page.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { WATCH_PROGRESS_KEY } from "@/src/modules/experience/ui/consumer/watch-state";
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
  {
    id: "item-2",
    title: "The battery chemistry behind fast charging",
    abstract: "Lithium plating limits fast-charge cycles in commercial cells.",
    summaryBn: "দ্রুত চার্জিং সীমিত করে লিথিয়াম প্লেটিং।",
    tags: ["energy", "materials"],
    sourceLanguage: "en",
    authorName: "Okkhor Editorial Fellow",
    publishedAt: "2026-02-04T00:00:00.000Z",
  },
];

function renderCatalog() {
  return render(
    <ScholarOsChromeProvider showToast={vi.fn()}>
      <WatchScreen
        items={ITEMS}
        disciplines={[{ name: "oceanography", count: 1 }]}
        initialSavedIds={[]}
        isAuthenticated={false}
      />
    </ScholarOsChromeProvider>,
  );
}

describe("watch catalog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("heads the page Watch and shows no episode wording in its chrome", () => {
    renderCatalog();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Watch");
    expect(screen.queryByText(/EPISODE/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Paper-backed episodes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Latest Episodes/i)).not.toBeInTheDocument();
    expect(screen.getByText(/New Releases/i)).toBeInTheDocument();
  });

  it("shows a first-time visitor no personal rows", () => {
    renderCatalog();

    expect(screen.queryByText("Continue Watching")).not.toBeInTheDocument();
    expect(screen.queryByText("Up Next")).not.toBeInTheDocument();
    expect(screen.queryByText("My List")).not.toBeInTheDocument();
  });

  it("shows a returning visitor a real Continue Watching row", async () => {
    window.localStorage.setItem(
      WATCH_PROGRESS_KEY,
      JSON.stringify({
        "item-1": { positionSeconds: 120, durationSeconds: 600, updatedAt: "2026-03-13T00:00:00Z" },
        "item-2": { positionSeconds: 590, durationSeconds: 600, updatedAt: "2026-03-14T00:00:00Z" },
      }),
    );

    renderCatalog();

    expect(await screen.findByText("Continue Watching")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing published yet/i)).not.toBeInTheDocument();
  });

  it("renders the empty state without the word episode", () => {
    render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <WatchScreen items={[]} initialSavedIds={[]} isAuthenticated={false} />
      </ScholarOsChromeProvider>,
    );

    expect(screen.getByText(/Nothing published yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/episode/i)).not.toBeInTheDocument();
  });
});
```

Why: it pins the copy purge, the first-time/returning behaviour split from spec §9, and the empty
state — the three things the rename could silently break.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/watch-catalog-page.test.tsx`

Expected output:
```
FAIL  tests/integration/watch-catalog-page.test.tsx
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/watch-screen" from "tests/integration/watch-catalog-page.test.tsx". Does the file exist?
```

### Step 3: Implement

**3a. Rename the file.**

```powershell
git mv src/modules/experience/ui/consumer/episodes-screen.tsx src/modules/experience/ui/consumer/watch-screen.tsx
```

**3b. Rename the component and its doc comment.**

Replace:

```tsx
/**
 * Full literal port of the `okhor-new` archive screen — sticky archive index sidebar with a
 * mobile drawer, scoped search, difficulty/length/offline/unwatched facets, removable active chips,
 * an auto-rotating featured billboard, Resume Watching / Free Samples / Trending / Latest /
 * Exclusives / Coming Soon rails, the Energy Science spotlight, all 13 discipline rails, a floating
 * back-to-top control, and the Quick-Peek preview modal with row navigation and "More Like This".
 *
 * The catalog itself is the app's real published monographs (`listPublishedItems`), the Library save
 * action hits the real `POST /api/library/items` endpoint, and episode-only concepts (watch
 * progress, offline cache, Up Next queue, release reminders) are driven by deterministic synthetic
 * state.
 */
export function EpisodesScreen({
```

with:

```tsx
/**
 * The Watch catalog: sticky discipline index sidebar with a mobile drawer, scoped search,
 * difficulty/length/offline/unwatched facets, removable active chips, an auto-rotating featured
 * billboard with a muted preview, Continue Watching / Free to Watch / Trending Now / New Releases /
 * Exclusives / Coming Soon rails, the Energy Science spotlight, all 13 discipline rails, a floating
 * back-to-top control, and the Quick-Peek preview modal with row navigation and "More like this".
 *
 * The catalog is the app's real published monographs (`listPublishedItems`) and the Library save
 * action hits the real `POST /api/library/items` endpoint. Personal state (resume position, Up Next
 * queue, offline list) now comes from this device through `watch-state`, so a first-time visitor
 * sees no fabricated progress and a returning visitor sees their own.
 *
 * A row with no items is never rendered.
 */
export function WatchScreen({
```

**3c. Stop synthesizing `episodeCode`.** In `toArchiveEpisodes`, delete the line:

```tsx
      episodeCode: `EPISODE ${String(index + 1).padStart(2, "0")}`,
```

**3d. Delete the synthetic seeds.** Delete the whole `seedWatchProgress` function (including its
`/** Seeds a few synthetic in-progress reads ... */` doc comment) and the whole `seedIds` function.
Delete the now-unused synthetic constants only if the compiler reports them unused.

**3e. Add the `watch-state` import.** Next to the other `./` imports at the top of the file:

```tsx
import {
  isResumable,
  readOffline,
  readUpNext,
  readWatchProgress,
  writeOffline,
  writeUpNext,
  writeWatchProgress,
} from "./watch-state";
```

**3f. Replace the seeded state initialisers.**

Replace:

```tsx
  const [queueIds, setQueueIds] = useState<string[]>(() => seedIds(episodes, [3, 6]));
  const [offlineIds, setOfflineIds] = useState<string[]>(() => seedIds(episodes, [2]));
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>(() =>
    seedWatchProgress(episodes),
  );
```

with:

```tsx
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [offlineIds, setOfflineIds] = useState<string[]>([]);
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});
```

**3g. Hydrate from the device, then persist every change.** Immediately after the existing
`releaseReminderIds` restore effect, add:

```tsx
  // Personal state is device-local and read after hydration, so the server render and the first
  // client render agree (`ADR-002`) and a first-time visitor starts genuinely empty.
  useEffect(() => {
    setQueueIds(readUpNext());
    setOfflineIds(readOffline());

    const stored = readWatchProgress();
    const progress: Record<string, number> = {};

    for (const [episodeId, entry] of Object.entries(stored)) {
      if (isResumable(entry)) {
        progress[episodeId] = entry.positionSeconds;
      }
    }

    setWatchProgress(progress);
  }, []);

  const persistQueue = useCallback((ids: string[]) => {
    setQueueIds(ids);
    writeUpNext(ids);
  }, []);

  const persistOffline = useCallback((ids: string[]) => {
    setOfflineIds(ids);
    writeOffline(ids);
  }, []);
```

Add `useCallback` to the existing `react` import on line 4 of the file.

**3h. Route queue/offline/progress writes through the persisters.** Wherever the file calls
`setQueueIds(...)`, call `persistQueue(...)` instead; wherever it calls `setOfflineIds(...)`, call
`persistOffline(...)`. Wherever it calls `setWatchProgress(...)` with a map that removes an id, keep
the local set and additionally call the exported `clearWatchProgress(id)` from `watch-state` (add it
to the import list in 3e) so the device drops the position too.

**3i. Write real progress from the hero and the preview.** In the Quick-Peek modal's
"Mark as watched / unwatched" handler, after the existing `setWatchProgress` call, write the real
position:

```tsx
    const video = document.querySelector("video");
    if (video && video.duration > 0) {
      writeWatchProgress(previewEpisode.id, video.currentTime, video.duration);
    }
```

**3j. Purge the "episode" copy (spec §11).** Apply each replacement:

| Line region | Before | After |
|---|---|---|
| `toArchiveEpisodes` callers | `badgeText={ep.episodeCode}` (×7) | delete the `badgeText` prop entirely — `ArchiveShowcaseCard` now falls back to the discipline (Task 4) |
| hero badge | `{activeHero.episodeCode}` | `{activeHero.discipline}` |
| Latest rail | `badgeText={`New · ${ep.episodeCode}`}` | `badgeText="New"` |
| preview modal | `{previewEpisode.episodeCode}` | `{previewEpisode.discipline}` |
| related list | `{rel.episodeCode}` | `{rel.discipline}` |
| offline toast | `` `Cached ${episode.episodeCode} for offline reading.` `` | `` `Saved ${episode.title} for offline viewing.` `` |
| offline toast | `` `Removed offline copy of ${episode.episodeCode}.` `` | `` `Removed the offline copy of ${episode.title}.` `` |
| reminder toast | `` `Removed release reminder for ${episode.episodeCode}.` `` | `` `Removed the release reminder for ${episode.title}.` `` |
| resume toast (×2) | `` `Removed ${ep.episodeCode} from Resume Watching.` `` | `` `Removed ${ep.title} from Continue Watching.` `` |
| monograph toast | `` `Downloaded printable monograph for ${energySpotlight.episodeCode}.` `` | `` `Downloaded the printable monograph for ${energySpotlight.title}.` `` |
| watched toasts (×2) | `` `Marked ${previewEpisode.episodeCode} as unwatched.` `` / `` `... as watched.` `` | same strings with `${previewEpisode.title}` |
| play affordances (×2) | `: "Watch Episode"` | `: "Watch"` |

**3k. Replace the heading (§10).** Replace the header block:

```tsx
        <div className="flex items-center gap-2 mb-2">
          <span className="material-symbols-outlined text-primary">play_circle</span>
          <span className="text-xs font-bold uppercase tracking-wider text-primary">Episodes</span>
        </div>
        <h1 className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface">
          Paper-backed episodes
        </h1>
```

with:

```tsx
        <h1 className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface">
          {selectedFilter === "All" ? "Watch" : selectedFilter}
        </h1>
```

and delete the description paragraph that followed it, replacing it with:

```tsx
        <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">
          Research-paper-backed video explainers, with bilingual Bangla notes and the original study
          linked on every page. Free to watch without signing in.
        </p>
```

**3l. Empty state (§11).** Replace:

```tsx
          <h2 className="font-headline font-bold text-base text-on-surface mt-3">
            No episodes published yet
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            The editorial team is preparing the first episode. Check back soon.
          </p>
```

with:

```tsx
          <h2 className="font-headline font-bold text-base text-on-surface mt-3">
            Nothing published yet
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">
            The editorial team is preparing the first release. Check back soon.
          </p>
```

**3m. Rail and filter labels (§10).** Apply every rename, in both the sidebar filter list
(lines 759–765), the rail `title=` props (lines 1474, 1517, 1550, 1585, 1658), and the
`handleSelectSidebarFilter` / `selectedFilter` comparison strings (lines 639–648, 706):

| Before | After |
|---|---|
| `Resume Watching` | `Continue Watching` |
| `Free Samples` | `Free to Watch` |
| `Trending` | `Trending Now` |
| `Latest Episodes` | `New Releases` |
| `Coming Soon Premieres` | `Coming Soon` |
| `Up Next Queue` | `Up Next` |

**3n. Hide empty personal rows.** Wrap each of the Continue Watching, Up Next, My List, Offline and
Coming Soon rails in a `{rowItems.length > 0 && ( ... )}` guard. `Coming Soon` already has an
`comingSoonEpisodes.length > 0` guard — leave it. The others currently render unconditionally.

**3o. Add the My List row (§10).** Immediately above the Continue Watching rail, add a row driven by
the real saved set:

```tsx
              {savedIds.size > 0 && (
                <ArchiveShelfRow
                  title="My List"
                  subtitle="Saved to your library"
                  items={episodes.filter((ep) => savedIds.has(ep.id))}
                >
                  {(ep) => (
                    <ArchiveShowcaseCard
                      key={ep.id}
                      episode={ep}
                      isSaved
                      isQueued={queueIds.includes(ep.id)}
                      isOfflineCached={offlineIds.includes(ep.id)}
                      onCardClick={() => router.push(`/archive/${ep.id}`)}
                      onPlayClick={() => router.push(`/archive/${ep.id}`)}
                      onPreviewClick={() => openPreview(ep, episodes, "My List")}
                      onToggleSave={() => void toggleSaveEpisode(ep)}
                      onToggleQueue={() => toggleQueueEpisode(ep.id)}
                      onToggleOffline={() => toggleOfflineEpisode(ep)}
                    />
                  )}
                </ArchiveShelfRow>
              )}
```

Match the surrounding rails' exact prop names and signatures when inserting — the neighbouring rails
are the source of truth for the JSX shape, and only the `title`, the item filter and the
`openPreview` label differ.

**3p. Hero muted preview (§10).** In the hero block, render `WatchPlayer` with `autoplayMuted` and
`compact` in place of the hero's static poster, keyed on the active hero:

```tsx
            <WatchPlayer
              key={activeHero.id}
              id={activeHero.id}
              title={activeHero.title}
              posterSrc={activeHero.image}
              source={resolvePlaybackSource({
                videoProvider: heroPlaybackByItemId.get(activeHero.id)?.videoProvider,
                videoReference: heroPlaybackByItemId.get(activeHero.id)?.videoReference,
              })}
              captions={[]}
              autoplayMuted
              compact
            />
```

`heroPlaybackByItemId` is a new prop: `ReadonlyMap<string, { videoProvider?: string; videoReference?: string }>`
built by the server page and threaded through, so the island still receives plain data (`ADR-002`).
Add it to the props type and to the destructured parameters. Add
`import { WatchPlayer } from "./watch-player";` and
`import { resolvePlaybackSource } from "./playback-source";` to the imports.

`WatchPlayer` already handles `prefers-reduced-motion` and the unavailable case internally (Task 5),
so no extra branching is needed here.

**3q. Update the page.** In `app/(okhor)/archive/page.tsx`, replace the barrel import:

```tsx
import {
  EpisodesScreen,
  type ArchiveCardItem,
  type DisciplineFacet,
} from "@/src/modules/experience/ui/consumer";
```

with direct module imports:

```tsx
import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";
import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
```

add `listPublishedEpisodes` to the episode-service import so the hero playback map can be built:

```tsx
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
```

add the episode page to the `Promise.all` and build the map:

```tsx
  const [viewer, publishedPage, tagCounts, episodePage, params] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 50 }),
    listDistinctPublishedTags(),
    listPublishedEpisodes({ limit: 50 }),
    searchParams ?? Promise.resolve({} as { q?: string; tag?: string }),
  ]);

  const heroPlaybackByItemId = new Map(
    episodePage.episodes.map((entry) => [
      entry.researchItemId,
      { videoProvider: entry.videoProvider, videoReference: entry.videoReference },
    ]),
  );
```

change the metadata title, and rename the rendered element:

```tsx
export const metadata = {
  title: "Watch · Okkhor",
  description:
    "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page.",
};
```

```tsx
      <WatchScreen
        disciplines={disciplines}
        heroPlaybackByItemId={heroPlaybackByItemId}
        initialQuery={params?.q}
        initialSavedIds={savedRows.map((row) => row.itemId)}
        initialTag={params?.tag}
        isAuthenticated={Boolean(viewer)}
        items={items}
      />
```

Rename the page function `EpisodesPage` to `ArchivePage` in the same file.

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/watch-catalog-page.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/watch-catalog-page.test.tsx (4 tests)
Test Files  1 passed (1)
      Tests  4 passed (4)
```

Then confirm the rename closed the Task 4 `episodeCode` gap: `npx tsc --noEmit`

Expected output:
```
(no output, exit code 0)
```

`tsc` must not report a missing `episodeCode` on `ArchiveEpisode`, and must not report
`seedWatchProgress`/`seedIds` as unused. This is the first repo-wide typecheck since Task 3.

### Step 5: Commit

Message:
```
refactor(watch): rename the catalog to Watch and drive it from device state
```

Files staged: `src/modules/experience/ui/consumer/watch-screen.tsx` (the rename plus every edit
above), `src/modules/experience/ui/consumer/episodes-screen.tsx` (the rename's deletion half),
`app/(okhor)/archive/page.tsx`, `tests/integration/watch-catalog-page.test.tsx`

---

## Task 8: Retire `/episodes`

Owner: code-implementer
Estimated: 4 min

### Files

- Modify: `app/(okhor)/episodes/page.tsx`, `app/(okhor)/episodes/[id]/page.tsx`, `tests/integration/episode-pages.test.tsx`
- Delete: `app/(okhor)/episodes/episode-view.ts`
- Test: `tests/integration/episode-pages.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/episode-pages.test.tsx` — full file replacement:

```tsx
import { vi } from "vitest";

import EpisodePlayerPage from "@/app/(okhor)/episodes/[id]/page";
import EpisodesPage from "@/app/(okhor)/episodes/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const EPISODE_ID = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60718";
const VIDEO_URL = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/episodes",
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

/** Seeds a published paper and a published free episode that links it, mirroring `db:seed:episode`. */
async function seedPublishedEpisode() {
  const admin = await registerUser({
    phoneNumber: "01712345678",
    displayName: "Dr. Samira Karim",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["admin"],
  });

  const paper = await createContentItem(
    { id: admin.user.id, roles: admin.user.roles },
    {
      title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
      abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      tags: ["oceanography", "climate"],
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
      status: "submitted",
    },
  );
  await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, paper.id, {
    status: "published",
    updatedAt: paper.updatedAt,
  });

  await getMemoryEpisodeRepository().saveEpisode({
    id: EPISODE_ID,
    researchItemId: paper.id,
    title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: VIDEO_URL,
    durationSeconds: 15,
    accessLevel: "free",
    status: "published",
    discipline: "oceanography",
    notesEn: "The reshuffled deep circulation helps explain the delayed CO2 drop.",
    notesBn: "গভীর স্রোতের পুনর্বিন্যাস কার্বন ডাই-অক্সাইড পতনের সময়সীমা ব্যাখ্যা করে।",
    captionTracks: [
      { language: "en", providerReference: "/captions/first-episode.en.vtt" },
      { language: "bn", providerReference: "/captions/first-episode.bn.vtt" },
    ],
    approvedBy: admin.user.id,
    publishedAt: "2026-03-12T00:00:00.000Z",
    reviewedAt: "2026-03-12T00:00:00.000Z",
    createdAt: "2026-03-12T00:00:00.000Z",
    updatedAt: "2026-03-12T00:00:00.000Z",
  });

  return { paperId: paper.id };
}

describe("retired episode routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
  });

  it("redirects the retired catalog to Watch", async () => {
    await expect(EpisodesPage()).rejects.toThrow("NEXT_REDIRECT:/archive");
  });

  it("redirects a retired episode deep link to its archive title page", async () => {
    const { paperId } = await seedPublishedEpisode();

    await expect(
      EpisodePlayerPage({ params: Promise.resolve({ id: EPISODE_ID }) }),
    ).rejects.toThrow(`NEXT_REDIRECT:/archive/${paperId}`);
  });

  it("redirects an unknown episode deep link to Watch", async () => {
    await expect(
      EpisodePlayerPage({ params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/archive");
  });
});
```

Note: the deep link resolves the episode and forwards to the **monograph** id
(`episode.researchItemId`), because `/archive/{id}` is keyed by the monograph id the catalog links
(see Task 6). Redirecting to the raw episode id would land on a 404.

Why: it proves both retired routes shim into `/archive` and that a deep link keeps working, which is
the compatibility guarantee spec §6 makes.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/episode-pages.test.tsx`

Expected output:
```
FAIL  tests/integration/episode-pages.test.tsx > retired episode routes > redirects the retired catalog to Watch
AssertionError: promise resolved "{...}" instead of rejecting
```

The current pages render components instead of redirecting, so neither `rejects.toThrow` matches.

### Step 3: Implement

`app/(okhor)/episodes/page.tsx` — full file replacement:

```tsx
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The `/episodes` catalog is retired: it duplicated `/archive`, which is now the single Watch
 * surface. The route stays as a server redirect so every existing link keeps working.
 */
export default function EpisodesPage() {
  redirect("/archive");
}
```

`app/(okhor)/episodes/[id]/page.tsx` — full file replacement:

```tsx
import { redirect } from "next/navigation";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";

export const dynamic = "force-dynamic";

/**
 * The `/episodes/{id}` player is retired in favour of `/archive/{id}`, which is keyed by the
 * monograph id the catalog links. This shim resolves the episode and forwards to that title page so
 * an old deep link still lands on a playable page instead of a 404.
 */
export default async function EpisodePlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  try {
    const episode = await getPublishedEpisode(id);

    redirect(`/archive/${episode.researchItemId}`);
  } catch {
    redirect("/archive");
  }
}
```

Note: TypeScript treats `redirect()` as returning `never`, so the `catch` fallback is reachable only
when `getPublishedEpisode` throws. Do not add an explicit `return` after the `try` — Next's
`redirect` typing already satisfies the component's return type.

Delete `app/(okhor)/episodes/episode-view.ts`:

```powershell
git rm app/(okhor)/episodes/episode-view.ts
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/episode-pages.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/episode-pages.test.tsx (3 tests)
  ✓ retired episode routes > redirects the retired catalog to Watch
  ✓ retired episode routes > redirects a retired episode deep link to its archive title page
  ✓ retired episode routes > redirects an unknown episode deep link to Watch
Test Files  1 passed (1)
      Tests  3 passed (3)
```

### Step 5: Commit

Message:
```
refactor(watch): retire the duplicate /episodes routes behind server redirects
```

Files staged: `app/(okhor)/episodes/page.tsx`, `app/(okhor)/episodes/[id]/page.tsx`,
`app/(okhor)/episodes/episode-view.ts` (deletion), `tests/integration/episode-pages.test.tsx`

---

## Task 9: Swap exports, navigation and remove legacy screens

Owner: code-implementer
Estimated: 5 min

### Files

- Modify: `src/modules/experience/ui/consumer/index.ts`, `src/modules/experience/ui/consumer/consumer-shell.tsx`, `docs/architecture/episodes-slice.md`
- Delete: `src/modules/experience/ui/consumer/episode-detail-screen.tsx`, `src/modules/experience/ui/consumer/episode-catalog-screen.tsx`, `src/modules/experience/ui/consumer/episode-player-screen.tsx`
- Test: `tests/integration/consumer-navigation.test.tsx`

### Step 1: Write the failing test

File: `tests/integration/consumer-navigation.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer/consumer-shell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/archive",
}));

function renderShell() {
  return render(
    <OkkhorConsumerShell
      viewer={{ id: "u-1", name: "Samira Karim", initials: "SK", roles: ["member"] }}
      unreadCount={0}
      theme="dark"
    >
      <p>body</p>
    </OkkhorConsumerShell>,
  );
}

describe("consumer navigation", () => {
  it("offers Watch instead of a second Episodes entry", () => {
    renderShell();

    expect(screen.queryByRole("link", { name: /^episodes$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /all episodes/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^watch$/i })[0]).toHaveAttribute(
      "href",
      "/archive",
    );
  });

  it("keeps the six remaining destinations", () => {
    renderShell();

    for (const [label, href] of [
      ["Home", "/home"],
      ["Watch", "/archive"],
      ["Scholars", "/scholars"],
      ["Community", "/community"],
      ["Sessions", "/sessions"],
      ["Library", "/library"],
    ] as const) {
      expect(screen.getAllByRole("link", { name: new RegExp(`^${label}$`, "i") })[0]).toHaveAttribute(
        "href",
        href,
      );
    }
  });
});
```

Why: it pins spec §10.1 — one navigation entry, labelled Watch, and none of the removed "Episodes"
wording.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/consumer-navigation.test.tsx`

Expected output:
```
FAIL  tests/integration/consumer-navigation.test.tsx > consumer navigation > offers Watch instead of a second Episodes entry
Error: expect(element).not.toBeInTheDocument()
Received: <a href="/episodes" ...>Episodes</a>
```

### Step 3: Implement

**3a. Navigation.** In `src/modules/experience/ui/consumer/consumer-shell.tsx`, replace the
`NAV_LINKS` array:

```tsx
const NAV_LINKS = [
  { href: "/home", label: "Home", icon: "home", requiresAuth: true },
  { href: "/archive", label: "Watch", icon: "play_circle", requiresAuth: false },
  { href: "/scholars", label: "Scholars", icon: "school", requiresAuth: false },
  { href: "/community", label: "Community", icon: "forum", requiresAuth: true },
  { href: "/sessions", label: "Sessions", icon: "event", requiresAuth: true },
  { href: "/library", label: "Library", icon: "bookmark", requiresAuth: true },
] as const;
```

The `{ href: "/episodes", ... }` entry is removed. The doc comment above the shell mentions
`/archive/[id]` already; add `/episodes` to the list of routes that redirect in:

```tsx
/**
 * Unified `okhor-new` Consumer Archive shell for `/`, `/home`, `/archive`, `/archive/[id]`, and
 * `/scholars`. Supplies Cmd+K global search, `?` shortcuts, persisted dark/light toggle, and
 * contextual entry points into Scholar OS and Admin Console. The retired `/episodes` routes redirect
 * here.
 */
```

**3b. Barrel.** Replace the whole of `src/modules/experience/ui/consumer/index.ts` with:

```ts
export { OkkhorConsumerShell } from "./consumer-shell";
export type { ConsumerShellViewer } from "./consumer-shell";
export { WatchScreen } from "./watch-screen";
export { WatchTitleScreen } from "./watch-title-screen";
export type { WatchTitleView, WatchTitlePaper } from "./watch-title-screen";
export { WatchPlayer } from "./watch-player";
export type { WatchPlayerProps, WatchPlayerTrack } from "./watch-player";
export { resolvePlaybackSource } from "./playback-source";
export type { PlaybackSource } from "./playback-source";
export type { ArchiveCardItem, DisciplineFacet } from "./catalog-types";
export { ArchiveLandingScreen } from "./archive-landing-screen";
export { ConsumerHomeScreen } from "./home-screen";
export type { HomeSessionItem, HomeThreadItem } from "./home-screen";
export { ScholarsDirectoryScreen } from "./scholars-directory-screen";
export type { ScholarDirectoryCard } from "./scholars-directory-screen";
export { NotificationCenterScreen } from "./notification-center-screen";
export type {
  ConsumerInboxGroup,
  ConsumerInboxItem,
  ConsumerInboxLabels,
} from "./notification-center-screen";
export { GlobalSearchOverlay } from "./global-search-overlay";
export { KeyboardShortcutsOverlay } from "./keyboard-shortcuts-overlay";
export { resolveResearchCover } from "./cover-art";
export {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
  downloadResearchNotesMarkdown,
} from "./research-exports";
```

**3c. Delete the three legacy screens.**

```powershell
git rm src/modules/experience/ui/consumer/episode-detail-screen.tsx
git rm src/modules/experience/ui/consumer/episode-catalog-screen.tsx
git rm src/modules/experience/ui/consumer/episode-player-screen.tsx
```

**3d. Architecture doc.** In `docs/architecture/episodes-slice.md`, replace every consumer-facing
`/episodes/[id]` reference with `/archive/[id]`, describe `/archive` as the **Watch** catalog and
`/archive/[id]` as the video-first title page, record that `/episodes` and `/episodes/[id]` are
server redirects, and note that the reading controls were replaced by the Overview / Notes / Paper
tabs. Leave the `src/modules/episodes/**` domain, application and API sections untouched — those
names are code, not UI (spec §11 boundary).

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/consumer-navigation.test.tsx` (same as Step 2)

Expected output:
```
✓ tests/integration/consumer-navigation.test.tsx (2 tests)
Test Files  1 passed (1)
      Tests  2 passed (2)
```

Then confirm nothing still imports a deleted screen: `npx tsc --noEmit`

Expected output:
```
(no output, exit code 0)
```

### Step 5: Commit

Message:
```
refactor(watch): consolidate navigation on Watch and delete the legacy screens
```

Files staged: `src/modules/experience/ui/consumer/index.ts`,
`src/modules/experience/ui/consumer/consumer-shell.tsx`,
`tests/integration/consumer-navigation.test.tsx`, the three deleted screen files,
`docs/architecture/episodes-slice.md`

---

## Task 10: Whole-repo verification

Owner: verifier
Estimated: 5 min

This Task writes no code. It is the gate that closes the change: the four repository gates plus a
live pass over every touched route. Its five steps are the four gates and the live pass, in the order
that keeps them meaningful.

### Step 1: Record the baseline

Command (for reference only — do not run it against the changed tree):

```
typecheck 0 · lint 0 · 896 passed | 4 skipped (900 tests) · build succeeded
```

Anything below this baseline is a regression introduced by Tasks 1–9.

### Step 2: Typecheck

Command: `npm run typecheck`

Expected output:
```
(no output, exit code 0)
```

### Step 3: Lint

Command: `npm run lint`

Expected output:
```
(no output, exit code 0)
```

### Step 4: Tests

Command: `npm test`

Expected output:
```
Test Files  <N> passed (<N>)
     Tests  928 passed | 4 skipped (932)
```

The totals rise by 32 over the baseline: eight new test files contribute 4 + 8 + 2 + 3 + 4 + 5 + 4 + 2
(`playback-source`, `watch-state`, `catalog-types`, `archive-rail`, `watch-player`, `watch-title-page`,
`watch-catalog-page`, `consumer-navigation`). `episode-pages.test.tsx` is rewritten 3-to-3, so it is
delta-neutral, and no existing test imports a deleted screen (verified by grep), so nothing is removed.
No test may fail and none may be skipped beyond the pre-existing 4.

### Step 5: Build and live pass

Command: `npm run build`

Expected output:
```
✓ Compiled successfully
```

Then start the dev server and check each route with `Invoke-RestMethod`. Run every request inside a
single `RunCommand` process — a `WebRequestSession` cannot be round-tripped through CLIXML.

```powershell
$base = "http://localhost:3000"
foreach ($path in @("/", "/archive", "/episodes")) {
  $response = Invoke-WebRequest -Uri "$base$path" -MaximumRedirection 0 -SkipHttpErrorCheck
  "$path -> $($response.StatusCode)"
}
```

Expected:
- `/` → 200
- `/archive` → 200, and the HTML contains `Watch` and no `Paper-backed episodes`
- `/episodes` → 307 with `Location: /archive`

Then, using a published monograph id from `/archive`, check `/archive/{id}` returns 200 with a
`<video` element and a `track` element in the HTML, and check `/episodes/{episodeId}` returns a 307
whose `Location` is `/archive/{monographId}`.

Finally, confirm the copy purge on the live HTML: a case-insensitive search of the `/archive`
response body must yield no occurrence of `Paper-backed episodes`, `All episodes`, `Latest Episodes`
or `EPISODE 0`. Research abstracts in the seed data are outside this change's control and may still
contain the word "episode".

No commit is made in this Task. If every gate passes, the branch is ready for review.

<!-- END OF PLAN -->
