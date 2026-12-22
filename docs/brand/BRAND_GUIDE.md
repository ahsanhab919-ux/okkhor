# Okkhor Brand Guide

**Version:** 1.13
**Date:** 2026-12-01
**Owner:** Design (`D`)
**Governing spec:** [../archive/plans/2026-12-01-brand-asset-ecosystem.md](../archive/plans/2026-12-01-brand-asset-ecosystem.md)

One master vector identity, responsive variants, platform exports. There is **one** mark and **one**
wordmark; every other asset is a variant or an export of those. Nothing here is a per-platform
redesign.

---

## 0. The masters

| Master | File | Owns |
|---|---|---|
| The mark — the বাংলা `অ`, fully outlined | `public/brand/okkhor-mark.svg` | App icon, favicon, watermark, avatar, loader |
| The wordmark — `Okkhor` (Manrope 800, outlined) | `public/brand/okkhor-wordmark.svg` | Header, store listing, title cards |
| The bilingual wordmark — `Okkhor` over `অক্ষর` | `public/brand/okkhor-wordmark-bilingual.svg` | Locale-aware surfaces |
| The sonic logo — two-beat bowed contrabass resonance (`Prestige Cinema`, v2.0) | `public/audio/okkhor-sonic-logo.wav` | Ident, outro, app sound (§5) |

Every master is **font-independent**: pure `<path>` geometry, zero `<text>` nodes, no embedded font
file. They render identically everywhere without shipping a typeface.

**Motion masters.** The identity also ships as **two** motion layouts of one idea — a landscape
reveal at [`video/opening-sequence/`](../../video/opening-sequence/) (`1920 × 1080`) and a vertical
reveal at [`video/opening-sequence-vertical/`](../../video/opening-sequence-vertical/)
(`1080 × 1920`, a re-layout — *not* a crop). Both are six seconds, run paper → black, and end on
pure black to hand off to the player. Both pass the motion gate `npm run check` clean and render a
`rgb(0,0,0)` final frame; each project carries its own `DESIGN.md`.

### Geometry (logical units, as authored)

| Asset | viewBox | Ink aspect | Notes |
|---|---|---|---|
| Mark | `941 × 660` | `1.426 : 1` | One contour; stem 116 u; top bar 95 u |
| Wordmark | `6964 × 1500` | `4.643 : 1` | Six glyphs, weight 800; stem 278 u |
| Bilingual wordmark | `6964 × 2530` | `2.753 : 1` | `অক্ষর` set to 820 u ink height (scale `1.165`) |
| Horizontal lockup | `9446 × 1500` | `6.297 : 1` | Mark at 2×, 600 u gap, vertically centred |
| Stacked lockup | `6964 × 3420` | `2.036 : 1` | Mark centred above the wordmark, 600 u gap |
| App-icon tile | `N × N` | `1 : 1` | Content ratio `0.65625`; corner radius `0.2266 × N` |
| Open Graph card | `1200 × 630` | `1.905 : 1` | Paper ground, tile, bilingual wordmark, one warm tick |

---

## 1. Clear space & minimum size (`D3`)

**One rule.** Clear space `x` = the mark's stroke weight.

- The mark's vertical stem measures **116 units** of its 660-unit height → `x ≈ 0.18 × H`.
- The wordmark's stem measures **278 units** of its 1500-unit height → `x ≈ 0.185 × H`.

So in practice: **reserve at least `0.18 × H` of empty space on every side**, where `H` is the ink
height of the asset you are placing. No type, edge, rule, or image may enter that band.

| Asset | Digital minimum | Print minimum |
|---|---|---|
| Mark | `16 px` (favicon floor); prefer `≥ 24 px` | `6 mm` |
| Wordmark | `96 px` wide | `24 mm` |
| Horizontal lockup | `140 px` wide | `36 mm` |
| Stacked lockup | `96 px` wide | `24 mm` |
| App icon | `1024 × 1024` source; `512 × 512` Play; `180 × 180` iOS | — |

At the horizontal-lockup minimum of 140 px the wordmark cap-height is ≈ 22 px, above the 16 px
legibility floor. Below the minimums, switch to the mark alone.

---

## 2. Responsive variant map (`D4`)

Exactly one file per surface. Do not improvise a logo.

| Surface | File |
|---|---|
| Browser favicon, 16/32/48 | `app/favicon.ico` |
| Browser tab (SVG / PNG) | `app/icon.svg`, `app/icon.png` |
| iOS home screen | `app/apple-icon.png` (`180 × 180`) |
| Android / Google Play | `public/brand/app-icon-512.png` |
| PWA (installable), maskable | `public/brand/app-icon-192.png`, `app-icon-512.png`, `app-icon-maskable-512.png` |
| App-store artwork source | `public/brand/app-icon-1024.png` |
| Website header | `public/brand/okkhor-lockup-horizontal.svg` |
| Mobile navigation / compact | `public/brand/okkhor-mark.svg` |
| Login / onboarding / stacked | `public/brand/okkhor-lockup-stacked.svg` |
| Social link preview | `public/brand/og-default.png` (`1200 × 630`) |
| Bengali-aware surface | `public/brand/okkhor-wordmark-bilingual.svg` |
| Player watermark / tint | `public/brand/okkhor-mark-mono.svg` |

