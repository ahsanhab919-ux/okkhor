# Okkhor — motion delivery matrix (`M9`)

Every motion asset declares **four things**: an editable project, an alpha export where a
transparent overlay is needed, an MP4/WebM delivery, and a reduced-motion path. An asset is not
"delivered" until all four are accounted for — that is the rule this matrix enforces.

Governing spec: [../../docs/plans/2026-12-01-brand-asset-ecosystem.md](../../docs/plans/2026-12-01-brand-asset-ecosystem.md) (`M1`–`M9`).
Brand rules: [../../docs/brand/BRAND_GUIDE.md](../../docs/brand/BRAND_GUIDE.md) §0 (motion masters) · §5 (sonic) · §12 (safe zones) · §15 (content contracts).
Overlay data contracts: [../../docs/brand/CONTENT_CONTRACTS.md](../../docs/brand/CONTENT_CONTRACTS.md) (`C4` lower-third field list · `C5` citation rule · `C6` end-card selection).

| ID | Asset | Editable project | Alpha | Delivery (MP4/WebM) | Reduced-motion | Status |
|---|---|---|---|---|---|---|
| `M1` | Logo reveal — landscape `1920×1080` | `video/opening-sequence/` | n/a (full-frame) | `renders/opening-sequence_2026-12-01_00-35-47.mp4` | handoff frame is `rgb(0,0,0)`; app shows a still under `prefers-reduced-motion` | ✅ delivered |
| `M2` | Logo reveal — vertical `1080×1920` | `video/opening-sequence-vertical/` | n/a (full-frame) | `renders/opening-sequence-vertical_2026-12-01_00-36-13.mp4` | same as `M1` | ✅ delivered |
| `M4` | Sonic logo (audio) | synthesis script (out of repo) | — | `public/audio/*.wav`, `.m4a` | `…-silent.wav` per duration; muted-playback path | ✅ delivered |
| `M8` | Loading animation | `public/brand/okkhor-loader.svg` | n/a (SVG) | n/a — SVG per [BRAND_GUIDE §13](../../docs/brand/BRAND_GUIDE.md) | `okkhor-loader-static.svg` + CSS `prefers-reduced-motion` | ✅ delivered |
| `M3` | Micro-sting `0.5–1 s`, both ratios | `video/micro-sting/` · `video/micro-sting-vertical/` | n/a (full-frame) | `renders/micro-sting_2026-12-01_00-44-20.mp4` · `renders/micro-sting-vertical_2026-12-01_00-44-33.mp4` | handoff frame is `rgb(0,0,0)`; reducible to a still ident | ✅ delivered |
| `M5` | Episode intro `≤ 5 s` | `video/episode-intro/` | n/a (full-frame) | `renders/episode-intro_2026-12-01_00-25-29.mp4` | skipped instantly under `prefers-reduced-motion`; app shows native skip from 1.2 s | ✅ delivered |
| `M6` | Outro / end-screen `5–8 s` | `video/outro/` | data-driven next-episode slot (`C6`: next published episode, `publishedAt` desc; same `discipline` preferred) | `renders/outro_2026-12-01_00-25-50.mp4` · `renders/okkhor-outro-fallback.mp4` (`--variables nextMode=fallback`) | holds as a static end-card (no fade-out); falls back to the continue-learning column; no sound | ✅ delivered |
| `M7` | Player overlay kit — 5 families, `16:9` + `9:16` | `video/overlay-kit/` (16:9) · `video/overlay-kit-vertical/` (9:16) | `renders/okkhor-{lowerthird,citation,titlecard,chapterdivider,diagram}-16x9.webm` · `…-9x16.webm` (alpha WebM, ProRes 4444 MOV optional) | `renders/okkhor-overlaykit-16x9.mp4` · `renders/okkhor-overlaykit-9x16.mp4` (review reels) | plate holds as a static card — the overlay reads with its entrance/exit tween skipped; lower-third consumes all four `C4` fields, citation per `C5` | ✅ delivered |
| `M10` | Launch trailer `12 s`, both ratios (`P4`) | `video/trailer/` (16:9) · `video/trailer-vertical/` (9:16) | n/a (full-frame) | `renders/trailer_2026-12-01_01-38-40.mp4` · `renders/trailer-vertical_2026-12-01_01-39-14.mp4` | handoff frame is the black terminal (`rgb(0,0,0)`, matching the `M1` closing frame); a still-frame path under `prefers-reduced-motion` | ✅ delivered |

## Rules

- **Two motion masters, not eight.** Social output is a crop of the `9:16` master; there is no
  per-platform re-layout ([EXPORT_PRESETS.md](../../docs/brand/EXPORT_PRESETS.md)).
- **Overlays are the only burn-in.** Identity, title cards, transitions, lower-thirds, citation
  overlays, chapter dividers may burn in; player controls, captions, seek, save/share stay native
  UI ([BRAND_GUIDE §11](../../docs/brand/BRAND_GUIDE.md)).
- **Reduced motion is a delivery, not an afterthought.** Every motion asset ships a
  `prefers-reduced-motion` path (a still card or an instant cut) and a silent-audio path; the
  picture reads fully with sound off.
- **Deterministic renders only** — no `Date.now()`, `Math.random()`, or network fetches inside a
  composition, so a repeat render is byte-identical.

## Making a motion asset

```bash
# inside the composition project (video/<name>/)
npm run check          # lint + runtime + layout + motion + contrast (safe-zone aware)
npx hyperframes snapshot --at 1,3,5   # look at the frames before rendering
npm run render         # → renders/<name>_<timestamp>.mp4
```

A composition is "delivered" when `npm run check` is clean, the final frame hands off to the player
(`rgb(0,0,0)` for a reveal), and the row above carries no empty cell.

## Naming

`okkhor-<asset>-<ratio>-<variant>.<ext>` — e.g. `okkhor-reveal-9x16-master.mp4`,
`okkhor-intro-16x9.mp4`, `okkhor-lowerthird-16x9.webm` ([BRAND_GUIDE §6](../../docs/brand/BRAND_GUIDE.md)).
