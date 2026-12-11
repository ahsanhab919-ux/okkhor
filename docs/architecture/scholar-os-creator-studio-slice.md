# Scholar OS Creator Studio Slice

- Status: `Implemented` (`ADR-010` rollout step 5 — the second workspace screen ported into the shell)
- Related ADRs: `ADR-010` (Tailwind 4 Scoped Design Foundation), `ADR-002` (Server-First Rendering), `ADR-001` (Modular Monolith)
- Related slice notes: `scholar-os-shell-slice.md` (the chrome this screen renders inside), `scholar-os-analytics-slice.md` (the preceding screen, and the template for this one), `bangla-localization-slice.md` (the catalog + `t()` every label resolves through), `server-vs-client-components.md` (the client-island inventory this slice joins)
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [scholar-os-analytics-slice.md](scholar-os-analytics-slice.md)

## 1. Purpose

`scholar-os-shell-slice.md` ported the okhor-new Scholar OS chrome and gave the six workspace
screens real `/scholar-os/*` routes. `scholar-os-analytics-slice.md` replaced the first placeholder.
`ADR-010` rollout step 5 says the screens migrate "one by one".

This slice ports the **second** screen — the content creator studio (okhor-new
`ContentCreatorStudioScreen`) — into `app/(staff)/scholar-os/creator-studio`, re-split per `ADR-002`
into a server page and a client island. The goal is **visual parity**: the class strings, the seeded
manuscript, the seed attachments, and the pricing maths are carried over verbatim from the
prototype, so the screen renders identically to okhor-new. What changes is the plumbing, because the
prototype is a client-state SPA:

- **Copy.** The prototype's in-file literals become plain-string props resolved server-side at the
  composition root, so the message catalog never crosses the boundary (`ADR-002`).
- **Navigation.** `AppContext.navigate('repository')` becomes a `next/navigation` push onto the
  existing `/scholar-os/repository` route.
- **Toasts.** `AppContext.showToast` becomes the shell's chrome context — the seam
  `scholar-os-analytics-slice.md` §6 introduced — so the island raises its toasts without the layout
  threading callbacks through the server tree.
- **The member name.** `AppContext.user.name` (read by the live preview card footer) becomes a
  plain-string prop the page resolves from the request's session.
- **The cover image.** okhor-new's `SmartImage` pointed at a Vite-local asset (`IMAGES.quantum`) that
  does not exist in this repo; the port requests an illustrative cover from the IDE image endpoint
  instead, keeping the card's proportions and gradient overlay.

Everything in this document is `Implemented` as of the merge that carries it.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Problem is stated | The shell renders placeholders; `ADR-010` step 5 requires the screens to migrate one at a time. |
| Outcome is measurable | `/scholar-os/creator-studio` renders the okhor-new publish form (header, media source, bilingual metadata, assets, pricing, visibility, live preview) with working media toggle, tag/attachment add-and-remove, paid-downloads switch, and discard/publish routing; the gate is green. |
| Design is decided | `ADR-002` (server page + label-prop island) is `Accepted`; the visual source is the in-repo okhor-new reference. |
| Dependencies exist | The shell + chrome context (`scholar-os-shell-slice.md`, `scholar-os-analytics-slice.md`), the catalog + `t()`, the request-scoped session helper (`settings-session.ts`), and the existing `/scholar-os/repository` route. |
| Rollback is understood | The change replaces one placeholder page and is additive; reverting the branch restores the placeholder with no effect elsewhere. |

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A signed-in member opening the Content Studio sees the approved okhor-new publish form,
in their own locale, and can compose a bilingual research manuscript — choosing a native upload or a
stream link, editing both titles and the abstract, adding and removing taxonomy tags and
downloadable assets, toggling paid downloads and pricing, and picking a visibility level — with a
live preview card that reflects the form, all inside the shell.

Acceptance criteria:

1. `/scholar-os/creator-studio` renders the ported form inside the shell (the header with the
   Secure Vault / AES-256 badges, the media-source section, the bilingual metadata section, the
   downloadable-assets section, the pricing section, the visibility section, and the live preview
   card).
2. The media source toggles between a native dropzone and a stream-URL field.
3. Tags can be added (via the inline form) and removed; attachments can be added (with a paid flag)
   and removed; each add raises a shell toast.
4. The paid-downloads switch hides/shows the price field and flips the preview between a price and
   "Open Access"; the creator-net figure is `85%` of the price.
