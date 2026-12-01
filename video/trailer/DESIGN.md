# Okkhor launch trailer — visual identity (landscape)

Derived from the product theme (`app/(okhor)/theme.css`) and
`docs/plans/2026-12-01-brand-asset-ecosystem.md` §7 (motion & sound guidelines).
Companion to the vertical cut (`video/trailer-vertical/`).

## Style Prompt

The long-form brand introduction, **launch only** (the `10–15 s` slot; this cut is `12 s`,
the length of the trailer audio master). It is the reveal's `paper → terminal` ritual
(`M1`) opened up: nothing new is drawn — the same master mark, the same warm rule, the
same wordmark and tagline — but each gets its own beat, and the whole picture is scored
by the brand's own twelve-second audio (`M4`). The film says the brand's full name once,
and hands off on the black terminal — the same closing frame the reveal (`M1`) ends on.

## Colours

| Role | Hex | Use |
| --- | --- | --- |
| Paper | `#f4f6fb` | Scene 1 canvas |
| Ink | `#0f172a` | Wordmark on paper |
| Ink soft | `#475569` | Tagline on paper (≈7.4:1 on paper) |
| Mark | `#1d4ed8` | Primary stroke, gradient rule, ambient glow |
| Warmth | `#d97706` | Secondary stroke (the one warm note) |
| Terminal | `#000000` | Scene 2 canvas and final handoff |
| Terminal ink | `#f4f6fb` | Wordmark on black |
| Terminal soft | `#94a3b8` | Sub-line on black (≈7.9:1) |

## Typography

One family — **Manrope** (`400` body, `800` display). Display is negative-tracked
(`-0.035em`); the sub-line is wide-tracked and upper-case so it reads as apparatus, not copy.

## Structure — three moves in twelve seconds

| Beat | Time | Picture | Sound (trailer master) |
| --- | --- | --- | --- |
| Bloom | `0.0–3.0 s` | The mark sweeps on (`0.3–1.2 s`), the warm rule draws (`1.5 s`), the wordmark lands (`2.55 s`) | first swell to ~1.5 s, second swell peaking at **~2.8 s** |
| Settle | `3.0–7.0 s` | the tagline *Research, in motion.* lands (`3.6 s`); the family holds, the mark breathes once | the shimmer begins its long, even decay |
| Handoff | `7.0–12.0 s` | colour dip to black (`6.6–7.0 s`), then the terminal lockup (`7.2–8.0 s`) holds, then the apparatus fades to the black terminal (`11.45–11.95 s`) | the decay tapers toward silence |

Every entrance is pinned to the score: the wordmark lands on the `~2.8 s` peak, and the
closing line holds ≈3 s on screen before the fade, so the picture and the sound arrive
together rather than the sound merely underlining the picture.

## What NOT to Do

- No gradient text, no neon, no purple-to-blue washes.
- No exit animation on any element except the final scene's fade to black.
- No `class="clip"` on scene divs — only `#root` carries the composition attributes.
- No `repeat: -1`; the mark's breath and the decoratives' drift are single bounded tweens.
- No plugin-dependent GSAP (DrawSVG etc.). The mark is a **filled outline**, so it is
  revealed with a sweeping `mask` gradient, not a stroke dash.
- No second logo treatment for black. Scene 2 reuses the same master path and simply
  flips `--mark` context to the terminal palette — one mark, two surfaces.

## Notes on the build

- The mark is the **real master** (`public/brand/okkhor-mark.svg`) inlined at its authored
  `941 × 660` ink box; it is swept on with a `mask` + `linearGradient` (`#wipe-1-rect` /
  `#wipe-2-rect` animate `x` from `−1200` to `0`). No GSAP Club plugin is required and every
  frame is deterministic.
- The audio is the brand's own **trailer master** (`audio/okkhor-sonic-logo-trailer.wav`,
  `M4`) — `12.00 s`, peak-normalised. Because the trailer is a standalone piece (never under
  an episode's mix), the clip rides at `data-volume="0.9"` rather than the reveal's `0.7`.
  Clip timings: `data-start="0" data-duration="12"`.
- The picture reads fully with the sound off (the whole narrative is carried by the mark,
  the rule, the wordmark and the tagline), and the reduced-motion path is a still card:
  hold the `settle` frame rather than animating.
