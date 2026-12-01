# Hero Billboard — admin-curated, artwork-first archive hero

- **Date:** 2026-12-01
- **Status:** Approved — 2026-12-01
- **Author:** brainstorming session (user-directed)
- **Scope:** the `/archive` hero billboard only. The wider archive CMS is a separate spec (see §12).

## 1. Problem

The `/archive` hero rotates `episodes.slice(0, 3)` every 8 seconds
([watch-screen.tsx](../../../src/modules/experience/ui/consumer/watch-screen.tsx)). Only one of those
three items has a playable source; the other two resolve to `{ kind: "unavailable" }` through
[playback-source.ts](../../../src/modules/experience/ui/consumer/playback-source.ts).

Three defects follow:

1. **The hero shows a broken card.** When the rotation lands on a source-less slide, `WatchPlayer`
   early-returns its `unavailable` branch *before* `compact` is applied
   ([watch-player.tsx](../../../src/modules/experience/ui/consumer/watch-player.tsx)). The result is
   a light, bordered 16:9 card reading "This video is not available yet." floating inside the black
   media column — the reported "after a sudden time it says the video is not available, and the
   player becomes visible".
2. **The billboard mutates watch state.** The hero reuses `WatchPlayer`, which persists a
   device-local position every 5 seconds from `handleTimeUpdate`. An auto-rotating hero therefore
   marks featured titles as "in progress", polluting thumbnail progress overlays and Continue
   Watching.
3. **Nobody can curate it.** There is no hero, billboard, featured, or promo concept anywhere in
   `migrations/` or `src/`. What the hero promotes is an accident of `slice(0, 3)`.

## 2. Goals

1. The archive hero is a full-bleed, **artwork-first** billboard that never renders a player,
   transport control, or an error string.
2. An admin decides which slides appear, in what order, on what schedule, with what copy and media.
3. The hero never writes watch progress.
4. Promotional slides can be scheduled with a start/end window and can exist without a backing
   content item.
5. Slide transitions crossfade and honour `prefers-reduced-motion`.
6. No new runtime dependency is introduced.

## 3. Non-goals

- Track B — the archive CMS (discipline/tag model, episode admin CRUD, content editing UI). Separate
  spec.
- three.js / WebGL shader transitions. Considered and explicitly dropped during brainstorming.
- Hover-preview video on rail cards.
- Streaming-provider adapters (`mux`, `cloudflare_stream`).
- Re-encoding, replacing, or adding media assets.

## 4. Decisions log

| # | Decision | Chosen |
|---|---|---|
| 1 | Scope | **Track A only** — hero billboard; archive CMS deferred to its own spec |
| 2 | Build order | **A1 contract → A2 presentation → A3 admin UI** |
| 3 | Hero composition | **Full-bleed billboard** — media fills the hero, text overlays the left over a scrim |
| 4 | Transition | **CSS crossfade** (artwork-first, preload-next) |
| 5 | three.js | **Dropped** |
| 6 | Rotation | **All active slots**, in admin order, looping; dots = slot count; no cap |
| 7 | Hero rendering | **New `HeroMedia` island** — no player, no chrome, no telemetry |
| 8 | Model | **`hero_slots` table** + `/api/admin/hero/slots` + `/admin/hero` |
| 9 | Empty state | Fall back to the existing newest-3 heuristic so the hero never disappears |

## 5. A1 — Data contract

A new table is the only shape that expresses ordering, scheduling, free-standing promos, and
per-slot media overrides together. A boolean flag on `content_items` cannot express promos or
scheduling; a JSON config file is not admin-editable at runtime and carries no validation or auth.

**New:** `migrations/<timestamp>_create_hero_slots.cjs`