The manifest that wires the PWA icons lives in `app/manifest.ts`; the Open Graph card is referenced
from `app/layout.tsx` (`metadata.openGraph` / `metadata.twitter`).

---

## 3. Colour variants (`D5`)

Values come from `app/theme.css` — the `--okkhor-*` token set. **No hand-picked hexes.**

| Variant | File(s) | Fill | Use |
|---|---|---|---|
| Full colour | `okkhor-mark.svg`, `okkhor-wordmark.svg`, lockups | `--okkhor-primary` (`#1d4ed8` light · `#adc6ff` dark) | Default on any ground |
| Mono ink | `okkhor-mark-ink.svg` | `--okkhor-on-surface` (`#0f172a`) | One-colour print, stamps, engraved |
| Mono paper (reverse) | `okkhor-mark-reverse.svg` | `--okkhor-surface` (`#f4f6fb`) | On terminal / dark ground |
| Single colour (tint) | `okkhor-mark-mono.svg` | `currentColor` | Watermark, avatar tint, CSS-driven contexts |

Measured contrast (WCAG 2.1, ≥ 4.5:1 required):

| Pair | Ratio | Pass |
|---|---|---|
| `#1d4ed8` on paper `#f4f6fb` | `6.20 : 1` | ✅ AA |
| `#adc6ff` on terminal `#10141a` | `10.82 : 1` | ✅ AA / AAA |
| Ink `#0f172a` on paper `#f4f6fb` | `16.51 : 1` | ✅ AAA |
| Paper `#f4f6fb` on terminal `#10141a` | `17.08 : 1` | ✅ AAA |

The warm accent `--okkhor-tertiary-container` (`#d97706`) is **decorative only** — used as the single
rule on the Open Graph card and for ambient glow. It never carries text or the mark at small sizes.

---

## 4. Typography & licence (`D6`)

The `অ` is **drawn, not typed**. The masters are outlines traced from real glyphs, and the source
typefaces are **not shipped inside any SVG**.

| Face | Source | Role | Licence |
|---|---|---|---|
| Hind Siliguri (SemiBold) | Google Fonts | The বাংলা `অ` and `অক্ষর` | SIL Open Font License 1.1 |
| Manrope (variable, `wght 800`) | Google Fonts | The `Okkhor` wordmark | SIL Open Font License 1.1 |

- Fallback stack for live text near the brand: `var(--font-bangla-family)` → `Hind Siliguri` →
  system Bengali; `var(--font-manrope)` → `Manrope` → `system-ui`.
- Both faces are OFL-1.1, which permits outlining and derivative vector artwork; the licence notice
  is retained here and no font binary is distributed in `public/brand/`.
- Inter (`--font-inter`) is UI/body only and never appears inside a mark.

---

## 5. Sonic logo (`M4` · v2.0 `Prestige Cinema`)

The brand's audio identity is a **two-beat bowed contrabass & concert acoustic bass resonance**
against a dead-quiet hall floor — zero vocals, zero humming, zero percussion, and zero imitation of
existing streaming audio logos.

**The motif — "resonant double-pulse."** One crisp, grounded acoustic opening strike, a brief
poised pause, and a deeper, fuller vibrating low-string answer that blooms through the room and
decays cleanly into silence. It replaces the v1.0 additive-synthesis three-bell chime (`G3 → D4 → G4`).

**Master & exports.** 44.1 kHz · stereo · 24-bit PCM WAV, true-peak limited to **−1.0 dBTP** (with
`…-silent.wav` digitally silent stems and `192 kbps` AAC `+faststart` `.m4a` web deliveries for all
four durations).

| File | Duration | Role | Loudness / Peak |
|---|---|---|---|
| `public/audio/okkhor-sonic-logo.wav` | 1.60 s | **Master** — the ident sting | −14.0 LUFS · −1.6 dBTP |
| `public/audio/okkhor-sonic-logo-micro.wav` | 0.80 s | Short-form micro-sting (0.5–1 s slot) | −14.0 LUFS · −2.3 dBTP |
| `public/audio/okkhor-sonic-logo-ident.wav` | 4.00 s | Streaming ident (3–5 s slot) | −14.0 LUFS · −1.0 dBTP |
| `public/audio/okkhor-sonic-logo-trailer.wav` | 12.00 s | Brand trailer opening (Take A → B → C arc) | −13.8 LUFS · −1.0 dBTP |

