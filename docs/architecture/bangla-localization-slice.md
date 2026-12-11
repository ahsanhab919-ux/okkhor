# Bangla Localization Slice

- Status: `Implemented` (workstream W3 — **strictly last**; the confirmed mechanism and its choice are recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-002` (Server-First Rendering), `ADR-009` (NB-UX)
- Related slice notes: `settings-slice.md` (the per-member preference surface a locale could join), `notifications-slice.md` (system-authored English copy stored at rest), `broadcast-center-slice.md` (admin-authored English copy stored at rest), `ai-summarization-slice.md` (the existing English + Bangla dual-language precedent), `nbu-ux-and-phone-first-identity.md`, `content-review-slice.md` (the human-authored `review_note`), `weekly-roundups-slice.md` (workstream W1.1, an upstream producer of English copy)
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [community-ranking-slice.md](community-ranking-slice.md) (the twenty-eighth product slice)

## 1. Purpose

Okkhor is described as a **"Bangla-first"** platform — the root layout loads the Bangla face
(`Hind_Siliguri`, the `--font-bangla-family` variable) alongside Latin, and the AI-summarization
slice already generates **English + Bangla** summaries on publish
([ai-summarization-slice.md](ai-summarization-slice.md)). But the **member-facing user interface is
English-only, hard-coded, and has no localization of any kind.** A repo survey found:

- **No i18n framework.** `package.json` declares no `next-intl`, `react-i18next`, `i18next`,
  `react-intl`/`formatjs`, or any localization dependency — the runtime libraries are `next`,
  `react`, `pg`, `redis`, `zod`, `jose`, `jsonwebtoken`, and `bcryptjs` only.
- **No `t()` helper and no message catalog.** There is no translation function, no message table,
  and no locale key anywhere in `app/**` or `src/modules/**`.
- **No locale switch.** There is no language toggle, no locale route segment, and no locale
  negotiation middleware.
- **The document language is fixed to English.** `app/layout.tsx` renders `<html lang="en">`
  (line 40).
- **Copy is inlined English.** Across the production TSX (~130 `.tsx` files in total — **63** under
  `app/**`, **36** under `src/modules/**/ui`, and **31** integration `*.test.tsx` files) there are
  roughly **700** JSX text-bearing nodes and on the order of **200–270** English sentence-like
  string literals of user-visible copy.
- **A small label/format precedent exists.** Three `*-labels.ts` maps (`curriculum-labels.ts`,
  `media-status-labels.ts`, `content-status-labels.ts`) and three `*-format.ts` helpers
  (`payment-format.ts`, `video-format.ts`, `announcement-format.ts`) already centralise *some*
  copy — English only.
- **One number formatter is pinned to `en-US`.** `src/modules/payments/ui/payment-format.ts`:
  `new Intl.NumberFormat("en-US")` (the taka formatter `formatTaka`).

This document is the design/architecture note and Definition of Ready for **workstream W3 — Bangla
copy localization for member-facing UI** — which would render that English chrome in Bangla:

- a **locale mechanism** (§13 evaluates three options and states a recommendation) that turns the
  inlined English copy into a catalog-backed, locale-aware render;
- a **locale-aware document language** — `app/layout.tsx`'s `<html lang="en">` becomes
  locale-driven;
- a **rendering-time strategy** for the English copy that is **persisted at rest** (system-authored
  notification/announcement `title`/`body`), and an explicit position on the copy that is
  **human-authored** and therefore not auto-translatable (the `review_note`, admin announcement
  bodies);
- **locale-aware formatting** — the `Intl.NumberFormat("en-US")` call gains a locale argument;
- a migration of the **test suite** away from English-string assertions.

**W3 is strictly last in the delivery order.** It must not start until every other workstream has
merged, because every other slice adds English copy (§4, §4.1, §15).

Everything is a proposal until §2 is accepted; the mechanism is a **recommendation needing
confirmation** and the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A member who chooses Bangla reads the member-facing UI — navigation, headings, form labels, system notification copy — in Bangla, and number/date formatting follows the locale, while the document declares the right language (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | **Every other workstream** (this slice is strictly last — §4.1): each adds English copy that would otherwise be re-touched. The existing Bangla font already loaded in `app/layout.tsx`; the per-module `*-labels.ts` / `*-format.ts` convention as a partial precedent; the `settings` module as a possible home for a locale preference (§13) |
| Risk level understood | **Medium–High** — this slice touches the **whole** member-facing surface at once (every page, every island, every test), and a half-applied change leaves the UI in mixed languages; it also has to decide what to do with copy that is already persisted in English (§4, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted — **and not before every other
workstream has merged** (§4.1, §13, §15).

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member switches the interface to Bangla — from a locale control (§13) — and the
member-facing UI renders in Bangla: the shared sidebar and nav, page headings, empty states, form
labels, button text, validation messages, and **system-authored** notification copy. The document's
`lang` attribute reflects the active locale, so assistive technology and the Bangla font face render
correctly. Numbers and dates format per the locale. A member who leaves the locale at the default
still sees English, unchanged.

Acceptance criteria:

- [ ] A single **locale mechanism** exists (per §13's confirmed choice) and every localized string
      is read through it; **no** user-visible English string literal remains inlined in a
      member-facing component.
- [ ] `app/layout.tsx` sets `<html lang>` from the active locale (e.g. `bn` or `en`), not a
      hard-coded `"en"`.
- [ ] The shared chrome the shell renders — the `publicNavItems` labels in
      `src/modules/experience/site-content.ts` and the workspace sidebar — renders in the active
      locale.
- [ ] **System-authored** persisted copy (the `title`/`body` written by the notification producers,
      the `announcement` fan-out) resolves to the active locale at **render** time; the persisted
      row itself is not rewritten by this slice.
- [ ] **Human-authored** copy (thread/reply content, the moderator `review_note`, admin announcement
      bodies, feedback messages) is **explicitly out of scope** and is rendered as authored — the
      slice does not pretend to translate it (§4).
- [ ] Number and date formatting is locale-aware: the `Intl.NumberFormat("en-US")` in
      `src/modules/payments/ui/payment-format.ts` takes the active locale, and any other `Intl`
      usage likewise.
- [ ] The integration test suite no longer asserts on **hard-coded English** copy; assertions move
      to locale-agnostic forms (roles, `data-testid`, or the catalog key resolved for the test
      locale) — the ~31 integration `*.test.tsx` files are migrated (§11).
- [ ] A locale default is defined and applied when no choice is stored, so a first-time visitor gets
      a deterministic language.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- a **locale mechanism** (§13 recommends one of three; the choice is confirmed before
  implementation) and the **message catalog** it needs;
- a **locale-aware root layout** — `<html lang>` becomes locale-driven;
- localizing **system-authored persisted copy** at render time (producer notification `title`/`body`
  and the `announcement` copy);
- localizing the **shared chrome** (`experience/site-content.ts` nav labels, the workspace sidebar,
  the shared `Icon` labels);
- localizing **page and island copy** across the member-facing surfaces (the `app/**` pages and the
  `src/modules/**/ui` islands);
- **locale-aware formatting** — the `Intl.NumberFormat("en-US")` call takes a locale;
- a **test-suite migration** from English-string assertions to locale-agnostic assertions.

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **human-authored content translation.** Threads, replies, feedback messages, admin announcement
  bodies, and the moderator `review_note` are **write-side** human text, not UI copy. This slice
  does **not** machine-translate them; they render as authored (§3, §13).
- **per-language content variants.** Storing each research item / announcement in both languages is
  the AI-summarization slice's territory (it already produces English + Bangla summaries); this
  slice does not add content-language columns.
- **automatic locale detection / geo-routing.** No `Accept-Language` negotiation, no IP-based
  routing, no locale-prefixed route segments unless the confirmed mechanism requires them (§13).
- **right-to-left or additional languages.** Bangla and English only; no RTL support and no third
  locale.
- **admin-console localization.** The `/admin/**` surfaces are internal operator tooling; whether
  they are localized is deferred (§13).
- **e-mail/SMS body localization.** Outbound message bodies are built by the producers from the same
  copy; localizing them out of band is deferred (§13).
- **copy for error envelopes / API `message` fields.** The HTTP error envelope strings are
  developer-facing; they are not localized here.

### 4.1 Sequencing — W3 is strictly last

This slice has the strongest ordering constraint of any workstream:

1. **Do not start until every other workstream has merged.** Every other slice adds English copy —
   new pages, new islands, new notifications, the W1.1 digest, admin consoles. Starting W3 early
   means re-localizing copy that has not been written yet, and merging a localization layer against
   a moving target.
2. **W3 runs after W1.1 and W2.** The weekly-digest producer (W1.1) is itself an upstream source of
   system-authored English copy, and W3's render-time strategy must account for the digest's
   `title`/`body`; localizing before W1.1 lands would miss it.
3. **W3 is a single wide cut, not an incremental one.** Because a half-applied localization leaves
   the UI in **mixed languages**, W3 is best delivered as one coherent change once the copy has
   frozen, not as a piecemeal migration alongside feature work.
4. **The test migration lands with the mechanism, not after.** The ~271 English-string assertions
   (§11) break the moment copy moves into a catalog; they migrate in the same change.

## 5. Core Entities and Domain Changes

This slice has **no persisted domain entity by default**. Its vocabulary is the localization
mechanism itself (the exact shape depends on the §13 choice; the sketch below is the **minimal
in-repo catalog** recommendation, labelled as a proposal):

| Type | Fields |
| --- | --- |
| `Locale` | `"en" \| "bn"` — the supported locales (default defined in §13) |
| `MessageKey` | a string key into the catalog (e.g. `"nav.notifications"`, `"settings.weeklyRoundups"`) |
| `MessageCatalog` | `Record<MessageKey, string>` per locale |
| `TranslateParams` | optional interpolation values (`Record<string, string \| number>`) |

Proposed helper signature (in-repo, no new dependency):

```ts
// sketch — the confirmed mechanism may differ (§13)
export function t(locale: Locale, key: MessageKey, params?: TranslateParams): string;
```

Notes:

- **A message key is not a domain id.** The catalog is presentation copy keyed by a stable string;
  it is not persisted and carries no business meaning.
- **Copy that is persisted at rest is addressed at render time, not rewritten.** System-authored
  notification/announcement `title`/`body` are stored as English today; this slice resolves them to
  the active locale **when the inbox renders them** (the producers emit a **key + params** or the
  catalog carries the mapping) — the stored row is left intact (§8, §9, §13).
- **Human-authored text has no key.** A `review_note` or a thread's body is free text with no
  catalog entry, so it is rendered verbatim (§3, §4).
- **Formatting follows the locale.** A locale-aware formatter replaces the pinned
  `Intl.NumberFormat("en-US")`.

## 6. API Contracts

**No new HTTP endpoint.** Localization is a **rendering** concern: it changes what a server
component or island renders, not the HTTP surface. No route, request shape, or response shape
changes. The one response-level nuance — if the confirmed mechanism persists a locale choice — is
whether it rides on the existing `PATCH /api/settings` (a new preference field) or a cookie, which
is an open question (§13); either way it adds **no new endpoint** (§13 O1).

### 6.1 Error codes

**No new codes.** A missing catalog key is a **build-time / test-time** concern (an exhaustive
`Record<Locale, MessageCatalog>` makes a gap a type error), not a runtime error envelope.

## 7. Authorization Model

- **No authorization change.** A locale choice is not sensitive and grants no access; no endpoint
  gains a gate and no role is introduced. The existing owner-scoped rules are untouched.
- **If the locale is a member preference**, it is written and read through the **existing**
  owner-only settings surface (or a cookie), so the "a member reads and writes only their own
  preferences" property from the settings slice holds unchanged
  ([settings-slice.md](settings-slice.md) §7) — no new member id is accepted from a body.
- **If the locale is request-scoped** (a cookie / header), it is read in `app/**` at the composition
  root and passed down as plain data; no module reaches into another for it.
- **Localization never becomes a security boundary.** `"use client"` marks interactivity, not trust
  ([server-vs-client-components.md](server-vs-client-components.md) §6, "The `"use client"`
  directive is not a security boundary"); the same holds for a locale — it changes rendering only.

## 8. Module Placement and Dependencies

The exact tree depends on the §13 mechanism; the **recommended minimal in-repo catalog** places the
catalog and `t()` alongside the existing shared, non-domain presentation copy:

```
src/modules/experience/
  site-content.ts          (change: nav/card labels become catalog keys, not literals)
  i18n/                    (new: Locale, MessageKey, the per-locale catalogs, t() — the sketch in §5)
  ui.tsx                   (change: the shared chrome renders through t())
app/
  layout.tsx               (change: <html lang> becomes locale-driven)
app/**/[every member-facing page].tsx   (change: copy reads through t())
src/modules/**/ui/*.tsx    (change: island + list copy reads through t())
src/modules/**/ui/*-labels.ts, *-format.ts  (change: locale-aware; the existing English maps widen
                                             to per-locale maps)
src/modules/payments/ui/payment-format.ts   (change: Intl.NumberFormat takes the locale)
```

- **Placement is a recommendation, not a settled fact (§13 O2).** Co-locating the catalog with
  `experience/site-content.ts` is coherent because that file **already** owns shared, non-domain UI
  copy (the `publicNavItems` labels). The alternative — a dedicated `localization` module — is
  documented in §13 and may be preferable if the catalog grows or is consumed by many modules. This
  document does not assert which is chosen.
- **No module gains a new cross-module edge.** Localization copy is presentation data; it does not
  create a behavioural dependency, and the existing import discipline is preserved
  ([module-boundaries.md](module-boundaries.md) §6).
- **The render boundary does not move.** Localizing a server component keeps it a server component;
  the client-island inventory ([server-vs-client-components.md](server-vs-client-components.md) §5)
  does not grow, and pushing the catalog into the client bundle must be avoided for the
  low-bandwidth users this product targets (§12).

## 9. Persistence and Migration

**By default, no migration and no new table.** Localization is a rendering change; the messages live
in the source tree, not the database.

**The one persistence question is the locale choice itself (open — §13 O1):**

- **Cookie / header** — no schema change; the active locale is request-scoped and read in `app/**`.
- **Member preference** — a new column on `member_preferences` (a migration) surfaced through the
  existing settings endpoints; it would follow the settings slice's one-row-per-member pattern
  ([settings-slice.md](settings-slice.md) §9).

**Persisted English copy needs a rendering-time strategy, not a data migration:**

- **System-authored copy** (notification/announcement `title`/`body`; `notification-types.ts` and
  `announcement-types.ts`) is stored as English text today. This slice resolves it to the active
  locale at **render** time through the catalog (§5, §8). Because the producers own this copy, the
  cleanest form is for a producer to emit a **stable key + params** rather than a rendered English
  sentence; that change touches **every** producer and is a reason W3 is last (§4.1, §13 O3). The
  stored rows are **not** rewritten.
- **Human-authored copy** (the moderator `review_note`, thread/reply bodies, announcement bodies)
  has no catalog entry and is **rendered verbatim** — explicitly not translated (§3, §4).

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; the catalog is text.
- **`ADR-004` (PostgreSQL)** — no new table unless the locale is stored as a member preference;
  even then it is one column on the existing `member_preferences`.
- **`ADR-005` (Redis)** — no new caching or rate limiting.
- **`ADR-006` (Qdrant)** — no semantic search; translation is **not** an embedding problem in this
  slice.
- **`ADR-007` (offline)** — localization is a render-time concern, not an offline-store concern.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-002` (server-first rendering — the catalog must not bloat the client bundle) and
`ADR-009` (NB-UX — Bangla-first accessibility), plus the already-built surfaces it renders.

## 11. Testing Plan (`§7.3`)

- **Unit (catalog):** every locale's catalog is **exhaustive** over `MessageKey` (a missing key is a
  type error, and a runtime test asserts each key resolves in each locale); interpolation is
  correct; an unknown key fails loudly in tests.
- **Unit (formatting):** the locale-aware formatter replaces `Intl.NumberFormat("en-US")` and — for
  the `bn` locale — still emits the intended taka amounts; the `en` output is unchanged, so the
  existing payment expectations do not regress.
- **Component:** a member-facing page renders its copy in Bangla for the `bn` locale and in English
  for `en`; the shared chrome (nav labels, sidebar) renders per locale; `<html lang>` matches the
  active locale.
- **Component (persisted copy):** an inbox row whose stored `title`/`body` is English renders
  localized at render time without the stored row changing; a human-authored `review_note` renders
  verbatim.
- **Integration (test migration — the largest piece):** the ~**271 English-string assertions across
  ~31 integration `*.test.tsx` files** (measured: 31 files; ~230 sentence-like English string
  literals and ~111 direct English-text queries) move to **locale-agnostic** assertions — role/`name`
  queries via accessibility roles, `data-testid` hooks, or assertions against the catalog key
  resolved for the test locale — so a copy change never re-breaks the suite.
- **Manual:** switch the locale to Bangla and walk the member-facing surfaces (home, `/content`,
  `/community`, `/settings`, `/notifications`, `/library`, `/sessions`); confirm no English literal
  leaks, `<html lang>` is `bn`, and the Bangla face renders; switch back and confirm English is
  unchanged.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **mixed-language UI** from a partial migration | **High** | W3 is delivered as one coherent change after the copy freezes (§4.1); the acceptance criteria require that **no** user-visible English literal remains inlined (§3) |
| The ~271 **English-string test assertions** break en masse | **High** | The test migration ships **with** the mechanism (§4.1, §11); assertions move to locale-agnostic forms so future copy edits do not re-break them |
| **Persisted English copy** (`title`/`body`) cannot be translated by editing the UI | **High** | A render-time strategy that leaves the stored row intact (§8, §9); the producer-keys form is the recommended shape and its breadth is why W3 is last (§4.1, §13 O3) |
| **Human-authored content** looks "untranslated" and is mistaken for a bug | Medium | The scope says so explicitly (§3, §4): `review_note`, thread/reply and announcement bodies render as authored |
| The **catalog bloats the client bundle** for low-bandwidth users | Medium | The mechanism must keep copy server-side and out of the client bundle; the island inventory does not grow (§8, `ADR-002`) |
| **Starting W3 too early** against a moving copy target | Medium | The strict-last rule (§4.1) and the DoR gate (§2) forbid starting before the other workstreams merge |
| A **pinned `en-US` formatter** (`payment-format.ts`) stays non-localized | Low | The formatter takes a locale argument and a test pins the `en` output unchanged (§5, §11) |
| Localization is treated as a **security boundary** | Low | Localization changes rendering only; authorization is untouched (§7) |
| The **mechanism choice is wrong** and costly to reverse | **High** | The choice is a **recommendation needing confirmation** (§13), evaluated against the real constraints (no dependency today, server-first, small bundle) before any code is written |

## 13. Resolved Decisions and Open Questions

> **Settled.** The mechanism and the four load-bearing choices were confirmed before implementation
> and are recorded below; the one deferred question is listed last. §13.1 keeps the evaluation that
> drove the confirmed mechanism.

### 13.1 The i18n mechanism — confirmed

No i18n framework exists today (§1). Three options were evaluated:

| Option | Trade-offs | Verdict |
| --- | --- | --- |
| **(a) Minimal in-repo message catalog + `t()` helper, no new dependency** | **+** no dependency, no routing change, copy stays server-side (small bundle), a single reviewable seam, exhaustive typing catches missing keys; **−** hand-rolled (interpolation/pluralisation is ours to build), no ecosystem tooling (extraction, validation) | **Recommended** |
| **(b) A library such as `next-intl`** | **+** App-Router-native (routing, locale negotiation, formatting), battle-tested, ICU messages; **−** a new runtime dependency and a routing/segment model the app does not use today, more surface than a small copy set needs, and it can pull copy client-side | Viable, but heavier than the need |
| **(c) Extending the per-module `*-labels.ts` convention** | **+** reuses an existing pattern (`curriculum-labels.ts`, `media-status-labels.ts`, `content-status-labels.ts`) with no new abstraction; **−** copy stays **scattered** per module with no single catalog, and cross-cutting chrome (`experience/site-content.ts`) has no natural module home, so it does not scale to the ~700-node surface | Insufficient alone |

**Confirmed: (a) — a minimal in-repo message catalog plus a `t()` helper, with **no** new
dependency — seeded by the (c) convention (the existing `*-labels.ts` / `*-format.ts` maps widened to
per-locale maps rather than being replaced).** The app is server-first on a small dependency set for
low-bandwidth users (`ADR-002`), the copy set is bounded, and a dependency-free seam keeps the
client bundle small and the change reviewable. If the surface or the language count grows, (b)
becomes the better fit.

### 13.2 The surface (what localizes)

- **Localizes:** the shared chrome (`experience/site-content.ts` nav labels, the sidebar), page
  headings, empty states, form labels, buttons, validation messages, and **system-authored**
  persisted notification/announcement copy (at render time).
- **Does not localize:** human-authored text (thread/reply bodies, the moderator `review_note`,
  admin announcement bodies), the HTTP error envelope, and the admin console (deferred — §4).

### 13.3 Resolved (recommended) decisions

1. **Mechanism — the minimal in-repo catalog (§13.1).** Recommended over a library; the choice is
   **confirmed before implementation**.
2. **`<html lang>` is locale-driven.** `app/layout.tsx` no longer hard-codes `"en"`; the document
   language follows the active locale so the Bangla face and assistive tech render correctly.
3. **Persisted system copy is resolved at render time, not rewritten.** The stored notification /
   announcement `title`/`body` rows are left intact; the recommended shape is that the producers
   emit a **key + params** and the inbox resolves it (§8, §9).
4. **Human-authored copy is explicitly out of scope** and rendered as authored (§3, §4).
5. **Formatting is locale-aware.** The `Intl.NumberFormat("en-US")` call becomes locale-parameterised
   (§5).
6. **No new endpoint** (§6).
7. **W3 is strictly last** and starts only after every other workstream has merged (§4.1).

### 13.4 Open questions (flagged, not asserted)

- **O1 — where the locale choice lives.** **Closed for the public surface; open only for `(staff)`.**
  The public archive resolves the locale from the **URL path** (`/en/…`, `/bn/…`), not from a cookie
  or header: `ADR-012` moved it into the path so the locale is part of the HTTP cache key and each
  language gets a crawlable, canonical URL with `hreflang` alternates. The cookie form of `getLocale()`
  survives only for the private, signed-in `(staff)` surfaces, where a request-scoped value never
  costs a cache. The original question — a cookie/header versus a persisted `member_preferences`
  column — therefore stays open **only** for the `(staff)` surfaces; no new endpoint is added either
  way (§6, §9).
- **O2 — catalog placement.** Co-locating the catalog with `experience/site-content.ts` versus a
  dedicated `localization` module is **undecided**; §8 documents the recommendation and the
  alternative.
- **O3 — the producer-keys change.** Whether the notification/announcement producers emit
  **stable keys + params** (clean, but touches every producer) or the render layer carries an
  **English→message mapping** (no producer change, but couples rendering to the stored English
  string) is **undecided**. This is a prime reason W3 is last (§4.1, §9).
- **O4 — the default locale and negotiation.** Whether the default is `en` or `bn`, and whether
  `Accept-Language` is honoured for a first-time visitor, is **undecided**; §4 excludes geo-routing.
- **O5 — admin-console and outbound-body localization.** Whether `/admin/**` and outbound
  email/SMS bodies localize is **undecided** and deferred (§4).
- **O6 — the exact English-string volume.** The survey measured 31 integration `*.test.tsx` files
  with roughly **230** sentence-like English string literals and **111** direct English-text queries
  (close to the working figure of ~271 assertions); the exact migration count is to be confirmed
  when the mechanism lands (§11).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; the confirmed mechanism from
§13.1 is implemented and its choice recorded; code is merged via PR; the unit and component tests
are added and **the integration suite is migrated off English-string assertions** (§11);
[system-overview.md](system-overview.md) (the root-layout locale behaviour and the localized
surface), [server-vs-client-components.md](server-vs-client-components.md) (the note that the client
island inventory is unchanged and the catalog stays server-side),
[module-boundaries.md](module-boundaries.md) (the placement of the catalog and `t()` and the absence
of a new edge), [data-models.md](data-models.md) (only if the locale is stored as a member
preference — the one column and its migration), and the [index](README.md) entry are updated; the
strict-last sequencing is respected (no start before the other workstreams merge); and the slice
status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

**Sequencing — W3 is last.** Do **not** begin until every other workstream (including W1.1 the
weekly-roundups digest and W2 the `ADR-008` scheduler) has merged and the member-facing copy has
frozen; a half-applied localization leaves the UI in mixed languages, so W3 is one coherent change,
not a piecemeal one (§4.1).

On acceptance, once the copy is frozen, the order is: **confirm the mechanism (§13.1)** and the
locale home (O1) → the catalog domain (`Locale`, `MessageKey`, the per-locale catalogs, the `t()`
helper, with exhaustive typing) → the shared chrome (`experience/site-content.ts` labels and the
sidebar) → `app/layout.tsx` `<html lang>` → the member-facing pages (`app/**`) → the islands and
lists (`src/modules/**/ui`) → the per-module `*-labels.ts` / `*-format.ts` maps → locale-aware
`Intl` formatting (`payment-format.ts`) → the persisted-copy rendering strategy for
notification/announcement `title`/`body` (O3) → the **test-suite migration** to locale-agnostic
assertions (§11) → docs update. Follow the documentation-updated-with-delivery rule the other
slices use ([notifications-slice.md](notifications-slice.md) §15,
[broadcast-center-slice.md](broadcast-center-slice.md) §15).