```
hero_slots
  id                text PRIMARY KEY
  kind              text NOT NULL                  -- 'item' | 'promo'
  item_id           text NULL REFERENCES content_items(id) ON DELETE CASCADE
  sort_order        integer NOT NULL
  active            boolean NOT NULL DEFAULT true
  starts_at         text NULL                      -- ISO-8601 UTC
  ends_at           text NULL                      -- ISO-8601 UTC
  headline          text NULL                      -- billboard title override
  summary           text NULL                      -- one-liner override
  poster_object_key text NULL                      -- media_assets.object_key
  video_object_key  text NULL                      -- media_assets.object_key
  cta_label         text NULL
  cta_href          text NULL
  created_at        text NOT NULL
  updated_at        text NOT NULL
```

Timestamps are ISO-8601 UTC `text`, matching the existing convention in `content_items`,
`media_assets`, and `video_productions`. ISO-8601 UTC compares lexicographically, so window
filtering is a plain string comparison and needs no cast.

**Index:** `hero_slots_active_sort_idx` on `(active, sort_order)` — the only read pattern.

**Resolution rules.** For `kind = 'item'`, the slide's headline, summary, poster, video, and secondary
CTA are derived from the linked `content_items` row and its episode; any non-null column on the slot
overrides the derived value. The derived video is the episode's `videoReference` (a direct URL); a
`video_object_key` override is a `media_assets` row. Both resolve to the same `videoSrc` string, so
the island never learns which kind it received. For `kind = 'item'` the primary CTA defaults to
`Watch → /archive/<item_id>` and the secondary CTA to `Read Paper → /archive/<item_id>`; the slot's
`cta_label` / `cta_href` override the primary CTA when present, so `primaryCta` is always defined.
For `kind = 'promo'`, nothing is derived — `headline`, `poster_object_key`, `cta_label`, and
`cta_href` are required.

**Validation** (Zod at the API boundary, mirroring the existing admin route schemas):

- `kind = 'item'` ⇒ `item_id` required, must exist, and must be `published`.
- `kind = 'promo'` ⇒ `headline`, `poster_object_key`, `cta_label`, `cta_href` required.
- `starts_at` / `ends_at` parse as ISO-8601; `ends_at > starts_at` when both are present.
- `sort_order` is a non-negative integer. Reorder requests are normalised to a dense sequence by the
  service; reads tie-break on `id` so ordering is stable.

## 6. A2 — Presentation

**New module surface:** `src/modules/hero/` (modular monolith, ADR-001) holding the domain type, the
service, and the repository. **New islands:** `HeroBillboard` and `HeroMedia` under
`src/modules/experience/ui/consumer/`.

**Why a new island rather than `WatchPlayer`.** `WatchPlayer` owns resume, progress persistence,
buffering UX, and transport. None of that belongs in a billboard, and reusing it is what produced
defect 2 in §1. `HeroMedia` owns exactly one thing: show the slide's artwork, and optionally a muted
looping video above it.

**Anatomy** (bottom to top):

1. Artwork layer — the slide poster, `object-cover`, always mounted.
2. Video layer — the active slide's `<video>`, mounted only when `videoSrc` is present and
   `canplay` has fired for it; otherwise this layer never exists.
3. Scrim — left-to-right gradient over the media, so overlaid text stays legible.
4. Text block — headline, one-liner, meta, primary and secondary CTA.
5. Dots and hover arrows.

**Behaviour:**

- Rotation every 8s across all slots, in `sort_order`. Paused on hover and on focus within.
- Crossfade between slides at ~700ms. The outgoing layer stays mounted until the incoming fade
  completes, so there is never a black frame.
- The next slot's **artwork** is preloaded. Video is mounted on activation only — the poster is what
  the user actually sees mid-transition, and pre-buffering every slot's video is the one change that
  would make this expensive.
- Single active slot ⇒ no rotation, no dots.
- `prefers-reduced-motion: reduce` ⇒ no autoplay, no rotation, no crossfade; the first slot renders
  as static artwork.
- Dots are buttons with accessible names; the billboard is reachable and steppable by keyboard.

**Removal.** The inline hero markup in `watch-screen.tsx` is deleted, and `compact` is removed from
`WatchPlayer` — the hero is its only consumer, so the hero-backdrop branch added to that component
becomes dead code once `HeroMedia` exists.