Every duration ships a **silent export** (`…-silent.wav`, digitally silent) and an **AAC delivery**
(`.m4a`, 192 kbps, `+faststart`) for web playback.

**Rules & provenance.**

- Sound is **never load-bearing**: every film has a `prefers-reduced-motion` variant and a
  muted-playback (visual-only) path, and the picture reads fully with the audio off.
- The sting rides **under** an episode's own mix — in the opening sequence and episode intro it
  plays at `0.7` (−3.1 dB), and in trailers at `0.9`, never above the master ceiling.
- **Provenance & IP note:** v2.0 (`Prestige Cinema`, Option C) was generated with **Google Lyria 4**
  via OpenRouter (`raw-lyria4-prestige.mp3`) and mastered locally with FFmpeg (`highpass 28 Hz`,
  EBU R128 loudnorm, `−1.0 dBTP` true-peak limiter). No vocals, lyrics, or third-party recordings are
  sampled. Because AI-generated audio cannot carry traditional human-authored copyright in most
  jurisdictions, re-record the exact two-beat contrabass motif with a live session player before
  filing a formal sound trademark.

---

## 6. Source-file policy & naming (`D9`, `C8`)

- **Source → export.** The outlined master SVGs are the source for every raster (PNG / ICO / OG).
  The SVGs' own source is the `অ` glyph of Hind Siliguri at 1000 upem and `Okkhor` in Manrope
  `wght 800` at 2000 upem, extracted and outlined by the brand build. No export exists without this
  provenance.
- **Sources versioned apart from exports.** Editable sources (font binaries + the extraction/build
  script) are kept out of `public/`; `public/brand/` holds delivery files only. The sonic logo's
  synthesis script likewise lives outside the repo — only the WAV/AAC masters ship in `public/audio/`.
- **Naming:** `<brand>-<asset>-<ratio|size>-<variant>.<ext>`
  — e.g. `okkhor-mark-ink.svg`, `okkhor-reveal-9x16-master.mp4`, `okkhor-mark-tile-512.png`,
  `okkhor-sonic-logo-ident.wav`.
- **A version** is `MAJOR.MINOR`: `MAJOR` changes a master's geometry (re-export everything);
  `MINOR` adds or fixes a variant without moving the master.

### QC checklist (a second person can sign off from this alone)

- [ ] Legible at the asset's minimum size (mark at 16 px, lockup at 140 px)
- [ ] Clear space ≥ `0.18 × H` on all four sides
- [ ] Contrast ≥ 4.5:1 against the actual ground
- [ ] Correct ratio, never stretched or squashed
- [ ] Inside the platform safe zone (no button/caption overlap)
- [ ] Correct variant for the ground (colour / ink / paper / mono)
- [ ] Source pointer and version recorded

---

## 7. Do / don't

| ✅ Do | ❌ Don't |
|---|---|
| Use a supplied file as-is | Recolour the mark outside the token set |
| Keep `0.18 × H` clear space | Crowd the mark, or place it on a busy photo |
| Scale the whole lockup proportionally | Stretch, squash, or re-space `Okkhor` |
| Switch to the mark below lockup minimums | Use the lockup below 140 px |
| Use mono / reverse on flat colour | Add gradient, outline, shadow, or rotation |
| Pick the variant that matches the ground | Rebuild the mark from a system font |

---

## 8. Accessibility & performance (`F6`, `F7`)

- Every motion asset ships a `prefers-reduced-motion` variant and a muted-playback (visual-only)
  path; sound is never load-bearing.
- All brand surfaces meet WCAG AA (see §3); captions are always toggleable and never burned in.
- Budgets: mark SVG `≤ 4 KB` (shipped: **716 B**), Open Graph image `≤ 200 KB` (shipped: **11 KB**),
  app icon `512 × 512 ≤ 30 KB` (shipped: **6 KB**). Icons are lazy except the favicon.

---

## 9. Export presets (`C1`) — production canvases

Four ratios, authored once and reused; portrait/square social output is a crop of the `9:16` master,
never a new design.

| Preset | Canvas | Primary use |
|---|---|---|
| `9:16` | `1080 × 1920` | Reels, Stories, Shorts, mobile feed |
| `4:5` | `1080 × 1350` | Instagram / Facebook / LinkedIn feed |
| `1:1` | `1080 × 1080` | Quote cards, profile campaigns |
| `16:9` | `1920 × 1080` | YouTube long-form, site trailer, episodes |

The runnable form of these presets — export recipes, verification and the delivery contract — lives
in [EXPORT_PRESETS.md](./EXPORT_PRESETS.md), with the machine-readable set in
[presets.json](./presets.json).

---

## 10. Thumbnail & poster set (`C2`)

One template, three canvases. The catalogue thumbnail, the mobile poster and the fullscreen cover
are the **same composition at three crops** — a smaller mark, the episode title, the episode's own
frame — never three designs. All three are authored from the brand's own masters and the `--okkhor-*`
palette; no hand-picked hex, no second typeface.

