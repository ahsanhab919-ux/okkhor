# Okkhor player overlay kit, vertical (9:16) — visual identity

Derived from the landscape kit (`video/overlay-kit/DESIGN.md`), the brand guide
(`docs/brand/BRAND_GUIDE.md` §§5, 12) and the ecosystem plan
(`docs/plans/2026-12-01-brand-asset-ecosystem.md` §2.2, `M7`). Same five jobs, same palette, same
one family of type, same motion grammar — **re-laid for a 9:16 frame**, where the copy has to
clear the player's right-hand action rail and the bottom caption zone rather than a progress bar.

## Style Prompt

The same five overlays as the landscape kit, answering the same five jobs — who is talking
(**lower-third**), where a claim comes from (**citation**), what this episode is (**title card**),
where we are in it (**chapter divider**), and that the thinking has moved on
(**diagram transition**) — but composed for the vertical frame. The plate is not centred on the
canvas: it is centred inside the **safe band** and nudged left of the canvas midpoint, so no name,
reference or headline ever sits under the like/share rail or the caption bar.

Every family renders on a **transparent canvas** and ships two ways: a solid **title card /
chapter divider / lower-third** reads on any footage because it carries its own scrim, and the
**diagram transition** is word-free geometry so it can land over a live shot. Nothing here is a
film; these are parts. The only place they meet as a sequence is `index.html`, a review reel.

## Colors

| Role | Hex | Use |
| --- | --- | --- |
| Ink | `#0f172a` | The scrim behind every plate (82–94 % opaque) |
| Mark | `#1d4ed8` | The master mark inside the lower-third and title card |
| Warmth | `#d97706` | The one warm rule / accent bar / "Source" label |
| Terminal ink | `#f4f6fb` | Names, titles, references |
| Terminal soft | `#94a3b8` | Secondary lines (research title, citation reference, eyebrow) |

The scrim is the contract: on paper footage or on black, the text sits on its own dark plate, so
contrast never depends on the shot under it.

## Typography

One family — **Manrope** (`400` body, `800` display), loaded from Google Fonts and localised
deterministically by the renderer. Unlike the idents (`M3`), an overlay's copy is **data, not
artwork** — a speaker's name and a citation change per episode — so these compositions ship a
webfont and inject text from `data-composition-variables`, never from outlined paths.

Type floor for reading text is **28 px** (2.6 % of the 1080 px short side). Every eyebrow,
reference and secondary line in the kit is at or above it.

## Safe band

The 9:16 gate checks the copy against the exact clear bands that **hyperframes 0.10.4** enforces
(core `safeAreas.js`), scaled onto the brand's `1080 × 1920` canvas:

| Zone | Band on 1080 × 1920 | Right edge |
| --- | --- | --- |
| YouTube Shorts | y 288–1248, x 48–888 | 888 |
| Instagram Reels | y 269–1248, x 65–1015 | 1015 |
| TikTok (upper band) | y 240–840, x 120–960 | 960 |
| TikTok (lower band) | y 840–1260, x 120–780 | **780** |

The intersection of all four is **x 120–888 above y 840** (Shorts caps it) and **x 120–780 below
y 840** (TikTok's lower band caps it), over **y 288–1248**. This kit takes the conservative reading
and anchors every plate to **x 120–780** for the full height, so a title that happens to sit low in
the frame still clears the rail. So panels and copy run `left: 120px` / `right: 300px` (⇒ 120–780)
and the bottom band sits at `bottom: 672px` (⇒ 1920 − 1248 = 672, clearing the caption zone). The
**title card** centres in the band and is margin-anchored at `margin-left: 120px; width: 660px`,
never on the canvas midpoint at 540.

## What NOT to Do

- No gradient text, no neon, no purple-to-blue washes.
- No opaque full-frame background — every family is `html, body { background: transparent }` so
  the identical file can be composited as an alpha layer over footage.
- No `class="clip"` on the `#root` div — only `#root` carries the composition attributes.
- No `repeat: -1`; decoratives drift on one bounded tween.
- No plugin-dependent GSAP (DrawSVG etc.). The diagram edges draw with `stroke-dashoffset` on a
  `pathLength="1"` line; the marks are filled outlines.
- No `left: 50%; transform: translate(-50%, -50%)` on a panel — a `scale` tween replaces the CSS
  transform and the panel's painted box reverts to `left: 50%`, drifting off-canvas. Centre with
  layout (a flex parent, or explicit `left`/`width`), not with a percentage transform.
- No copy is hard-coded for delivery: defaults exist only so the kit previews standalone.

## Families and their contracts

| Family | File | Duration | Variables (`data-composition-variables`) | Contract |
| --- | --- | --- | --- | --- |
| Lower-third | `compositions/lower-third.html` | 4.0 s | `speaker`, `researchTitle` | `C4` |
| Citation | `compositions/citation.html` | 4.0 s | `author`, `year`, `source` | `C5` |
| Title card | `compositions/title-card.html` | 4.0 s | `episodeLabel`, `title` | pairs `M5` |
| Chapter divider | `compositions/chapter-divider.html` | 3.4 s | `chapterLabel`, `chapterTitle` | — |
| Diagram transition | `compositions/diagram-transition.html` | 2.0 s | none (word-free) | — |

`index.html` mounts all five back to back over a neutral ground as a single **review reel**
(`19.4 s`); it is the index, not a delivery. Two kits at two ratios cover the same five contracts:
`video/overlay-kit/` is 16:9, this one is 9:16.

## Notes on the build

- **Alpha.** Each family is an independent, standalone HTML document whose root fills
  `1080 × 1920` with a transparent body. Export the layer with
  `hyperframes render -c compositions/<file>.html --format webm` (or `--format mov`, whose
  ProRes 4444 default keeps alpha); `--prores-profile 422` would drop it — do not use it here.
- **Variables.** Text arrives via `window.__hyperframes.getVariables()`, merged from the `<html>`
  `data-composition-variables` schema and any host `data-variable-values` override. Defaults are
  worked examples, not copy.
- **One motion idea.** Each plate enters from its own edge (`x`/`y` + `opacity`) as its accent
  draws (`scaleX`/`scaleY`), holds, then leaves the same way. The diagram is the exception: its
  edges draw out of the mark's hub, nodes land on `back.out`, then the whole graph scales and
  fades. The vertical kit re-uses the landscape timings verbatim — only the geometry is re-laid.
- **Silence is deliberate.** These are burn-in overlays — the programme carries the audio they
  sit over — so no family has an `<audio>` element, and the review reel is intentionally silent.
  This is the one place the gate's `film_silent` advisory is left standing (Craft: 0 errors).
- **Gate.** `npm run check` (with `--include-unmounted`, so every family is gated even though
  only the reel mounts them): Lint 0/0 · Runtime 0/0 · Layout 0 · Motion 0/0 · Contrast 10/10 ·
  Craft 0/1 · Audio 0/0.