**Props contract** (plain data in, ADR-002 — no entities or repositories cross to the client):

```ts
export type HeroSlide = {
  id: string;
  headline: string;
  summary: string;
  meta: string; // server-composed: discipline · date · difficulty
  posterSrc: string;
  videoSrc?: string; // present only when the slide is actually playable
  primaryCta: { label: string; href: string };
  secondaryCta?: { label: string; href: string }; // "Read Paper" on item slots
};
```

## 7. A3 — Admin curation

**New route:** `/admin/hero`, gated by the same admin capability check the other `/admin` pages use
(see [admin/content/page.tsx](../../../app/admin/content/page.tsx)).

The screen lists every slot with its active state and schedule window, and provides:

- drag-to-reorder, persisted by a normalised `sort_order` write;
- an active toggle;
- start/end date pickers;
- media pickers for poster and video, reusing the existing media module
  (`src/modules/media/**`) — no new upload path is built;
- headline / summary override fields;
- CTA label and href;
- a slot-type switch (`item` picker vs free-standing promo).

**API:**

- `GET /api/admin/hero/slots` — all slots, including inactive, ordered.
- `POST /api/admin/hero/slots` — create.
- `PATCH /api/admin/hero/slots/[id]` — update, activate/deactivate, reorder.
- `DELETE /api/admin/hero/slots/[id]` — remove.

All four return `401` unauthenticated and `403` without the admin capability, and `400` with field
detail on validation failure.

## 8. Read path

`app/(okhor)/archive/page.tsx` resolves the hero server-side and passes plain data down to
`WatchScreen` → `HeroBillboard`, alongside the existing `heroPlaybackByItemId` map.

- `hero-service.listActiveHeroSlots(now)` filters `active = true`, applies the schedule window, joins
  `content_items` filtered to `status = 'published'`, orders by `sort_order`, and resolves each
  `*_object_key` to a URL through the media module.
- If the result is empty, the page falls back to the existing newest-3 heuristic so the hero never
  disappears — this is what keeps the change ship-safe before any admin has curated anything.

## 9. Failure and edge cases

| Case | Behaviour |
|---|---|
| Slotted item deleted | `ON DELETE CASCADE` removes the slot |
| Slotted item unpublished | Excluded by the read join |
| Video missing or errors | Artwork only — the video layer never mounts or is dropped silently |
| Every video fails | The billboard still renders as a static artwork hero |
| Zero active slots | Newest-3 heuristic fallback |
| Single slot | No rotation, no dots |
| Reduced motion | Static first slot |
| Promo without a poster | Rejected at validation |

## 10. Testing

- **`hero-service` (unit):** window filtering before/inside/after; ordering and tie-break;
  unpublished items excluded; empty result.
- **`HeroMedia` (unit/component):** artwork only when `videoSrc` is absent; renders `<video>` when
  present; the module performs no watch-progress writes (it does not import `watch-state`).
- **`HeroBillboard` (component):** rotation advances; crossfade class applied; reduced-motion renders
  static; dots reflect slot count; pause on hover/focus.
- **`/api/admin/hero/slots` (integration):** 401 unauthenticated, 403 without capability, 400 on
  invalid payloads, and create/patch/reorder/delete happy paths.
- **Regression:** `/archive` still renders its hero when `hero_slots` is empty.

## 11. Rollout

A1, A2, and A3 are each independently shippable. Note one sequencing consequence worth stating
plainly: **the user-visible defect in §1 is fixed by A2, not A1.** A1 alone changes no visible
behaviour until an admin curates a slot, because the empty-state fallback is the current heuristic.
A1 and A2 are therefore best treated as one release; A3 follows.

## 12. Follow-ups

- **Track B — archive CMS** (its own spec): a real discipline/tag model with admin CRUD (today
  disciplines are inferred from item tags via `listDistinctPublishedTags`), episode admin UI over the
  existing `createEpisode` / `updateEpisode` / `reviewEpisode` services, and content editing over
  `createContentItem` / `updateContentItem`.
- Rail-card hover previews remain a non-goal until preview assets exist.