| Asset | Canvas | Ratio | Surface |
|---|---|---|---|
| Episode thumbnail | `1920 × 1080` | `16:9` | Streaming catalogue, YouTube, site listing |
| Portrait poster | `1080 × 1350` | `4:5` | Mobile catalogue, Instagram / Facebook feed |
| Fullscreen cover | `1080 × 1920` | `9:16` | Mobile learning feed, Reels / Shorts cover |

**Composition (per canvas).**

- **Ground** — the episode's own frame, graded to the terminal range, or paper when the frame is too
  busy to carry type. One ground per asset, never a collage.
- **Mark** — `okkhor-mark-reverse.svg` (paper) on a dark frame, `okkhor-mark.svg` on paper, placed
  top-left inside the card at `H = 6%` of the canvas height, with its full `0.18 × H` clear space
  honoured. The mark never sits in the top chrome band, the bottom caption band, or the right-hand
  action rail (see `C7`).
- **Title** — the episode title in the headline face (`--font-headline`; Manrope 800, or Hind
  Siliguri 600 for Bengali), one to three words per line, at most three lines, left-aligned. Title
  ink is paper on a dark ground or ink on paper — always ≥ 4.5:1 against the ground it sits on.
- **Warm tick** — the single decorative `--okkhor-tertiary-container` rule, ≤ `H = 0.5%` thick, at
  most one per asset. It never carries text.
- **Nothing else.** No episode-number badge, no platform chrome, no captions, no button glyphs — the
  streaming UI and the player draw their own.

**The poster is the first meaningful frame.** The player's `poster` attribute must be the video's
**own first content frame** — the frame the picture returns to the moment playback starts — so
poster → play is visually continuous with no jump and no logo-only card before a different first
frame. In the ident pipeline that is the reveal's hand-off frame; for an episode it is the first
frame after the opening. Pixel-match the poster to that frame; never reuse a cover.

**Safe zones.** Title and mark stay inside the central `80%` of the canvas; the outer `10%` on every
edge is reserved for platform chrome (see `C7` and the export presets in §9).

**Delivery.** WebP, one file per canvas, `≤ 120 KB` each at the sizes above (`q ≈ 80`), sRGB, no
alpha. Naming: `okkhor-ep-<id>-thumb-16x9.webp`, `…-poster-4x5.webp`, `…-cover-9x16.webp`.

---

## 11. Caption & subtitle style (`C3`)

One style for every track. Bengali and English share the same box, weight, colour and position; only
the glyphs differ. Captions are **never burned in** — the picture is authored clean and the player
draws the text from `.vtt`, so one master serves every language and the viewer can toggle it off.

**Format & files.**

- Web speech track: `.vtt` (WebVTT) — UTF-8, no BOM, `WEBVTT` header, one blank line between cues.
- Delivery / handoff: `.srt` exported from the same source, with identical text and timing.
- Reference files: `public/captions/first-episode.{en,bn}.vtt` (player) and the matching
  `…{en,bn}.srt` (handoff).

**Type.**

| Property | Value |
|---|---|
| Family | `--font-bangla-family` (Hind Siliguri) → `--font-inter` (Inter) → `system-ui` |
| Weight | `600` |
| Size | `clamp(16px, 2.4vw, 26px)` — one scale for both languages |
| Line height | `1.35` |
| Colour | paper `#f4f6fb` (`--okkhor-surface`) |
| Box | `rgb(0 0 0 / 0.72)` scrim behind the cue only |
| Shadow | `0 1px 2px rgb(0 0 0 / 0.9)`, `0 0 8px rgb(0 0 0 / 0.55)` — an edge ring for busy frames |

Paper on the scrim measures **≥ 8:1** even over a pure-white frame and **≈ 19:1** over black — AA at
the smallest size, AAA for the larger ones. The scrim is the only background; there is no per-word
styling and no drop-shadow on individual glyphs.

**Position.** Centred in the lower third, above the native control bar and the platform caption bar.
Every cue carries `align:center position:50% line:88%`; the reference VTTs demonstrate the setting.

**Line & timing rules.**

- At most **2 lines**; ≤ **42 characters** per line, in Bengali or Latin.
- Reading speed ≤ **20 characters/second**; each cue ≥ **1.0 s** and ≤ **6.0 s**.
- Split a sentence at clause boundaries, never mid-word; a cue never spans a cut.
- No speaker labels inside a cue — attribution is a lower-third (`C4`), not a caption.

**In-app rendering.** The style lives once in [`app/theme.css`](../../app/theme.css)
via `video::cue`, so the player matches this guide without per-episode CSS, and the picture never
carries a burned-in line.

---

## 12. Safe zones & sizes (`D7`, `C7`)

