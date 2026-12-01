# Okkhor outro / end-screen — visual identity

Derived from the product theme (`app/(okhor)/theme.css`) and the same terminal palette as the
reveal. This is `M6` in `docs/plans/2026-12-01-brand-asset-ecosystem.md`.

## Style Prompt

The film cuts to black; the end-screen appears on that cut and holds. Two columns — the
**next-episode card** on the left, the brand and its **continue-learning** actions on the right.
The end experience is burn-in (the checklist allows it here), so "Replay" and "Episode guide" are
painted into the frame. No new colour, no new type: the terminal palette of the reveal, held still.

The end-screen is composed at frame 0: the card and the brand row are already on screen, so the
first frame is a complete end-card rather than an empty black frame — it doubles as the social
thumbnail. Only the supporting column (continue-learning, actions) reads in after the cut.

## Colors

Terminal `#000000` · Terminal ink `#f4f6fb` · Terminal soft `#94a3b8` · Mark `#1d4ed8` ·
Paper `#f4f6fb` (the poster plate). Same set as the reveal.

## Typography

One family — **Manrope** (`700` eyebrow/label/pills, `800` display). Left-aligned, apparatus reads
wide and upper-case. All reading text sits at or above the 28 px type floor (2.6 % of the 1080 px
short side) — eyebrow, poster tag, list label and pills included — so the Craft check stays at zero.

## Data

`index.html` carries one `<script id="episode-data" type="application/json">` block:

```json
{
  "next": { "episodeLabel": "Episode 02", "title": "…", "poster": "" },
  "continueLearning": ["…", "…", "…"]
}
```

The timeline reads it and injects the eyebrow, title, list and poster. **To re-render the end-screen
for a different episode, edit only that block** — the composition code does not change. If
`next.poster` is a path, the poster image replaces the branded plate; if it is empty, the plate
(mark on paper) stands in. The series name is deliberately not shown: on an end-screen it reads as
episode content, so the brand line stays only on the intro card.

**Next-episode selection and its fallback (`C6`).** The next slot is filled from the published
catalogue — the episode immediately after the current one in `publishedAt`-descending order. When
there is **no** eligible next episode (the last in the order, or a one-episode catalogue) the card
drops and the end-screen falls back to the continue-learning column alone: the same brand row, list
and actions, one centred column instead of two. The state is deterministic and testable without
editing the block — render it with
`npx hyperframes render -o renders/okkhor-outro-fallback.mp4 --variables '{"nextMode":"fallback"}'`.
The branch also activates on its own whenever `next.title` is blank, so a data block that simply
omits the next episode degrades gracefully rather than shipping an empty card. The end-screen is
composed at frame 0 in both states, so the fallback first frame is a complete card too. The
contract is frozen in [../../docs/brand/CONTENT_CONTRACTS.md](../../docs/brand/CONTENT_CONTRACTS.md) §3.

## What NOT to Do

- No hard-coded episode title anywhere in the markup a timeline touches — it comes from the data.
- No baked player chrome that belongs to native UI (play/pause, seek, volume, captions).
- No `repeat: -1`; the glow drifts on one bounded tween.
- No fade-out — an end-screen holds; it is the terminal state.

## Build notes

- The mark is the **real master** (`public/brand/okkhor-mark.svg`), reused twice at its
  941 × 660 ink box (the poster plate and the brand row).
- No audio: the end-screen sits under the episode's own music tail, and the brand ships a silent
  export. If a sting is wanted, add the `audio/okkhor-sonic-logo.wav` clip as in `M5`.
- Content sits inside a ≥10 % title-safe margin (`padding: 108px 192px` on a 1920 × 1080 frame).
