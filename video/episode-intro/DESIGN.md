# Okkhor episode intro — visual identity

Derived from the product theme (`app/(okhor)/theme.css`) and the same brand ritual as
`video/opening-sequence`. This is `M5` in
`docs/plans/2026-12-01-brand-asset-ecosystem.md`.

## Style Prompt

A shorter cousin of the reveal: the mark sweeps on paper, the brand wordmark lands, then a
colour dip hands off to the **episode title card** on terminal black. It is the same paper-to-dark
ritual, cut to **5.0 s** — the tightened worst case (the earlier S2 draft ran 6 s). Nothing
explodes; the motion stays sound-led on the brand's own sonic logo. The clip is a **separate file**
from the episode; the native skip control shows from 1.2 s.

The episode title card carries **only** the `অ` mark, the episode label and the title — the series
name is deliberately absent, so the card reads as *this episode*, not as brand furniture. The brand
line lives once, on the ident card.

## Colors

Paper `#f4f6fb` · Ink `#0f172a` · Mark `#1d4ed8` · Warmth `#d97706` · Terminal `#000000` ·
Terminal ink `#f4f6fb` · Terminal soft `#94a3b8`. Same set as the reveal — no new colour.

## Typography

One family — **Manrope** (`700` eyebrow, `800` display). The episode eyebrow is wide-tracked and
upper-case so it reads as apparatus; the title is negative-tracked display.

## Data

`index.html` carries one `<script id="episode-data" type="application/json">` block —
`{ episodeLabel, title }`. The timeline reads it and injects the text. **To brand the intro
for a new episode, edit only that block**; no composition code changes.

## What NOT to Do

- No baked skip button — the skip control is native (`F3`). The clip only guarantees the ≤5 s
  contract.
- No `repeat: -1`; decoratives drift on one bounded tween.
- No plugin-dependent GSAP. The mark is a filled outline revealed by a sweeping mask.
- No second logo treatment for black — the same master path, terminal palette.
- No exit animation except the final scene's fade to black.

## Build notes

- The mark is the **real master** (`public/brand/okkhor-mark.svg`) inlined at its 941 × 660 ink box,
  swept on with a `mask` + `linearGradient` (`#wipe-1-rect` / `#wipe-2-rect`, `x` −1150 → 0).
- Audio is the brand sonic logo (`audio/okkhor-sonic-logo.wav`), `data-start="0.45"`,
  `data-duration="1.6"`, `data-volume="0.7"`.
- Content sits inside a ≥10 % title-safe margin (`padding: 108px 192px` on a 1920 × 1080 frame).
