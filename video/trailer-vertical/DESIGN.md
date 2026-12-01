# Okkhor launch trailer — visual identity (vertical)

Derived from the product theme (`app/(okhor)/theme.css`) and
`docs/plans/2026-12-01-brand-asset-ecosystem.md` §7 (motion & sound guidelines).
The landscape trailer's (`video/trailer/`) narrative re-laid for a phone; **not a crop**.

## Style Prompt

The same three moves as the landscape cut — *bloom → settle → handoff* — re-laid for a
`1080 × 1920` frame. The column is centred inside the 9:16 social safe band rather than
the geometric centre, the mark leads larger (the phone is held close), and the closing
line's tracking is trimmed so it stays inside the narrower lower band. Palette, type and
the sound sync are identical to the landscape cut.

## Colours, typography

Identical to [`../trailer/DESIGN.md`](../trailer/DESIGN.md).

## Layout

| Property | Value |
| --- | --- |
| Frame | `1080 × 1920` |
| Safe band | content centred in `y 288–1248`, `x 120–780` |
| Column padding | `288px 120px 672px` (asymmetric, per the 9:16 band) |
| Mark | `420 × 294` (larger than the `16:9` cut's `320 × 224`) |
| Sub-line tracking | `0.12em` — trimmed from `16:9`'s `0.22em` to fit the lower band |

## Structure

Same timeline as the landscape cut (`bloom 0.0–3.0 s`, `settle 3.0–7.0 s`,
`handoff 7.0–12.0 s`), scored by the same `12.00 s` trailer master (`M4`) at
`data-volume="0.9"`.

## What NOT to Do

Identical to the landscape cut — no gradient text, no exit animation except the final fade,
no `repeat: -1`, no plugin-dependent GSAP, no second logo treatment for black. The mark is
a filled outline revealed by a sweeping `mask`, never a stroke dash.

## Notes on the build

- Two motion masters, not eight: this vertical cut and the landscape cut are the only two
  trailer compositions; the other ratios are a re-crop of the vertical master
  ([EXPORT_PRESETS.md](../../docs/brand/EXPORT_PRESETS.md)).
- The picture reads fully with the sound off; the reduced-motion path holds the `settle`
  frame as a still card.
