# Okkhor micro-sting, vertical — visual identity

Derived from the vertical opening sequence (`video/opening-sequence-vertical/DESIGN.md`) and the
product theme (`app/(okhor)/theme.css`). The landscape sting re-laid for a phone — **not** a crop.

## Style Prompt

The brand ident compressed into **one second**, on a phone. It opens on **paper** — the blue master
mark, one warm rule, the wordmark — and dips to **black**, the colour of the player, so the cut into
the first frame of a Reel or Short is invisible. The composition is the vertical reveal (M2) with
the hold removed and the handoff kept.

The motion is **sound-led**: the entrances are pinned to the brand's own short-form sonic sting
(M4, `okkhor-sonic-logo-micro.wav`, 0.80 s).

## Colors

| Role | Hex | Use |
| --- | --- | --- |
| Paper | `#f4f6fb` | Canvas |
| Ink | `#0f172a` | Wordmark on paper |
| Mark | `#1d4ed8` | Primary stroke, ambient glow |
| Warmth | `#d97706` | The one warm rule |
| Terminal | `#000000` | The dip and the final handoff frame |

## Typography

**No typeface is loaded.** The wordmark is the outlined master
(`public/brand/okkhor-wordmark.svg`) — Manrope `800`, negative-tracked (`-0.035em`) — inlined as
pure path geometry, so the ident ships no webfont and needs nothing localised at render time. No
sub-line: a one-second sting carries only the mark and the wordmark.

## What NOT to Do

- No gradient text, no neon, no purple-to-blue washes.
- No `class="clip"` on the scene div — only `#root` carries the composition attributes.
- No `repeat: -1`; the decoratives drift on a single bounded tween.
- No plugin-dependent GSAP (DrawSVG etc.). The mark is a **filled outline**, revealed with a
  sweeping `mask` gradient, not a stroke dash.
- No tagline or sub-line. It is an ident, not a title card.
- Not a crop of the landscape sting: the column, the mark scale and the type size are re-laid.

## Notes on the build

- **Duration 1.0 s** — the ceiling of the `0.5–1 s` short-form slot (`M3`).
- **Safe band.** On 1080 × 1920 the column is centred inside the `9:16` social safe band
  (y 288–1248), not the geometric centre: padding is `288px 120px 672px`, so the lockup clears the
  top chrome and the bottom caption bar / action rail (`BRAND_GUIDE §12`).
- The mark is the **real master** (`public/brand/okkhor-mark.svg`) inlined at its authored
  941 × 660 ink box, swept on with a `mask` + `linearGradient`. On 9:16 it leads larger than on
  16:9 (`336 × 236` vs `232 × 163`), because the phone is held close.
- The handoff is a dedicated black `.dim` layer above the content, so the final frame is pure
  `rgb(0,0,0)` — the same contract as `M1`/`M2`.
- The audio is the brand's own **short-form sting** (`audio/okkhor-sonic-logo-micro.wav`, M4),
  riding at `data-volume="0.7"` (−3.1 dB). Clip: `data-start="0.05" data-duration="0.80"`.
- **Sound is not load-bearing:** the picture reads fully with the audio off.
