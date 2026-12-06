# Okkhor — content production contracts (`C4`–`C6`)

**Version:** 1.0 · **Date:** 2026-12-01
**Governing spec:** [../archive/plans/2026-12-01-brand-asset-ecosystem.md](../archive/plans/2026-12-01-brand-asset-ecosystem.md) (`C4`, `C5`, `C6`)
**Companions:** [BRAND_GUIDE.md](./BRAND_GUIDE.md) §14 overlay kit · §11 captions · §12 safe zones ·
[EXPORT_PRESETS.md](./EXPORT_PRESETS.md) · [presets.json](./presets.json) ·
[video/motion/README.md](../../video/motion/README.md) · [video/outro/DESIGN.md](../../video/outro/DESIGN.md)

Three contracts make the on-screen **learning text data, not retyping**: the lower-third (`C4`), the
citation overlay (`C5`), and the end-card next-episode slot (`C6`). One rule governs all three —
**no research text is typed into a video.** Every field is read from the `episodes` module and the
research item the episode links, so one episode reflows into every ratio without an editor touching
a composition, and a corrected citation updates everywhere at once.

---

## 0. One source — the episode and its paper

An episode **links exactly one research item** (`episodes.research_item_id` →
`content_items.id`), and the paper's citation details live on that item, never on the episode. The
columns are the phase-one additions in
[`migrations/20261130153300_complete_phase_one_database.cjs`](../../migrations/20261130153300_complete_phase_one_database.cjs):

| Column | Type | Meaning |
|---|---|---|
| `content_items.paper_authors` | `text[]` | The paper's authors, in order |
| `content_items.paper_venue` | `text` | Journal / conference / publisher the paper appeared in |
| `content_items.paper_year` | `smallint` | Publication year |
| `content_items.paper_doi` | `text` | DOI, when the paper has one |
| `content_items.paper_publication_status` | `text` | e.g. preprint / published |
| `content_items.paper_pdf_asset_id` | `text` | The stored PDF, when redistribution is allowed |

The episodes domain surface is the read path:
[`EpisodeRepository`](../../src/modules/episodes/domain/episode-types.ts) — `listPublishedEpisodes`
(keyset, `publishedAt` descending then `id` descending) for the catalogue, `getPublishedEpisodeById`
for one episode.

**Every overlay field resolves from this pair** — it is never authored per video:

| Overlay field | Resolves from | Column | Contract |
|---|---|---|---|
| `speaker` | the researcher whose work the episode explains | `content_items.paper_authors[0]` | `C4` |
| `researchTitle` | the episode's own title (the framed research statement) | `episodes.title` | `C4` |
| `source` | the venue the paper appeared in, `+ DOI` when set | `content_items.paper_venue` (+ `paper_doi`) | `C4`,`C5` |
| `publicationYear` | the paper's year | `content_items.paper_year` | `C4` |
| `author` | the paper's first author | `content_items.paper_authors[0]` | `C5` |
| `nextEpisode` | the next **published** episode in catalogue order | `listPublishedEpisodes` | `C6` |

---

## 1. `C4` — lower-third data contract

**Field list (frozen).** `speaker`, `researchTitle`, `source`, `publicationYear`. The plate reads
three lines: the speaker, the research title, and a muted `source · year` attribution.

### Template

| Ratio | File | Variables |
|---|---|---|
| `16:9` | [`video/overlay-kit/compositions/lower-third.html`](../../video/overlay-kit/compositions/lower-third.html) | `speaker`, `researchTitle`, `source`, `publicationYear` |
| `9:16` | [`video/overlay-kit-vertical/compositions/lower-third.html`](../../video/overlay-kit-vertical/compositions/lower-third.html) | `speaker`, `researchTitle`, `source`, `publicationYear` |

Both are standalone, transparent (`html, body { background: transparent }`) burn-in compositions;
the same field set drives either ratio.

### Rules

- **Field list is closed.** The four variables above are the whole contract. A new line on the plate
  is a contract change, not an edit to one episode.
- **Text arrives via variables.** The composition ships Manrope and injects through
  `window.__hyperframes.getVariables()` (`data-composition-variables` schema, host
  `--variables` override); defaults are worked examples only — never episode copy.
- **`speaker` and `researchTitle` are required**; an episode with neither does not get a lower-third.
- **`source` / `publicationYear` are optional but paired.** When either is blank the attribution
  line is dropped entirely — a lone `·` is never rendered.
- **Reading type floor `28 px`** on the `1080`-px short side; the attribution line and every
  secondary line hold it.
- **Placement.** `16:9` anchors at the `10 %` title-safe margin clear of the player bar; `9:16`
  anchors inside the all-platform band `x 120–780` with its bottom at `y 1248`
  ([BRAND_GUIDE §12](./BRAND_GUIDE.md)). The plate enters from its own edge; one lower-third at a
  time, `4.0 s`.

---

## 2. `C5` — citation overlay rules

**The rule.** Every research claim shown on screen carries **author + year + source**. The citation
plate is the only sanctioned way to show a claim's provenance.

### Template