Never one universal pixel margin: each platform draws its own chrome — top bar, caption bar,
right-hand action rail — so every placement is authored for the surface it lands on, then verified.
The bands below are **not estimates**: they are the exact clear bands **hyperframes 0.10.4** checks
against (core `safeAreas.js`, `SOCIAL_SAFE_AREAS`), scaled onto the brand canvases, so a frame that
passes `npm run check` also clears the platform chrome. Copy-ready SVG plates for all four ratios
live in [`safe-zones.html`](./safe-zones.html).

Only `9:16` triggers the platform zones — `4:5`, `1:1` and `16:9` use the `10%` title-safe margin
alone.

| Zone | Vertical clear band (y) | Horizontal clear band (x) | Source canvas |
|---|---|---|---|
| TikTok | `240 – 1260` | `120 – 960` above y 840 · `120 – 780` below | `720 × 1280` |
| Instagram Reels | `269 – 1248` | `65 – 1015` | `100 × 100` |
| YouTube Shorts | `288 – 1248` | `48 – 888` | `1080 × 1920` |
| **All three** (author here) | **`288 – 1248`** | **`120 – 888`** above y 840 · **`120 – 780`** below | — |
| `10%` title-safe (any ratio) | `10% – 90%` | `10% – 90%` | — |

**The all-platform box is the authoring target.** For `9:16` keep the mark, wordmark and title inside
`y 288–1248` — `x 120–888` in the upper region and `x 120–780` below `y 840`; texture and decorated
edges are free to run to the frame. At the other three ratios the `10%` margin governs, with two
additions: a `4:5` post must also survive its centred `1080 × 1080` grid crop (which sits exactly on
the title-safe top and bottom), and `16:9` must keep essentials out of the bottom `≈ 12%` where the
player paints its progress bar and timecode.

**Per-platform sizes are re-crops of one master, never new art** (the §9 presets): author once,
export the ratio, place inside the box above, and re-check the placement on the real platform after
export — never trust a preview that hides the platform chrome.

---

## 13. Loading animation (`M8`)

The brand's waiting state is **one ring**, defined once. The canonical source is the CSS in
[`app/theme.css`](../../app/theme.css) (`.okkhor-buffer-ring` — the S1 buffering
state); the same ring ships as a portable SVG for video and marketing contexts.

| Property | Value |
|---|---|
| Diameter | `44 px` |
| Ring weight | `4 px` |
| Head | `270°` — a three-quarter ring |
| Colour | `--okkhor-primary` — `#adc6ff` on the dark player shell, `#1d4ed8` on paper |
| Spin | `900 ms`, linear, infinite |
| Ground | the player scrim `rgb(0 0 0 / 0.45)` |

**Files.** [`public/brand/okkhor-loader.svg`](../../public/brand/okkhor-loader.svg) (animated) and
[`okkhor-loader-static.svg`](../../public/brand/okkhor-loader-static.svg) (still). Both share the
ring's diameter, weight, sweep, colour and timing with the CSS; the CSS adds a conic fade at the
tail, the SVG draws the arc solid — same ring, one loading language, never two.

**No second loader.** No spinner, dot-run, or progress arc elsewhere may introduce a different
shape, colour or speed. The in-app buffering state stays the CSS ring (plan `F4`).

---

## 14. Player overlay kit (`M7`)

The five overlays that may burn into a player frame — the only burn-in besides the identity and the
transitions (§11). Each is a standalone, transparent composition built at both production ratios, so
the same family sits over a landscape episode or a vertical edit.

| Family | Job | Contract | Duration |
|---|---|---|---|
| Lower-third | speaker + research title | `C4` | 4.0 s |
| Citation | author + year + source | `C5` | 4.0 s |
| Title card | episode label + title | pairs `M5` | 4.0 s |
| Chapter divider | chapter label + title | — | 3.4 s |
| Diagram transition | word-free topic transition | — | 2.0 s |

**Two ratios, one family.** [`video/overlay-kit/`](../../video/overlay-kit/) (`1920 × 1080`) and
[`video/overlay-kit-vertical/`](../../video/overlay-kit-vertical/) (`1080 × 1920` — a re-layout, not a
crop); `index.html` in each mounts all five as a review reel.

**Alpha by construction.** Every family sets `html, body { background: transparent }` and carries its
own scrim, so it composites over footage as an alpha layer and reads on any ground. Export with
`hyperframes render -c compositions/<file>.html --format webm` (or `--format mov`; ProRes 4444 keeps
alpha). `--prores-profile 422` would drop it.

**Copy is data, not artwork.** Unlike the idents (§0), an overlay's text changes per episode, so the
files ship Manrope and inject `speaker`, `researchTitle`, `author`, `year`, `source`,
`episodeLabel`, `title`, `chapterLabel`, `chapterTitle` through `data-composition-variables` /
`getVariables()` — never outlined paths. Reading text holds the `28 px` floor.