5. "Discard Draft" clears the titles/abstract, raises the discard toast, and routes to
   `/scholar-os/repository`; "Review & Finalize" warns when the English title is blank, otherwise
   routes to `/scholar-os/repository`.
6. The screen's copy renders in the active locale (English default, Bangla via the locale cookie),
   resolved server-side and passed to the island as plain strings.

## 4. Scope

**In scope**

- The ported screen: `src/modules/experience/ui/scholar-os/creator-studio-screen.tsx`.
- The composition root change: `app/(staff)/scholar-os/creator-studio/page.tsx` becomes a real server
  page, and `scholar-os-copy.ts` gains the `creatorStudioLabels(locale)` builder.
- The `shell.scholarOs.creatorStudio.*` copy in both catalogs (`messages/en/core.ts`,
  `messages/bn/core.ts`).
- The two new types in `scholar-os/types.ts` (`ScholarOsCreatorStudioVisibility`,
  `ScholarOsCreatorStudioLabels`).
- The client-inventory documentation row + paragraph, and this slice note.

### 4.1 Non-goals and deferred items

- **Publishing does not persist yet.** The prototype's `publishCreatorResearch(...)` was an
  in-memory `AppContext` action that appended the manuscript to the repository list. There is no
  `media`/`content` write path behind this form yet, so the port validates the title, raises the
  warning toast when it is blank, and routes to `/scholar-os/repository` on success **without**
  persisting. Wiring the form to a real creation flow is a separate, later slice.
