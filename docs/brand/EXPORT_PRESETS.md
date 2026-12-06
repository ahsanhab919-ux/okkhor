# Okkhor — Content Export Presets (`C1`)

**Version:** 1.0 · **Date:** 2026-12-01
**Governing spec:** [../archive/plans/2026-12-01-brand-asset-ecosystem.md](../archive/plans/2026-12-01-brand-asset-ecosystem.md) (`C1`)
**Companion:** [BRAND_GUIDE.md](./BRAND_GUIDE.md) — §9 presets · §10 thumbnail/posters · §11 captions · §12 safe zones · [safe-zones.html](./safe-zones.html) · machine-readable [presets.json](./presets.json)

One master identity, two motion masters, **four content export presets**. A preset is a canvas plus
the rules that keep the brand and its text inside the safe area — authored once, reused for every
episode. No episode is redesigned; it is re-cropped.

---

## 1. The four presets

| Preset | Canvas | Ratio | Source master | Primary use |
|---|---|---|---|---|
| `9x16` | `1080 × 1920` | `9:16` | vertical reveal (`video/opening-sequence-vertical/`) | Reels, Stories, Shorts, mobile feed |
| `4x5` | `1080 × 1350` | `4:5` | crop of the `9x16` master | Instagram / Facebook / LinkedIn feed |
| `1x1` | `1080 × 1080` | `1:1` | crop of the `9x16` master | Quote cards, profile campaigns |
| `16x9` | `1920 × 1080` | `16:9` | landscape reveal (`video/opening-sequence/`) | YouTube long-form, site trailer, episodes |

Portrait and square output is **always a crop of the `9:16` master** — never a separate design
(governing principle 2/3 in the plan). Only `9:16` carries platform chrome bands; the other ratios
use the `10%` title-safe margin. The exact bands are in [BRAND_GUIDE §12](./BRAND_GUIDE.md).

---

## 2. What every preset carries

| Layer | Rule | Reference |
|---|---|---|
| **Safe zone** | `9:16` → all-platform box `y 288–1248`, upper `x 120–888`, lower `x 120–780`. Other ratios → `10%` title-safe. | §12 · [safe-zones.html](./safe-zones.html) |
| **Captions** | Sidecar `.vtt` (player) + `.srt` (handoff). Never burned in. `align:center position:50% line:88%`. | §11 · `public/captions/first-episode.{en,bn}.{vtt,srt}` |
| **Poster / cover** | One WebP per canvas, the video's **own first content frame**, `≤ 120 KB`. | §10 |
| **Mark / title** | Mark `H = 6%` top-left, title in the headline face, inside the safe box. | §10 |
| **Audio** | Brand sonic logo under the mix (`0.7`), or the `…-silent.wav` path for muted playback. | §5 |
| **Naming** | `okkhor-ep-<id>-<preset>.<ext>` (+ `…-cover-9x16.webp` for the poster). | §6 |

---

## 3. Export recipes (ffmpeg)

Treat the rendered motion master as the input; produce each downstream ratio by crop, never by
re-layout. The `16:9` and `9:16` masters are authored at the target canvas, so they need no crop.

```bash
# Common video settings — H.264 High, yuv420p (platform-safe), faststart for web.
V="-c:v libx264 -profile:v high -pix_fmt yuv420p -crf 20 -preset slow -c:a aac -b:a 192k -movflags +faststart"

# 16:9 — the landscape master, as authored (1920×1080)
ffmpeg -i in-horizontal.mp4 $V out-16x9.mp4

# 9:16 — the vertical master, as authored (1080×1920)
ffmpeg -i in-vertical.mp4   $V out-9x16.mp4

# 4:5 — centre crop of the 9:16 master (1080×1920 → 1080×1350)
ffmpeg -i in-vertical.mp4 -vf "crop=1080:1350:0:285" $V out-4x5.mp4

# 1:1 — centre crop of the 9:16 master (1080×1920 → 1080×1080)
ffmpeg -i in-vertical.mp4 -vf "crop=1080:1080:0:420" $V out-1x1.mp4

# WebM delivery (VP9 / Opus)
ffmpeg -i out-9x16.mp4 -c:v libvpx-vp9 -crf 32 -b:v 0 -c:a libopus -b:a 128k out-9x16.webm

# Poster — the first content frame, WebP q80
ffmpeg -i out-9x16.mp4 -frames:v 1 -c:v libwebp -quality 80 out-9x16-cover.webp
```

For a muted-playback / social-safe master, drop `-c:a` and swap the audio for the brand's own
`public/audio/okkhor-sonic-logo-silent.wav` (or nothing) — sound is never load-bearing (§5).

---

## 4. Verification (before delivery)

```bash
# Resolution / codec must match the preset exactly.
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,codec_name -of csv=p=0 out-9x16.mp4
# → h264,1080,1920
```

- **Safe zone (`9:16`).** Run `npm run check` inside the composition project *before* the render;
  hyperframes flags any mark/title that crosses a platform band (§12). A frame that passes `check`
  passes on the platform.
- **Poster continuity.** Confirm the poster is the same frame the picture opens on — poster → play
  must be visually continuous (§10).
- **Contrast.** Title ink ≥ `4.5:1` against its ground; captions ≥ AA per §11.
- **No burn-in.** Captions and controls are drawn by the player, never rendered into the file.

---

## 5. Delivery contract

| Stream | Format | Notes |
|---|---|---|
| Video | MP4 · H.264 High · `yuv420p` · `+faststart` | one file per ratio; also WebM/VP9 for web |
| Audio | AAC `192 kbps` | or silent for muted/social masters |
| Captions | `.vtt` (player) + `.srt` (handoff) | sidecar only — never embedded |
| Poster | WebP `q80`, `≤ 120 KB` | the video's own first content frame |
| Reduced motion | still card + `prefers-reduced-motion` path | the player honours it; see [video/motion/README.md](../../video/motion/README.md) |

**One identity, four crops.** A new episode exports all four ratios without redesign — that is the
definition of "done" for this preset set.

---

## 6. Campaign use (`C1`, paid)

The same four canvases carry the **campaign banner** set — a banner is the master lockup + one
campaign line + the tagline, re-laid on the brand paper and exported at the `16:9 · 4:5 · 1:1 ·
9:16` sizes above. The plates, the three campaign types and the do/don't list are in
[`BRAND_GUIDE.md` §17](./BRAND_GUIDE.md) and [`campaign-banners.html`](./campaign-banners.html);
the export rules here are unchanged — **crop, never re-layout**. Banners are a `P4` marketing
deliverable, not a per-episode one, so they carry no caption or poster stream.