**Anchored in the safe band, never on the canvas midpoint.** At `9:16` the plates run `x 120–780`
(the all-platform intersection of §12) with the bottom band at `y 1248`, and the title card centres
inside the band rather than on the frame; at `16:9` they sit on the `10%` margin with the bottom band
clear of the player progress bar.

**Reduced motion.** An overlay is not a film: with its entrance/exit tween skipped the plate still
states its fact, so the reduced-motion path is the static card. Nothing here carries audio — the
programme under it does.

**Exports.** `renders/okkhor-{lowerthird,citation,titlecard,chapterdivider,diagram}-{16x9,9x16}.webm`
(alpha) and the review reels `renders/okkhor-overlaykit-{16x9,9x16}.mp4`.

---

## 15. Content production contracts (`C4`–`C6`)

The overlay kit (§14) states *how* an overlay looks; these contracts fix *what data reaches it*. The
frozen field lists, the citation rule, and the end-card selection all live in one place — the
governing document is [`CONTENT_CONTRACTS.md`](./CONTENT_CONTRACTS.md) (companion to this guide,
[`EXPORT_PRESETS.md`](./EXPORT_PRESETS.md) and [`presets.json`](./presets.json)).

**One source — the episode and its paper.** No research text is typed into a video. An overlay
resolves its fields from the episode record (`episodes`) joined to the linked research item
(`content_items.paper_*`): `speaker` ← `paper_authors[0]`, `researchTitle` ← `episodes.title`,
`source` ← `paper_venue`, `publicationYear` ← `paper_year`. The read path is the episodes module
(`listPublishedEpisodes`, `getPublishedEpisodeById`).

| Contract | Rule | Templates |
|---|---|---|
| `C4` Lower-third | Fields frozen to `speaker` + `researchTitle` (required) and `source` + `publicationYear` (optional, paired — a lone `·` is never rendered). Both kits consume all four. | `video/overlay-kit/compositions/lower-third.html` · `video/overlay-kit-vertical/compositions/lower-third.html` |
| `C5` Citation | Every research claim shown on screen carries **author + year + source**. One citation per claim; an unsourced on-screen claim is a delivery defect. | `…/compositions/citation.html` (both ratios) |
| `C6` End-card | The outro recommends the next **published** episode (`publishedAt` desc, then `id` desc; same `discipline` preferred); with none eligible it drops the next card and falls back to the continue-learning column — deterministic via `--variables '{"nextMode":"fallback"}'`. | `video/outro/index.html` |

**Copy is data, not artwork** (§14): text arrives through `data-composition-variables` /
`getVariables()`, the defaults in the files are worked examples only, and reading text holds the
`28 px` floor at both ratios.

Verification commands are listed in [`CONTENT_CONTRACTS.md`](./CONTENT_CONTRACTS.md) §4.

---

## 16. Splash & onboarding (`F5`)

The first frame and the first lesson. Both are built from artwork that already exists — the master
lockup and the brand palette — so neither re-draws the identity. The plates live in
[`splash-and-onboarding.html`](./splash-and-onboarding.html).

**One splash, every viewport.** The splash is **one scale-free artwork**: the stacked master lockup
([`okkhor-lockup-stacked.svg`](../../public/brand/okkhor-lockup-stacked.svg)) centred on the brand
paper, drawn in each viewport's own coordinate space at ≈ **40 % of the short side**. It is never a
fixed-size bitmap stretched to fit, so the mark holds its proportions from a phone (`390 × 844`) to a
tablet (`834 × 1112`) to a desktop (`1440 × 900`) and nothing letterboxes. On the web app the frame
comes for free from the PWA manifest ([`app/manifest.ts`](../../app/manifest.ts) — paper
`background_color` + the maskable `512` icon), which the OS composes at the device's own dimensions.

**Onboarding illustrations use the brand palette only** — paper `#f4f6fb`, ink `#0f172a`, mark
`#1d4ed8`, warmth `#d97706`. Flat geometry, one accent per panel, the warm rule as the recurring
underline. They are artwork, not icons: **no text inside, and nothing depends on a typeface**, so
they scale with the layout like the masters do.

| Property | Value |
|---|---|
| Ground | paper `#f4f6fb` (light); the dark shell uses the dark surface token |
| Splash artwork | stacked master lockup — mark `#1d4ed8` + wordmark `#0f172a`, outlined paths |
| Sizing | lockup width ≈ `40 %` of the short side, centred; never rasterised |
| PWA frame | `app/manifest.ts`: paper `background_color` + maskable `512` icon |
| Illustration palette | paper `#f4f6fb` · panel `#eef1f8` · ink `#0f172a` · mark `#1d4ed8` · warmth `#d97706` |

**No stretched bitmap.** The only failure the contract names is a single fixed image forced onto
every ratio; the acceptance is that the layout holds at phone / tablet / desktop with the mark
uncropped and undistorted.

