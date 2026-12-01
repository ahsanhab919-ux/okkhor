# Okkhor micro-sting, landscape — visual identity

Derived from the opening sequence (`video/opening-sequence/DESIGN.md`) and the product theme
(`app/(okhor)/theme.css`). Same palette, same motion, same one idea — the reveal (M1) at
short-form speed.

## Style Prompt

The brand ident compressed into **one second**. It opens on **paper** — the blue master mark,
one warm rule, the wordmark — and dips to **black**, the colour of the player, so the cut into
the first frame of a short-form edit is invisible. Nothing new is designed: this is the six-second
reveal (M1) with the hold removed and the handoff kept. The whole picture lives in the first
two-thirds of a second; the last third is the dip.

The motion is **sound-led**: the entrances are pinned to the brand's own short-form sonic sting
(M4, `okkhor-sonic-logo-micro.wav`, 0.80 s), so the picture and the sound arrive together rather
than the sound underlining the picture.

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
- No tagline or sub-line. It is an ident, not a title card — the streaming intro (`M5`) owns copy.
- No second logo treatment for black.

## Notes on the build

- **Duration 1.0 s** — the ceiling of the `0.5–1 s` short-form slot (`M3`). The ident lands by
  ~0.66 s; the handoff occupies the remainder.
- The mark is the **real master** (`public/brand/okkhor-mark.svg`) inlined at its authored
  941 × 660 ink box, swept on with a `mask` + `linearGradient` (`#wipe-1-rect` animates `x` from
  −1150 to 0). No GSAP Club plugin; every frame is deterministic.
- The handoff is a dedicated black `.dim` layer that fades in above the content, so the final
  frame is pure `rgb(0,0,0)` — the same contract as `M1`/`M2` — and the cut to frame 1 of the
  content is a dip, not a jump.
- The audio is the brand's own **short-form sting** (`audio/okkhor-sonic-logo-micro.wav`, M4),
  the 0.80 s voice of the same three-stroke motif. It rides at `data-volume="0.7"` (−3.1 dB).
  Clip: `data-start="0.05" data-duration="0.80"`.
- **Sound is not load-bearing:** the picture reads fully with the audio off, and a silent export
  (`okkhor-sonic-logo-micro-silent.wav`) carries the same picture for edits (see `M9`).