| Ratio | File | Variables |
|---|---|---|
| `16:9` | [`video/overlay-kit/compositions/citation.html`](../../video/overlay-kit/compositions/citation.html) | `author`, `year`, `source` |
| `9:16` | [`video/overlay-kit-vertical/compositions/citation.html`](../../video/overlay-kit-vertical/compositions/citation.html) | `author`, `year`, `source` |

The plate prints a warm `Source` eyebrow, then `author (year)` on the work line and the `source`
string on the reference line beneath a drawing warm rule.

### Rules

- **No claim ships without a source.** If the linked research item resolves no `paper_venue` and no
  `paper_year`, the claim is **not** burned in with a citation overlay — the production team either
  completes the paper's citation columns or the claim is cut. An unsourced on-screen claim is a
  delivery defect.
- **One citation per claim.** A claim that draws on a second paper gets its own plate; never two
  citation plates at once (they share the corner). Default hold `4.0 s`.
- **Authors.** `author` is `paper_authors[0]`; when `paper_authors.length > 1` render the first
  author + `et al.` Never a hand-typed name.
- **Year.** `year` is `paper_year`, four digits, no `c.`/`n.d.` suffixes — an undated paper does not
  pass the gate.
- **Source.** `paper_venue`, plus the DOI when `paper_doi` is set, on one line. This is the same
  string the lower-third's attribution line uses, so a claim and its attribution never disagree.
- **Responsive per ratio.** Identical rules at both ratios; only the anchor differs — `16:9`
  `left:192px; bottom:150px` (10 % title-safe, clear of the player progress bar); `9:16`
  `x 120–780`, bottom band `y 1248` (the all-platform intersection of the three 9:16 platforms).
- **Legibility.** Reading type holds the `28 px` floor at both ratios; the scrim is the contract, so
  contrast never depends on the frame under it.

---

## 3. `C6` — end-card / next-episode selection

The end-card (outro, `M6`) owns the next-episode slot. Its data block is the single thing that
changes per episode:

```json
{
  "next": { "episodeLabel": "Episode 02", "title": "…", "poster": "" },
  "continueLearning": ["…", "…", "…"]
}
```

### Selection

- **Eligible set:** **published** episodes only (`status = "published"`). Draft, submitted,
  under-review and changes-requested episodes are never recommended.
- **Order:** the same order the public catalogue uses — `publishedAt` descending, then `id`
  descending ([`listPublishedEpisodes`](../../src/modules/episodes/domain/episode-types.ts)). The
  recommended episode is the next one after the current episode in that order; when the catalogue
  groups by `discipline`, prefer the next episode sharing the current episode's discipline before
  falling back to the global next.
- **Poster.** `next.poster` is the recommended episode's own first content frame (the same rule as
  `C2`). If it is empty the branded plate (mark on paper) stands in; the end-card never ships a
  broken image.

### Fallback — "continue learning"

When **no eligible next episode exists** — the current episode is last in the order, or the
catalogue holds one episode — the end-card degrades gracefully rather than shipping an empty card:

- the next-episode card (`Up next · …`) is **dropped**;
- the right column stands alone, centred: the brand row, the **Continue learning** label, the list,
  and the `Replay` / `Episode guide` actions;
- the card is composed at frame `0` in both states, so the fallback first frame is a complete card
  (it doubles as the thumbnail).

**Tested, deterministically.** The fallback state is reproducible without editing the data block:

```bash
# inside video/outro/
npx hyperframes render -o renders/okkhor-outro-fallback.mp4 --variables '{"nextMode":"fallback"}'
```

`nextMode` is a declared `data-composition-variables` field on the outro (blank in production). The
branch **also** activates on its own whenever `next.title` is blank, so a data block that simply
omits the next episode degrades quietly instead of rendering an empty recommendation. `npm run check`
gates both states; the fallback is a shipped render (`renders/okkhor-outro-fallback.mp4`).

---

## 4. Verification

```bash
# each composition project
cd video/overlay-kit         ; npm run check   # includes the C4 + C5 templates
cd video/overlay-kit-vertical; npm run check
cd video/outro               ; npm run check   # the C6 end-card + its fallback branch

# the C6 fallback sample
cd video/outro ; npx hyperframes render -o renders/okkhor-outro-fallback.mp4 --variables '{"nextMode":"fallback"}'
```

**Shipped evidence.**

| Asset | File |
|---|---|
| Lower-third (`C4`) | `video/overlay-kit/renders/okkhor-lowerthird-16x9.webm` · `video/overlay-kit-vertical/renders/okkhor-lowerthird-9x16.webm` |
| Citation (`C5`) | `video/overlay-kit/renders/okkhor-citation-16x9.webm` · `video/overlay-kit-vertical/renders/okkhor-citation-9x16.webm` |
| End-card + fallback (`C6`) | `video/outro/renders/outro_2026-12-01_00-25-50.mp4` · `video/outro/renders/okkhor-outro-fallback.mp4` |

A contract is satisfied when: the field list above is unchanged, the template consumes exactly those
variables, and — for `C5` — no on-screen claim can ship without resolving a source.

<!-- END OF DOCUMENT -->
