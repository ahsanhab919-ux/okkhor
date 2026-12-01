# Okkhor opening sequence — visual identity

Derived from the product theme (`app/(okhor)/theme.css`) and
`docs/plans/2026-12-02-video-experience-improvements.md` §S2.

## Style Prompt

A quiet, paper-to-dark brand ritual. The ident opens on **paper** — ink, the blue
master mark, one warm rule — and hands off to **black**, the colour of the player.
Nothing explodes; the motion is the slow confidence of a brand that has already earned
the viewer's attention. The two scenes are the *ident* (`0.0–3.0 s`) and the
*episode open* (`3.0–6.0 s`); together they are the six-second worst case before
frame 1 of an episode. The seam between them is a colour dip to black, not a jump cut,
so the transition into the video itself is invisible.

The motion is **sound-led**: the two scenes carry the brand's own sonic logo (M4), and
every entrance is pinned to one of its three ascending bell strikes, so the picture and
the sound arrive together rather than the sound merely underlining the picture.

## Colors

| Role | Hex | Use |
| --- | --- | --- |
| Paper | `#f4f6fb` | Scene 1 canvas |
| Ink | `#0f172a` | Wordmark on paper |
| Ink soft | `#475569` | Tagline on paper (≈7.4:1 on paper) |
| Mark | `#1d4ed8` | Primary stroke, rules, ambient glow |
| Warmth | `#d97706` | Secondary stroke (the one warm note) |
| Terminal | `#000000` | Scene 2 canvas and final handoff |
| Terminal ink | `#f4f6fb` | Wordmark on black |
| Terminal soft | `#94a3b8` | Sub-line on black (≈7.9:1) |

## Typography

One family — **Manrope** (`400` body, `800` display). No second face; the brand is a
single voice. Display is negative-tracked (`-0.035em`); the sub-line is wide-tracked
and upper-case so it reads as apparatus, not copy.

## What NOT to Do

- No gradient text, no neon, no purple-to-blue washes.
- No exit animation on any element except the final scene's fade to black.
- No `class="clip"` on scene divs — only `#root` carries the composition attributes.
- No `repeat: -1`; decoratives drift on a single bounded tween.
- No plugin-dependent GSAP (DrawSVG etc.). The mark is a **filled outline**, so it is
  revealed with a sweeping `mask` gradient, not a stroke dash.
- No second logo treatment for black. Scene 2 reuses the same master path and simply
  flips `--mark` context to the terminal palette — one mark, two surfaces.

## Notes on the build

- The mark is the **real master** (`public/brand/okkhor-mark.svg`) inlined at its
  authored 941 × 660 ink box. It is a filled outline — not a stroke — so it is swept on
  with a `mask` + `linearGradient` (`#wipe-1-rect` / `#wipe-2-rect` animate `x` from
  −1150 to 0). No GSAP Club plugin is required and every frame is deterministic.
- Scene 2 reuses the identical path at `150 × 105` with the terminal colours; the two
  wipes share one technique, so there is a single motion idea, not two.
- The audio is the brand's own **sonic logo** (`audio/okkhor-sonic-logo.wav`, M4) — three
  ascending bell strikes in G, peak-normalised to −1 dBTP in the master. The clip rides at
  `data-volume="0.7"` (−3.1 dB) so it sits under an episode's own mix. Clip timings:
  `data-start="0.45" data-duration="1.60"`.
- The audio-visual sync is explicit: strike 1 (0.45 s) sweeps the mark on, strike 2
  (0.79 s) draws the rule, strike 3 (1.23 s) lands the wordmark.
