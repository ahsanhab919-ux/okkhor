# Okkhor — Press & Partnership Kit

The single place a journalist, partner, or prospective collaborator looks for correct Okkhor brand
assets and correct facts. Every claim below is derived from this repository.

**Version:** 1.0 · **Date:** 2026-12-01
**Governing spec:** [../archive/plans/2026-12-01-brand-asset-ecosystem.md](../archive/plans/2026-12-01-brand-asset-ecosystem.md)
**Full brand rules:** [BRAND_GUIDE.md](./BRAND_GUIDE.md)

---

## Boilerplate

**Short.** Okkhor (Bengali `অক্ষর`) is a bilingual Bengali/English learning platform that turns
research into short, cinematic lessons. Its identity is built on the outlined বাংলা `অ`, and each
lesson is an episode authored once and re-cropped across the four production ratios. The product title
is `Okkhor | Learn Create Impact`; the brand tagline is `Learn Create Impact`.

**One sentence.** Okkhor is a bilingual Bengali/English research-in-motion platform that turns
research papers into short, cinematic lessons.

---

## Fact sheet

| Fact | Value |
|---|---|
| Product name | **Okkhor** — Bengali `অক্ষর`, "letter / character" |
| Product title | `Okkhor | Learn Create Impact` |
| Tagline | `Learn Create Impact` |
| The mark | the outlined বাংলা `অ` ("Direction A"); master at `public/brand/okkhor-mark.svg` |
| Wordmark | `Okkhor`, Manrope 800, outlined; master at `public/brand/okkhor-wordmark.svg` |
| Typography | Manrope (display / wordmark) · Inter (UI / body) · Hind Siliguri (Bengali) — all SIL OFL 1.1; no font binary ships inside any SVG |
| Palette | mark `#1d4ed8` · warmth `#d97706` · ink `#0f172a` · paper `#f4f6fb` (support: ink-soft `#475569`) |
| Audio identity | v2.0 `Prestige Cinema` — two-beat bowed contrabass & concert acoustic bass resonance (AI-generated via Google Lyria 4 on OpenRouter, mastered locally to −14.0 LUFS / −1.0 dBTP); master at `public/audio/okkhor-sonic-logo.wav` |
| Aspect ratios | the four production canvases — `9:16` · `4:5` · `1:1` · `16:9` |
| Construction | masters are pure `<path>` outlines — font-independent, zero `<text>` nodes |

---

## Asset pack

Shipping files a partner can use as-is. Recommended file per surface follows [BRAND_GUIDE §12](./BRAND_GUIDE.md).

| Asset | File | Surface |
|---|---|---|
| The mark | `public/brand/okkhor-mark.svg` | Favicon, app icon, watermark, avatar, loader |
| The wordmark | `public/brand/okkhor-wordmark.svg` | Header, store listing, title cards |
| Bilingual wordmark | `public/brand/okkhor-wordmark-bilingual.svg` | Locale-aware surfaces |
| Horizontal lockup | `public/brand/okkhor-lockup-horizontal.svg` | Website header, `16:9` |
| Stacked lockup | `public/brand/okkhor-lockup-stacked.svg` | Login / onboarding, portrait & square |
| App icons | `public/brand/app-icon-192.png` · `app-icon-512.png` · `app-icon-maskable-512.png` · `app-icon-1024.png` | PWA install, app stores |
| Open Graph card | `public/brand/og-default.png` (`1200 × 630`) | Social link preview |
| Sonic logo masters | `public/audio/okkhor-sonic-logo.wav` (plus `…-micro`, `…-ident`, `…-trailer`, each with a `…-silent` export and `.m4a` delivery) | Ident, outro, app sound |

**Naming convention:** `<brand>-<asset>-<ratio|size>-<variant>.<ext>` — e.g. `okkhor-mark-ink.svg`,
`okkhor-ep-<id>-16x9.<ext>`.

---

## Usage rules (short)

- **Clear space** — reserve at least `0.18 × H` of empty space on every side, where `H` is the asset's
  ink height. The mark's stem defines the unit.
- **Minimum sizes** — mark `16 px`; horizontal lockup `140 px`; wordmark `96 px`; stacked lockup
  `96 px`. Below the minimum, switch to the mark alone.
- **Colour** — approved variants only (full colour, mono ink, mono paper / reverse, single-colour
  tint). Values come from the `--okkhor-*` tokens; no new hexes.
- **Never** rotate, gradient, outline, shadow, stretch, or re-space / re-weight the wordmark.
- **IP note.** Okkhor adopts a Netflix-inspired *presentation structure* only — a buffering state, a
  brand ident with an audio sting, chapter transitions, an end-screen. No third-party mark,
  animation, or sound is reproduced; Okkhor's identity comes from its own বাংলা `অ`, its own motion
  grammar, and its own v2.0 `Prestige Cinema` audio sting (see [BRAND_GUIDE §5](./BRAND_GUIDE.md#5-sonic-logo-m4--v20-prestige-cinema)
  for provenance and the live re-recording note for sound-trademark filing).

For the complete rules, see [BRAND_GUIDE.md](./BRAND_GUIDE.md).

---

## Contact

> **Placeholder — must be filled before publication.**
> Press: `<press@…>` · Partnerships: `<partnerships@…>`

---

All sources are versioned in this repository, and no asset ships without a source pointer
(plan §10; [BRAND_GUIDE §6](./BRAND_GUIDE.md)).