---

## 17. Campaign banners (`C1`, paid)

A campaign banner is the master identity applied to **one** marketing line — never a new design.
Every banner is the master lockup + **one campaign line** + the warm rule + the standalone tagline
***Learn Create Impact***, laid on the brand paper and re-cropped to a production ratio. The four
plates (`16:9 · 4:5 · 1:1 · 9:16`) live in [`campaign-banners.html`](./campaign-banners.html);
because the lockup is inlined from the outlined masters as `<symbol>` and placed by `<use>`, it
holds its aspect ratio and can never be stretched — the same rule as the splash (§16).

| Property | Value |
|---|---|
| Ground | paper `#f4f6fb` (panel `#eef1f8` for insets only) |
| Lockup | the master — stacked for portrait/square (`okkhor-lockup-stacked.svg`), horizontal for `16:9` (`okkhor-lockup-horizontal.svg`); outlined paths only |
| Campaign line | one slot, ink `#0f172a` in the headline face (Manrope 800) |
| Accent | the warm rule `#d97706` — one per banner, decorative, never carries text |
| Tagline | `Learn Create Impact`, ink-soft `#475569` — the standalone brand line |
| Canvases | `16:9 1920×1080` · `4:5 1080×1350` · `1:1 1080×1080` · `9:16 1080×1920` — the four presets ([EXPORT_PRESETS.md](./EXPORT_PRESETS.md)) |
| Safe zone | per §12 — `10%` title-safe, except `9:16` which uses the all-platform box |

**Three campaign types, one skeleton.** Episode-launch (`16:9`, `New episode`), research-quote
(`1:1`, the credit is a `<Author name>` slot filled from the episode record — never typed in, per
`C5`), and series/collection (`4:5`, `<Collection name>`). Only the campaign line and the ratio
change; the lockup, rule and tagline are constant. The banner kit is a `P4` marketing deliverable,
not a per-episode one, so it carries no caption or poster stream — and it never adds body copy,
buttons, platform chrome, a second accent, or a re-spaced wordmark.

---

## 18. Press & partnership kit

The single, correct place a journalist, partner, or collaborator looks for Okkhor facts and assets:
[`PRESS_KIT.md`](./PRESS_KIT.md). It leads with the approved **boilerplate** (a short paragraph and a
one-sentence version, both carrying the tagline `Learn Create Impact`), then a **fact sheet** (name /
`অক্ষর`, the outlined `অ` mark "Direction A", the three OFL 1.1 typefaces, the four palette hexes,
the synthesised sonic logo, the four ratios, pure-outline construction), the **asset pack** (the real
shipping files under `public/brand/` and `public/audio/`), the naming convention
(`<brand>-<asset>-<ratio|size>-<variant>.<ext>`), the short usage rules (clear space, minimum sizes,
approved variants, never rotate / gradient / stretch), and the IP note.

The **contact block is a deliberate placeholder** — `<press@…>` / `<partnerships@…>` — flagged
*"must be filled before publication"*: every other line in the kit is derived from this repository, so
only the real addresses are supplied at publication time.

---

