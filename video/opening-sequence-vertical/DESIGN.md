# Okkhor vertical opening sequence — visual identity

Derived from the product theme (`app/(okhor)/theme.css`), the brand guide
(`docs/brand/BRAND_GUIDE.md`), and the landscape master (`video/opening-sequence/`).

## Style Prompt

The landscape master's brand ritual, re-laid for a phone. It is **not a crop** of the 16:9
film: the frame is tall, so the content is a centred vertical column with far more air
above and below, and the mark leads larger because the screen is held close. The ident
opens on **paper** — ink, the blue master mark, one warm rule — and hands off to **black**,
the colour of the player. The two scenes are the *ident* (`0.0–3.0 s`) and the *episode
open* (`3.0–6.0 s`); together they are the six-second worst case before frame 1 of an
episode. The seam between them is a colour dip to black, not a jump cut.

The motion is **sound-led**: every entrance is pinned to one of the three ascending bell
strikes of the brand's own sonic logo (M4), identical to the landscape master, so the
16:9 and 9:16 films are the same film at two aspect ratios.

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
single voice. Display is negative-tracked (`-0.035em`); the sub-line is wide-tracked and
upper-case so it reads as apparatus, not copy.

## How 9:16 differs from 16:9

| Property | `16:9` master | `9:16` master |
| --- | --- | --- |
| Canvas | `1920 × 1080` | `1080 × 1920` |
| Mark (ident) | `262 × 184` | `380 × 266` |
| Mark (episode open) | `150 × 105` | `200 × 140` |
| Wordmark | `104 px` | `132 px` |
| Tagline | `36 px` | `44 px` |
| Sub-line | `30 px` / `0.22em` | `30 px` / `0.12em` |
| Scene padding | `120 × 160` | `288 / 120 / 672` (top / sides / bottom) |

Everything else — palette, type family, easing, timings, and the audio clip — is shared.
This is a re-layout of one motion idea, not a second design.

**Why the 9:16 padding is asymmetric.** On `1080 × 1920` the social safe band runs from
`y 288` (below the top chrome) to `y 1248` (above the caption bar and the right-hand
action rail). The landscape master can centre on the frame; the vertical master cannot, so
the content column is centred *inside the band* instead — `288` above, `1920 − 1248 = 672`
below — which puts it on the phone's optical centre with equal clearance top and bottom and
keeps every line clear of the platform's own UI. The lower part of that band is also
narrower than the upper part (the action rail), so the tracked sub-line is trimmed to
`30 px` / `0.12em` to stay inside it — verified by the layout pass of `npm run check`.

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
- The audio is the brand's own **sonic logo** (`audio/okkhor-sonic-logo.wav`, M4) — three
  ascending bell strikes in G, peak-normalised to −1 dBTP in the master. The clip rides at
  `data-volume="0.7"` (−3.1 dB) so it sits under an episode's own mix. Clip timings:
  `data-start="0.45" data-duration="1.60"`.
- The audio-visual sync is explicit: strike 1 (0.45 s) sweeps the mark on, strike 2
  (0.79 s) draws the rule, strike 3 (1.23 s) lands the wordmark.