- **The per-screen top search and sidebar overrides are dropped**, for the same reason as
  `scholar-os-analytics-slice.md` §4.1: the ported architecture has one shell for the whole subtree.
  (In this screen the prototype's sidebar overrides — `sidebarTitle="Okkhor Scholar"`,
  `sidebarSubtitle="Enterprise Creator"`, `sidebarIcon="terminal"` — already match the ported
  shell's global identity, so nothing visible is lost.)
- **The seeded content is mock data.** The titles, abstract, tags, and attachments are the
  prototype's constants. Wiring them to a draft store is a separate, later slice.
- **The preview cover is generated, not the prototype's asset.** `IMAGES.quantum` is a Vite-local
  path absent from this repo; the port uses `/api/ide/v1/text_to_image` with a fixed prompt so the
  card still shows a real image.
- **A live light theme is still deferred**, as `scholar-os-shell-slice.md` §4.1 and
  `settings-slice.md` §4 record.

## 5. Core Entities and Domain Changes

No domain, persistence, or API change. The slice adds **UI vocabulary only**, in
`src/modules/experience/ui/scholar-os/types.ts`:

- `ScholarOsCreatorStudioVisibility` — the archive visibility a creator picks (`Public`,
  `Subscriber`, `Private`; okhor-new `VaultPermissionLevel`).
- `ScholarOsCreatorStudioLabels` — the serializable copy the composition root hands the island. Its
  `…Template` fields (`metadata.removeTagTemplate`, `assets.paidLabelTemplate`,
  `assets.removeFileTemplate`, `preview.filesCountTemplate`, `toast.fileAttachedTemplate`,
  `toast.attachmentAddedTemplate`) carry a single `{…}` placeholder the island fills with live form
  values.

## 6. The Chrome Seam

This screen reuses the seam `scholar-os-analytics-slice.md` §6 introduced: the toast queue lives in
the shell island, which publishes `showToast` through `ScholarOsChromeProvider`, and a screen island
reads it with `useScholarOsChrome()`. No new seam is added; the four creator-studio toasts
(attachment info, attachment success, draft discarded, missing title warning) all route through it.

The island additionally uses `useRouter()` from `next/navigation` for its two repository
navigations, exactly as the Analytics island does for its `explore` jump.

## 7. API Contracts

No new endpoint. The screen is client-side chrome over prototype constants; the only side effects are
the two `router.push` navigations and the toast queue — no network call to the app. The one network
request the screen makes is the browser fetching the preview cover from
`/api/ide/v1/text_to_image` (an `ide`-host asset route, not an app API).

## 8. Authorization Model

Unchanged from the shell slice: the `/scholar-os/:path*` edge gate in `middleware.ts` and the server
gate in `app/(staff)/scholar-os/layout.tsx` (which redirects an anonymous visitor to
`/auth?next=%2Fscholar-os`). The Creator Studio page additionally resolves the member's display name
via the composition-root helper `app/settings-session.ts` (`getSettingsViewer()`), which reads the
access-token cookie server-side; the page is never reached without a viewer, so the name is always
available.

## 9. Module Placement and Dependencies

- **The screen** lives in `src/modules/experience/ui/scholar-os/**` — a `ui` slice of the existing
  `experience` module, respecting `ADR-001`.
- **The composition root** stays in `app/(staff)/scholar-os/**`: the page resolves the locale (and
  the viewer's display name) and builds `ScholarOsCreatorStudioLabels` via
  `creatorStudioLabels(locale)` in `scholar-os-copy.ts`, then hands the island plain strings
  (`ADR-002`).
- The island imports nothing server-only — no `node:*`, no repository, no catalog. It depends only on
  React, `next/navigation`, the chrome context, and the shared types.

## 10. Persistence and Migration

None. No table, no column, and no migration.

## 11. What This Does Not Trigger

- No new module, table, endpoint, or background job.
- No change to the shell, to the other four screen placeholders, or to any legacy route.
- No change to the i18n mechanism or to any data-fetching contract.

## 12. Testing Plan (`§7.3`)

A new integration test, `tests/integration/scholar-os-creator-studio.test.tsx`, renders the real page
inside the real shell (the way the route group composes it) and covers:

1. the form renders its copy, the seeded manuscript file name, and the viewer's name (which appears in
   both the shell chrome and the preview footer);
2. choosing "YouTube Link" swaps the dropzone for the stream-URL field;
3. the paid-downloads switch flips the live preview to "Open Access";
4. "Discard Draft" raises the discard toast and pushes `/scholar-os/repository`;
5. submitting with a blank title raises the warning toast and does **not** navigate.

The full gate (the Definition of Done):

- `npm run typecheck` — exit 0.
- `npm run lint` — 0 errors (the pre-existing migration `camelcase` warnings are unchanged).
- `npm test` — all files pass, including the 5 new Creator Studio tests.
- `npm run build` — exit 0; `/scholar-os/creator-studio` renders the ported screen.

## 13. Risks and Mitigations

- **The chrome context must be provided or the screen throws.** `useScholarOsChrome()` throws when it
  is used outside `ScholarOsShell`. Mitigation: the shell always provides it around the page slot, and
  the integration test renders the page through the shell, so a missing provider fails the test rather
  than shipping.
- **The viewer name renders in two places.** `getByText` matches both the shell chrome and the preview
  footer; the test asserts a count instead of an exact match.
- **Publishing is a no-op write.** The form routes to the repository without persisting (§4.1);
  Mitigation: the behaviour is documented here and the button only validates + routes, so nothing
  silently claims a save.
- **Copy drift from the prototype.** The labels must stay in okhor-new's voice. Mitigation: the
  English values are taken verbatim from the prototype's screen literals.
- **i18n exhaustiveness.** `MessageKey` is derived from the English catalog and the Bangla catalog is
  a `Record<MessageKey, string>`, so a missing key on either side is a compile error. Mitigation: all
  56 new `shell.scholarOs.creatorStudio.*` keys were added to both catalogs in the same change.

## 14. Definition of Done (`§7.3`)

- [x] Code is merged (feature branch → `development` → `main`).
- [x] Tests are updated (`tests/integration/scholar-os-creator-studio.test.tsx`, 5 tests; the full
      suite passes).
- [x] Required docs are updated (this note; the `server-vs-client-components.md` inventory; the
      architecture index).
- [x] Observability is adequate (no new runtime path; the screen is read-only chrome over mock data).
- [x] Rollout and rollback are understood (replaces one placeholder page; revert restores it).
- [x] No critical open review concerns remain.

## 15. Recommended Implementation Order

1. Add the two Creator Studio types to `scholar-os/types.ts` and the `shell.scholarOs.creatorStudio.*`
   keys to both catalogs (the English catalog derives `MessageKey`).
2. Port the screen (`creator-studio-screen.tsx`) with verbatim class strings and seeded content,
   reusing the chrome seam and `useRouter()`.
3. Add the barrel exports.
4. Add `creatorStudioLabels(locale)` to `scholar-os-copy.ts`; replace the placeholder page with the
   real server page (resolving the viewer's display name).
5. Add the integration test.
6. Update the client-inventory doc and the architecture index.
7. Run the gate, then ship `feature → development → main`.

**Next:** port the remaining four in-shell screens one at a time — `repository`, `revenue`, `wallet`,
`permissions` — each re-split per `ADR-002` and each replacing its placeholder, followed by the
non-shell okhor-new screens (`LandingScreen` et al.).
