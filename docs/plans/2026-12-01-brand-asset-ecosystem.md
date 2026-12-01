# Okkhor — Brand & Asset Ecosystem: Implementation Requirements

**Status:** `P0`–`P4` delivered
**Date:** 2026-12-01
**Audience:** Design team · Motion designer · Frontend developers · Content production team
**Input:** the asset-ecosystem blueprint (master brand → logo system → motion identity → streaming →
social → app/web → marketing), normalised here into four independent team workstreams.

**Companion artifacts**

| Artifact | Purpose |
|---|---|
| [2026-12-02-video-experience-improvements.md](./2026-12-02-video-experience-improvements.md) | The video-experience gap analysis. Its §S2 ident used a **placeholder** mark; the approved `D1` master has since replaced it in both reveals. |
| [../art/stroke-emergence.md](../art/stroke-emergence.md) · [.html](../art/stroke-emergence.html) | The algorithmic philosophy behind the loading signal. |
| [../brand/drafts/index.html](../brand/drafts/index.html) | Mark drafts A–C (archived). Direction A — the outlined Bengali `অ` — was chosen and is the master. |

> **IP note.** Netflix-inspired *structure* is adopted — a buffering state, a brand ident with an
> audio sting, chapter transitions, an end-screen — but no Netflix mark, animation treatment, or
> sonic signature is reproduced. Okkhor's identity must come from its own Bengali letterform, its
> own motion grammar, and its own recorded sound.

---

## 0. How to read this document

The blueprint defines three layers. Every requirement below belongs to exactly one layer, and no
requirement is allowed to skip a layer:

```
  MASTER IDENTITY          RESPONSIVE VARIANTS              PLATFORM EXPORTS
  one vector source   →    derived per ratio/surface   →    platform-sliced deliverables
  (§1, D1–D2)              (§4, D3–D4)                      (§6, C1/C7/F2)
```

**Governing principles (non-negotiable).**

1. **No per-platform logo design.** There is exactly **one** master vector mark and **one**
   master wordmark. Every platform asset is a *variant* or an *export* of those two files.
2. **Four ratios, everything reused.** `9:16`, `4:5`, `1:1`, `16:9` are the only production
   canvases. Every video, template, thumbnail, caption set, and citation overlay is authored on
   one of them and reused (§4).
3. **Two motion layouts, not eight.** One vertical master (`9:16`) and one landscape master
   (`16:9`). Portrait/square social output is a crop of the vertical master.
4. **Interface is native, identity is cinematic.** Player controls, captions, seek, volume,
   save/share are **native UI components**. Brand opening, title cards, transitions, end-screen,
   chapter dividers, loading animation are **video/motion assets**. Never burn a button into
   video (§5).
5. **Source and export stay separate scores.** Editable sources (Figma/SVG/type, motion project,
   WAV master) are versioned apart from delivery files (PNG/MP4/WebM/AAC) (§10, D9).

**Requirement IDs** are stable and greppable: `D*` design, `M*` motion, `F*` frontend, `C*`
content. Priorities use the blueprint's `P0`–`P4`.

---

## 1. The master identity — single source of truth

### 1.1 What "the master" is

| Master | Form | Owns |
|---|---|---|
| **The mark** | `okkhor-mark.svg` — the বাংলা `অ` symbol, fully outlined | App icon, favicon, watermark, avatar, loader |
| **The wordmark** | `okkhor-wordmark.svg` — `Okkhor` + `অক্ষর` lockup, outlined | Website header, store listings, video title cards |
| **The sonic logo** | `okkhor-sonic-logo.wav` (44.1 kHz master) | Ident, outro, app sound |
| **The motion layout** | hyperframes project ×2 (vertical, landscape) | Reveal, micro-sting, intro, outro, transitions |

Everything else in the blueprint is derived. If a deliverable cannot be traced back to one of these
four, it is out of scope.

### 1.2 The foundation the identity must already agree with

These values already exist in the codebase and are **not** re-authored by this document — brand
assets conform to them. This is what makes exports cheap.