## 19. Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-01 | First brand kit: outlined master mark + wordmark, four colour variants, four lockups, app-icon set (`.svg`/`.png`/`.ico`), `1200 × 630` OG card, PWA manifest, Next.js metadata. |
| 1.1 | 2026-12-01 | Added the sonic logo (`M4`): original additive synthesis, four durations (micro / logo / ident / trailer), silent + AAC exports, −1.0 dBTP master with documented loudness; §5 added and the guide renumbered. |
| 1.2 | 2026-12-01 | Both motion masters delivered and gate-green: landscape reveal (`M1`, `video/opening-sequence/`) and vertical reveal (`M2`, `video/opening-sequence-vertical/`), each ending on `rgb(0,0,0)` for the player handoff; §0 records the motion layouts. |
| 1.3 | 2026-12-01 | Added the thumbnail & poster set (`C2`, §10) and the caption & subtitle style (`C3`, §11): three catalogue canvases and the poster-is-first-frame rule; the native cue style implemented in `theme.css` and demonstrated by the reference VTTs. |
| 1.4 | 2026-12-01 | Added safe zones & sizes (`D7`, `C7`, §12): the platform clear bands hyperframes 0.10.4 checks, the all-platform authoring box, the `10%` title-safe margin for the non-`9:16` ratios, and the per-platform re-crop rule; companion plates in [`safe-zones.html`](./safe-zones.html). Version history moved to §13. |
| 1.5 | 2026-12-01 | Added the brand loader (`M8`, §13) — animated + static SVG matching the S1 CSS ring — and the content export presets (`C1`): [`EXPORT_PRESETS.md`](./EXPORT_PRESETS.md) + [`presets.json`](./presets.json) package the four ratios with recipes, verification and the delivery contract; the motion delivery matrix (`M9`) lands in [`video/motion/README.md`](../../video/motion/README.md). Version history moved to §14. |
| 1.6 | 2026-12-01 | Added the streaming templates — episode intro (`M5`, `video/episode-intro/`, `≤ 5 s`) and outro / end-screen (`M6`, `video/outro/`, `7 s`). Both are data-driven (`#episode-data` JSON), check-clean, and rendered; the outro is composed at frame 0 so it doubles as the social thumbnail. Motion delivery matrix rows updated. |
| 1.7 | 2026-12-01 | **Hierarchy refinement on the streaming templates.** The series line (`The Illuminated Archive`) is removed from the episode title card (`M5`) and the end-screen (`M6`) — on an episode surface it reads as episode content, so it was competing with the episode's own identity. The title card now carries only the `অ` mark, the episode label and the title; the brand line lives **once**, on the ident card. Both compositions re-checked (0 errors) and re-rendered; `M5`/`M6` matrix rows and both `DESIGN.md` files updated, and the two `{ episodeLabel, title }` / next-slot data contracts narrowed accordingly. |
| 1.8 | 2026-12-01 | **Tagline changed to *Learn Create Impact*.** It replaces the former series line *The Illuminated Archive* on every surface the brand speaks: the ident/reveal subline (`M1`/`M2`), app metadata (`app/layout.tsx`, `app/manifest.ts`), the en + bn footer copyrights, and the marketing / community / identity copy (in-app and in the design mockups). Standalone tagline slots carry *Learn Create Impact*; noun-phrase references to the platform read *Okkhor* (`অক্ষর` in Bengali) so the copy stays grammatical. Both reveals re-checked (0 errors) and re-rendered; `M1`/`M2` matrix rows updated. |
| 1.9 | 2026-12-01 | Added the micro-sting (`M3`, `0.5–1 s`, both ratios) — `video/micro-sting/` (`1920 × 1080`) and `video/micro-sting-vertical/` (`1080 × 1920`, a re-layout), the two reveals compressed into one second and pinned to the short-form sonic logo (`M4`). Both carry the mark, the warm rule and the wordmark **as the outlined masters only** — no webfont, no live type — so the ident ships no typeface dependency and clears the craft floor that a one-second film can't hold live text to. Both check clean (0 errors, 0 warnings) and render a `rgb(0,0,0)` handoff frame; the `M3` matrix row is filled. |
| 1.10 | 2026-12-01 | Added the player overlay kit (`M7`, §14) — five burn-in families (lower-third, citation, title card, chapter divider, diagram transition) at both ratios, `video/overlay-kit/` + `video/overlay-kit-vertical/`, each a transparent standalone file with an alpha WebM export. Copy is injected from `data-composition-variables` (contracts `C4`/`C5`), read text holds the `28 px` floor, and the `9:16` plates are anchored inside the all-platform band `x 120–780` (§12). Both kits check clean and render review reels; §14 added and version history moved to §15. |
| 1.11 | 2026-12-01 | Added the content production contracts (`C4`–`C6`, §15) — the overlay data model in [`CONTENT_CONTRACTS.md`](./CONTENT_CONTRACTS.md): the `C4` lower-third field list, the `C5` "no claim ships without a source" rule, and the `C6` end-card next-episode selection with its tested fallback. Both lower-thirds (`16:9` + `9:16`) extended to consume all four `C4` fields (`source · year` attribution line; Contrast now `11/11`) and re-rendered; the outro gained a deterministic `nextMode:"fallback"` branch, re-checked clean and rendered; version history moved to §16. |
| 1.12 | 2026-12-01 | Added splash & onboarding (`F5`, §16) — the scale-free splash (the stacked master lockup, centred on the brand paper and sized to ≈ 40 % of the short side, never a stretched bitmap) shown at phone / tablet / desktop, plus the onboarding illustration set in the brand palette only. New plates in [`splash-and-onboarding.html`](./splash-and-onboarding.html); `F2` (asset & metadata contract) and `F4` (loader parity) recorded as satisfied; version history moved to §17. |
| 1.13 | 2026-12-01 | Added the marketing expansion (`P4`): the **launch trailer** — `video/trailer/` (`1920 × 1080`) and `video/trailer-vertical/` (`1080 × 1920`, a re-layout), a three-move bloom → settle → handoff cut to the trailer sonic master (`…-trailer.wav`) and ending on the black terminal, both check-clean and rendered; the **campaign banner kit** (`C1`, paid, §17) — [`campaign-banners.html`](./campaign-banners.html), four crops / three campaign types / one skeleton; and the **press & partnership kit** (§18) — [`PRESS_KIT.md`](./PRESS_KIT.md), boilerplate + fact sheet + asset pack + usage rules, with the contact block a deliberate pre-publication placeholder. Version history moved to §19. |

<!-- END OF DOCUMENT -->