**Colour** — [`app/(okhor)/theme.css`](../../app/(okhor)/theme.css), the `--okkhor-*` Material set:

| Brand role | Token | Light | Dark | Use in identity |
|---|---|---|---|---|
| Mark (primary) | `--okkhor-primary` | `#1d4ed8` | `#adc6ff` | The `অ` stroke; rules; ambient glow |
| Warmth (tertiary) | `--okkhor-tertiary-container` | `#d97706` | `#df7412` | The one warm accent; the "illuminated" note |
| Ink | `--okkhor-on-surface` | `#0f172a` | `#dfe2eb` | Wordmark on light / dark |
| Ink soft | `--okkhor-on-surface-variant` | `#475569` | `#c2c6d6` | Tagline, apparatus text |
| Paper | `--okkhor-surface` | `#f4f6fb` | `#10141a` | Light canvas |
| Terminal | `--okkhor-surface-lowest` (dark·HC) | — | `#000000` | Player background, ident handoff |

**Typography** — [`app/layout.tsx`](../../app/layout.tsx), loaded via `next/font/google`:

| Face | Variable | Role |
|---|---|---|
| Manrope | `--font-manrope` | Wordmark, display, numerals |
| Inter | `--font-inter` | UI/body (not used inside marks) |
| Hind Siliguri | `--font-bangla-family` | বাংলা letterforms, bilingual lockup |

**Product metadata** — `title: "Okkhor | Learn Create Impact"`. The tagline *Learn Create Impact*
defines what the mark stands for.

### 1.3 Gaps in the repository today

| Gap | Evidence | Requirement |
|---|---|---|
| No brand asset directory | `public/` holds only 6 `.webp` covers, captions, one `.mp4` | `F2` |
| Only a bare favicon | `app/icon.png` exists; **no** `apple-icon`, `manifest`, `favicon.ico`, OG image | `F2` |
| No brand guide | no `docs/brand/` | `D8` |
| ~~Ident uses a placeholder mark~~ | **Closed.** Both reveals inline the approved master `public/brand/okkhor-mark.svg` | `M1`,`M2` |
| ~~Sting is synthesised placeholder~~ | **Closed.** `M4` shipped as original additive synthesis (`public/audio/okkhor-sonic-logo.wav`) | `M4` |

---

## 2. Requirements by team

### 2.1 Design team — `D`

| ID | Requirement | Deliverable | Acceptance | Priority |
|---|---|---|---|---|
| `D1` | **Master mark.** The বাংলা `অ` as a fully outlined vector. Logical shapes only: no live text, no raster, no effects. Must read at 16 px and at 1024 px from the same file. | `okkhor-mark.svg` | Renders correctly at 16/32/64/512/1024 px; zero `<text>` nodes; single `viewBox`; ≤ 4 KB | **P0** |
| `D2` | **Wordmark + lockups.** Master wordmark, horizontal lockup (mark + wordmark), stacked lockup, and mark-only compact. Bilingual `অক্ষর` variant included. | 4 SVG masters | Each lockup has a defined clear-space ratio and a documented minimum width | **P0** |
| `D3` | **Clear space & minimum size.** One rule for every variant: clear space = `x` (define `x` from the mark's stem width); minimum sizes per surface documented. | Spec section in `BRAND_GUIDE.md` | Every exported asset respects it; a rule-violation sheet exists | **P0** |
| `D4` | **Responsive variant map.** A table assigning exactly one file to each surface, so no one improvises a logo. | Table in `BRAND_GUIDE.md` | 100% of surfaces in §6 have a named file | **P0** |
| `D5` | **Colour variants.** Full-colour, mono-ink, mono-paper (white), and one single-colour mark for watermark/tint. Values from §1.2 tokens — not hand-picked hexes. | 4 SVGs per mark | Contrast ≥ 4.5:1 on both light and dark ground; matches `theme.css` | **P0** |
| `D6` | **Bengali typography rule.** The `অ` must be drawn, not typed, in the final master — but the source may start as a Hind Siliguri glyph and be outlined. Record the fallback stack. | Rule + fonts licence note | No font file shipped inside an SVG; licence recorded | **P0** |
| `D7` | **Safe zones & do/don't.** Per-ratio safe margin (social UI overlaps edges), plus a do/don't plate (no gradient text, no rotation, no outline, no drop shadow, no re-spacing of the wordmark). | Safe-zone plate per ratio | Exported `9:16`/`4:5`/`1:1`/`16:9` guides exist | **P1** |
| `D8` | **Brand guide.** One document: mark usage, colour, type, motion references, export presets, naming, version history. | `docs/brand/BRAND_GUIDE.md` | A new contributor can export a correct asset from it alone | **P1** |
| `D9` | **Source-file policy.** Editable sources (Figma / SVG / type) versioned separately from exports; every export carries a source pointer and version. | Repository layout (§10) | No export exists without a source | **P0** |

### 2.2 Motion designer — `M`

Reuse [video/opening-sequence](../../video/opening-sequence/) as the reference implementation: it
already proves the toolchain (hyperframes `0.10.4`, deterministic render, Google-Fonts localisation,
lint/check gates). Every new motion asset is a new composition in the same shape.

| ID | Requirement | Deliverable | Acceptance | Priority |
|---|---|---|---|---|
| `M1` | **Logo reveal — landscape.** `1920×1080`, brand ritual from paper → terminal, ends on pure black to hand off to the player. 3–5 s. | composition + MP4/WebM | Identical bytes on repeat render; gate `npm run check` passes; final frame `rgb(0,0,0)` | **P0** |
| `M2` | **Logo reveal — vertical.** `1080×1920`, the same narrative re-laid for phone. *Not* a crop of `M1`. | composition + MP4 | Same acceptance as `M1` at 9:16 | **P0** |
| `M3` | **Micro-sting.** `0.5–1 s`, both ratios. For short-form. Must not delay content. | 2 compositions | Duration ≤ 1.0 s; loops cleanly into frame 1 | **P1** |
| `M4` | **Sonic logo.** Unique, ownable, recorded — **not** a synthesis of a reference. WAV master + AAC delivery. Required variants: **silent export**, **muted-playback** (visual only), **reduced-motion**. | WAV + AAC + variant set | WAV master 44.1 kHz; loudness documented; licence recorded for any sampled element | **P0** |
| `M5` | **Episode intro ≤ 5 s.** Composes mark → episode title card → series/title, then hands off. Must be a **separate clip** from the episode file, with a skip control contract from 1.2 s. | composition + MP4 | Skip works; intro never baked into episode; worst case ≤ 5 s (currently 6 s in the S2 spec → tighten) | **P1** |
| `M6` | **Outro / end-screen, 5–8 s.** Owns the "next episode" slot, replay, and continue-learning. Slot is data-driven (title + poster injected), not hard-coded. | composition + MP4 template | Re-renders from changed episode data without editing composition code | **P1** |
| `M7` | **Player overlay kit** (burn-in allowed here only): lower-third speaker/research title, source-citation overlay, episode title card, chapter divider, animated diagram transition. Responsive `16:9` + `9:16`. | 5 asset families | Each has both ratios; each is legible at phone scale | **P2** |
| `M8` | **Loading animation.** Lottie/Rive or SVG, and it must be **visually identical to the shipped CSS spinner** in [S1](../2026-12-02-video-experience-improvements.md#s1--buffering--loading-state-specification) — one loading language, not two. | animated source + export | Frame-compared against the CSS spinner; same stroke, speed, colour | **P1** |
| `M9` | **Delivery matrix.** Every motion asset declares: editable project, alpha export where needed, MP4/WebM delivery, reduced-motion variant. | `video/motion/README.md` | Matrix complete; no asset missing a reduced-motion path | **P1** |

### 2.3 Frontend developers — `F`

| ID | Requirement | Deliverable | Acceptance | Priority |
|---|---|---|---|---|
| `F1` | **Consume tokens, never hard-code.** All brand UI reads `--okkhor-*` / `--font-*`. No new hex literals in components. | code | `grep` for hex in brand surfaces returns nothing new | **P0** |
| `F2` | **Asset & metadata contract.** Brand files served from `public/brand/`; Next.js metadata files added: `app/apple-icon.png`, `app/favicon.ico`, a manifest, and one Open Graph image (`1200×630`). All resolve `200`. | files + config | `apple-icon`, `manifest.webmanifest`, OG all `200`; app icon `512×512` ≤ 30 KB | **P1** |
| `F3` | **Overlay split.** Native UI for controls/captions/seek/volume/fullscreen/save/share/notes. Burn-in only for identity + transitions. Source data comes from the **episodes** module, not hard-coded strings. | component contracts | §5 split honoured; citation/lower-third text driven by data | **P2** |
| `F4` | **Loader parity.** The player buffering state (`S1`) and `M8` are the same visual language; the CSS spinner remains the production path. | code + test | Existing buffering tests still pass | **P1** |
| `F5` | **Splash & onboarding.** Native splash adapts to device dimensions (never a stretched fixed image); onboarding illustrations use the brand palette. | screens | No stretched bitmap; layout holds on phone/tablet/desktop | **P3** |
| `F6` | **Accessibility.** `prefers-reduced-motion` honoured for every motion asset (visual + audio); captions toggle; WCAG AA contrast on all brand surfaces; muted playback is a first-class path. | code | Reduced-motion variant exercised; contrast AA verified | **P0** |
| `F7` | **Performance budget.** Marks ≤ 4 KB SVG, icons lazy, no brand font loaded twice, OG image ≤ 200 KB. | budget doc + check | No brand asset regresses LCP/CLS | **P1** |
| `F8` | **Gates.** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all green; motion gates `npx hyperframes check` per composition. | CI | All green at merge | **P0** |

### 2.4 Content production team — `C`

| ID | Requirement | Deliverable | Acceptance | Priority |
|---|---|---|---|---|
| `C1` | **Four export presets.** `9:16`, `4:5`, `1:1`, `16:9` built once, reused for every episode. Presets package safe zones + caption style + lower-third slot. | 4 preset files | A new episode exports all four without redesign | **P1** |
| `C2` | **Thumbnail & poster set.** Episode thumbnail `1920×1080`; portrait poster `1080×1350`; fullscreen cover `1080×1920`. Poster must be the video's own first meaningful frame so poster → play is continuous. | 3 assets per episode | Poster/first-frame visually continuous; ≤ 60–120 KB after pipeline | **P1** |
| `C3` | **Caption & subtitle style guide.** One style across tracks (Bengali + English). Captions ship as `.vtt`/`.SRT`; the existing `public/captions/first-episode.{bn,en}.vtt` are the reference. Never burned in. | Style guide + templates | Rendering matches the guide in-app; no burn-in | **P1** |
| `C4` | **Lower-third data contract.** Fields: speaker, research title, source, publication year. Populated from the episodes module, not retyped per video. | schema + template | Field list frozen; template consumes it | **P2** |
| `C5` | **Citation overlay rules.** Every research claim shown on screen carries author + year + source. Layout is responsive per ratio. | Rules + templates | No claim ships without a source overlay | **P2** |
| `C6` | **End-card / next-episode selection.** Outro recommends the next episode from catalogue data; falls back gracefully to "continue learning". | template + fallback | Fallback path exists and is tested | **P2** |
| `C7` | **Social safe zones & sizes.** Export the same master art into per-platform sizes, keeping the mark/title inside the safe zone — captions and platform buttons overlay the edges. Never rely on one universal pixel-based safe zone; test each placement. | Safe-zone sheet + presets | Each platform's caption/UI area avoided; verified per placement | **P1** |
| `C8` | **Naming, versioning, QC.** Naming convention, version history, and a QC checklist (≤ 40 px legibility, contrast, safe zone, no stretched art, correct ratio, source link). | Guide section + checklist | A second person can QC from the checklist alone | **P1** |

---

## 3. Master inventory

Production targets — not mandatory specs for every platform.

| Asset | Use | Target size / ratio | Owner | Priority |
|---|---|---|---|---|
| Primary wordmark | Website, app, video | SVG master | D | P0 |
| বাংলা `অ` symbol | App icon, favicon, watermark | SVG master | D | P0 |
| Logo reveal | Episode intro | 1920×1080 · 16:9 | M | P0 |
| Vertical logo reveal | Reels, Shorts, mobile feed | 1080×1920 · 9:16 | M | P0 |
| Sonic logo | Intro, outro, app sound | WAV master | M | P0 |
| Episode intro | Long-form video | 16:9 · 3–5 s | M | P1 |
| Episode outro | End card | 16:9 · 5–8 s | M | P1 |
| Micro intro | Short-form video | 9:16 · 0.5–1 s | M | P1 |
| Micro outro | Reels/Shorts | 9:16 · 1–2 s | M | P1 |
| Episode thumbnail | Streaming catalogue | 1920×1080 | C | P1 |
| Portrait poster | Mobile catalogue | 1080×1350 | C | P1 |
| Fullscreen cover | Mobile learning feed | 1080×1920 | C | P1 |
| Episode watermark | Player overlay | Transparent SVG/PNG | D | P2 |
| Lower-third | Speaker, research title | 16:9 + 9:16 | M | P2 |
| Source citation overlay | Research reference | Responsive overlay | M | P2 |
| End-screen recommendation | Next episode | 16:9 + 9:16 | M | P2 |
| Loading animation | Player buffering | Lottie/Rive/SVG | M | P1 |
| App icon | Android/iOS | Platform-specific | D → F | P3 |
| Splash screen | App startup | Responsive native layout | F | P3 |
| Social avatar | Facebook, Instagram, LinkedIn | 1024×1024 master | D | P3 |
| Campaign banner | Web, ads, social | 16:9 · 4:5 · 1:1 · 9:16 | C | P4 |

---

## 4. The four aspect ratios and the four export presets

| Ratio | Canvas | Primary use |
|---|---|---|
| `9:16` | 1080 × 1920 | Facebook/Instagram Reels, Stories, YouTube Shorts, mobile learning feed |
| `4:5` | 1080 × 1350 | Instagram feed, Facebook feed, LinkedIn portrait creative |
| `1:1` | 1080 × 1080 | Social graphics, research quote cards, profile campaigns, cross-platform posts |
| `16:9` | 1920 × 1080 | YouTube long-form, website trailers, streaming episodes, presentations, LinkedIn landscape |

LinkedIn's video-ad spec supports `16:9`, `1:1`, `4:5`, `9:16`; YouTube publishes separate `16:9`
video and `9:16` Shorts/thumbnail guidance. Both are satisfied by authoring **one** `9:16` master and
**one** `16:9` master, then cropping — never by designing four lockups.

---

## 5. Player asset checklist → owner and burn-in decision

| # | Checklist item | Owner | Burn-in? | Requirement |
|---|---|---|---|---|
| 1 | Brand opening — logo sting, sonic identity, skip-intro control | M / F | Mixed (sting yes, skip control native) | `M1`,`M5`,`F3` |
| 2 | Episode identity — title card, series title, episode number | M | Yes | `M5`,`M7` |
| 3 | Learning overlays — citation, author, publication year, key takeaway | M / C | Yes | `M7`,`C5` |
| 4 | Playback interface — play/pause, progress, seek, volume, fullscreen | F | **No — native** | `F3` |
| 5 | Accessibility — Bangla/English captions, subtitle styles, audio language | F / C | **No — native** | `C3`,`F6` |
| 6 | Learning actions — save, share, source paper, notes, continue learning | F | **No — native** | `F3` |
| 7 | Transitions — chapter divider, topic transition, animated diagrams | M | Yes | `M7` |
| 8 | End experience — outro, next episode, replay, continue learning | M / C | Yes | `M6`,`C6` |
| 9 | Fallback states — buffering, error, offline, no thumbnail | F / M | **No — native** | `F4`,`M8` |
| 10 | Promotional overlays — new episode, featured research, series collection | F / C | **No — native** | `F3` |

---

## 6. Platform branding placement

| Placement | Required asset | Owner | Requirement |
|---|---|---|---|
| iOS home screen | App icon, `1024×1024` source | D → F | `D1`,`F2` |
| Android / Google Play | `512×512` store icon; adaptive icon layers | D → F | `D1`,`F2` |
| Browser | Favicon 16/32 px + SVG | D → F | `F2` |
| Web app | PWA icons `192×192`, `512×512` | F | `F2` |
| App startup | Native splash-screen logo, dimension-adaptive | F | `F5` |
| Login / onboarding | Logo, illustrations, motion | D / M | `D2`,`F5` |
| Website header | Horizontal wordmark | D | `D2`,`D4` |
| Mobile navigation | Compact `অ` symbol | D | `D4` |
| Social link preview | Open Graph image `1200×630` | D → F | `F2` |
| Email / newsletter | Email-safe logo and banner | C | `C1` |
| Push notifications | Small notification icon | D → F | `F2` |
| App-store listing | Screenshots, promotional artwork | C | `C1`,`C7` |

---

## 7. Motion & sound guidelines

**Three durations.** `0.5–1 s` micro-sting (short video) · `3–5 s` streaming ident (episode) ·
`10–15 s` brand trailer opening (launch only). The longer brand introduction must **not** interrupt
every short lesson — it is reserved for the trailer.

**Sound.** The sonic logo must have a unique sound, a **WAV master**, and a **silent export**.
Deliver a **reduced-motion** variant and a **muted-playback** variant. Audio is never load-bearing:
playback must not depend on it.

**Opening concept (from the blueprint storyboard).** `অ` symbol → wordmark → tagline. The storyboard
was concept only; the delivered films use the tagline *"Research, in motion."* and exist as two motion
masters — landscape (`M1`, `video/opening-sequence/`) and vertical (`M2`,
`video/opening-sequence-vertical/`) — scored by the sonic logo (`M4`).

---

## 8. Safe zones, source files & quality control

Social platform buttons, captions, and profile elements overlap creative content. Keep essential
logos and titles away from the edges and **test each placement before publishing**; do not rely on a
single universal pixel-based safe zone.

| Layer | Editable source | Delivery | Owner |
|---|---|---|---|
| Design | Figma, SVG, editable typography, vector artwork | PNG/SVG exports | D |
| Motion | animation project, transparent alpha where needed | MP4/WebM | M |
| Audio | WAV master | AAC, licensed-sound documentation | M |
| Video | 1080p masters, subtitles as SRT/VTT | H.264 MP4 | C |
| Documentation | brand rules, naming, version history, examples, export presets | `BRAND_GUIDE.md` | D |

---

## 9. Roadmap

**Delivery order** (product owner's stated priority first):

1. **Master logo + sonic logo** — `D1`,`D2`,`D5`,`M4` — ✅ delivered
2. **Two motion masters** (vertical `M2` + landscape `M1`) — ✅ delivered, gate-green, `rgb(0,0,0)` handoff
3. **Thumbnail + caption style guide** — `C2`,`C3` — ✅ style guide delivered
   ([BRAND_GUIDE §10–§11](../brand/BRAND_GUIDE.md); native cue style in `app/(okhor)/theme.css`).
   Per-episode thumbnail assets remain `P1` production work; the reference `.srt` handoff now ships
   beside the VTTs.
4. **Safe zones & per-platform sizes** — `D7`,`C7` — ✅ sheet delivered
   ([BRAND_GUIDE §12](../brand/BRAND_GUIDE.md); copy-ready plates in
   [../brand/safe-zones.html](../brand/safe-zones.html)).
   Packaged preset files per platform remain `P1` production work.
5. **Content production kit** — `C1`,`M9`,`M8` — ✅ presets + delivery matrix + brand loader delivered
   ([EXPORT_PRESETS.md](../brand/EXPORT_PRESETS.md), [presets.json](../brand/presets.json),
   [video/motion/README.md](../../video/motion/README.md), [BRAND_GUIDE §13](../brand/BRAND_GUIDE.md)).
6. **Streaming templates & short-form** — `M5`,`M6`,`M3` — ✅ episode intro + outro delivered, check-clean, rendered
   (`video/episode-intro/`, `video/outro/`; both data-driven), and the micro-sting delivered in both
   ratios (`video/micro-sting/`, `video/micro-sting-vertical/`) — index in
   [video/motion/README.md](../../video/motion/README.md).
   The player overlay kit (`M7`) is now delivered too — five burn-in families
   (lower-third, citation, title card, chapter divider, diagram transition) at both ratios
   (`video/overlay-kit/`, `video/overlay-kit-vertical/`), check-clean, with alpha WebM exports
   (`renders/okkhor-*-16x9.webm` · `…-9x16.webm`) and two review reels.
   The content contracts (`C4`–`C6`) are frozen alongside it — the overlay data model in
   [CONTENT_CONTRACTS.md](../brand/CONTENT_CONTRACTS.md): the lower-third field list (`C4`), the
   citation-overlay rules (`C5`), and the end-card next-episode selection with its tested fallback
   (`C6`). Both lower-thirds now consume all four `C4` fields; the outro carries a deterministic
   `nextMode:"fallback"` branch.
7. **App & web** — `F2`,`F4`,`F5` — ✅ metadata contract + loader parity satisfied, splash & onboarding delivered
   - `F2` — brand files served from `public/brand/`, and the Next.js metadata files
     (`app/icon.svg`, `app/icon.png`, `app/apple-icon.png`, `app/favicon.ico`, `app/manifest.ts`,
     the `1200 × 630` OG card declared in `app/layout.tsx`) all exist; the `512 × 512` app icon is
     `6 KB` and the OG image `10.9 KB`, inside the `30 KB` / `200 KB` budgets.
   - `F4` — the player buffering state (`S1`, `.okkhor-buffer-ring` in `app/(okhor)/theme.css` +
     `watch-player.tsx`) and `M8` share the one ring language; the CSS ring stays the production
     path and the buffering tests cover it.
   - `F5` — the scale-free splash + onboarding illustration set in
     [`../brand/splash-and-onboarding.html`](../brand/splash-and-onboarding.html)
     ([BRAND_GUIDE §16](../brand/BRAND_GUIDE.md)); the splash is the stacked master lockup centred
     on the paper at ≈ 40 % of the short side (never a stretched bitmap), shown at phone / tablet /
     desktop.
8. **Marketing expansion** — `P4` — ✅ launch trailer + campaign banner kit + press & partnership kit delivered
   - **Launch trailer** (`10–15 s`, §7, §12; `M10`) — `video/trailer/` (`1920 × 1080`) and
     `video/trailer-vertical/` (`1080 × 1920`, a re-layout, *not* a crop), a three-move
     bloom → settle → handoff cut to the trailer sonic master (`…-trailer.wav`) and ending on the
     black terminal (the same closing frame `M1` ends on); both check-clean and rendered.
   - **Campaign banner kit** (`C1`, paid, §3) —
     [`../brand/campaign-banners.html`](../brand/campaign-banners.html): four crops
     (`16:9 · 4:5 · 1:1 · 9:16`), three campaign types (episode-launch / research-quote /
     series), one skeleton; spec in [BRAND_GUIDE §17](../brand/BRAND_GUIDE.md).
   - **Press & partnership kit** — [`../brand/PRESS_KIT.md`](../brand/PRESS_KIT.md): boilerplate,
     fact sheet, asset pack, naming convention, usage rules, IP note; the contact block is a
     deliberate pre-publication placeholder. Spec in [BRAND_GUIDE §18](../brand/BRAND_GUIDE.md).

**Final production recommendation:** build **one master identity**, **two master motion layouts**
(vertical + landscape), and **four content export presets**. Then every new episode reuses branding
instead of re-creating it.

| Phase | Contents | Requirements |
|---|---|---|
| **P0** | Core brand identity — mark, `অ` symbol, wordmark, type, colour, clear space, mono versions, brand guide, sonic logo | `D1`–`D6`, `D9`, `M1`,`M2`,`M4`,`F1`,`F6`,`F8` |
| **P1** | Motion identity — 16:9 + 9:16 reveal, micro-sting, streaming intro/outro, loading animation | `M3`,`M5`,`M6`,`M8`,`M9`, `D7`,`D8`, `F2`,`F4`,`F7`, `C1`,`C2`,`C3`,`C7`,`C8` |
| **P2** | Content production kit — thumbnails, short-form templates, lower-thirds, captions, citation overlays, end cards | `M7`, `F3`,`F5`*(partial)*, `C4`,`C5`,`C6` |
| **P3** | Platform launch kit — app icons, splash, website assets, social profiles, banners, store listings | `F2`*(store)*, `F5` |
| **P4** | Marketing expansion — paid templates, seasonal campaigns, press kit, partnership assets, launch trailer | `C1`*(paid)*, trailer (`M`, 10–15 s) |

---

## 10. Repository layout (proposed)

```
public/brand/               # shipped brand exports (SVG first)
  okkhor-mark.svg
  okkhor-mark-mono.svg
  okkhor-wordmark.svg
  okkhor-lockup-horizontal.svg
  okkhor-lockup-stacked.svg
  app-icon-512.png
  apple-icon-180.png
  og-default.png            # 1200x630
public/audio/               # sonic logo master + delivery
app/                        # metadata files: icon.png (exists), apple-icon.png, favicon.ico,
                            #   manifest.ts, opengraph-image
docs/brand/                 # BRAND_GUIDE.md, safe-zone plates, source links
docs/brand/drafts/          # mark drafts pending review (A–C)
video/motion/               # hyperframes projects: reveal-16x9, reveal-9x16, micro-sting, outro
video/opening-sequence/     # existing reference implementation (S2)
docs/plans/2026-12-01-brand-asset-ecosystem.md   # this document
```

**Naming:** `<brand>-<asset>-<ratio|size>-<variant>.<ext>` — e.g.
`okkhor-reveal-9x16-master.mp4`, `okkhor-mark-tile-512.png`.

---

## 11. Open questions

1. ~~**Which mark direction is chosen?**~~ **Resolved — Direction A.** The outlined বাংলা `অ` is the
   master, shipped at [`public/brand/okkhor-mark.svg`](../../public/brand/okkhor-mark.svg) and inlined
   in both reveals. Drafts A–C are archived in [../brand/drafts/](../brand/drafts/) for provenance.
2. **Is `okkhor` the Latin transliteration to lock, or is the Latin wordmark optional?**
   Affects `D2` lockup count.
3. ~~**Is there budget for an original sonic logo, or is `M4` reduced to UI cues?**~~ **Resolved —
   original.** `M4` shipped as original additive synthesis
   ([`public/audio/okkhor-sonic-logo.wav`](../../public/audio/okkhor-sonic-logo.wav)), not a placeholder.
4. **Do the covers carry scholarly meaning?** If yes, `C2` poster frames must not contradict them.
5. **Does the intro play every episode, or once per session?** Current assumption: once per session
   plus a per-session "always" preference.

---

## 12. Traceability & IP note

| Blueprint section | Requirements |
|---|---|
| Master Brand Identity / Logo System | `D1`–`D6` |
| Motion Identity | `M1`–`M5`,`M9`,`M10` |
| Streaming Assets | `M5`–`M8`,`F3`,`F4`,`C4`–`C6` |
| Social Media | `C1`,`C7` |
| App & Web | `F2`,`F5`,`D4` |
| Marketing | `C1`(paid),`C7`, `M10` trailer, campaign banners (§17), press kit (§18) |
| Production Priority P0–P4 | §9 |
| Safe zones / source files / QC | `D7`,`D9`, `C8`, §8 |

Netflix-inspired *presentation structure* is adopted; Netflix's own animation, logo treatment, and
sonic signature are **not** copied. Okkhor's long-term value comes from a distinct identity derived
from its own `অ`.

<!-- END OF DOCUMENT -->
