# Disney+ surfaces, Netflix flow — design

Status: draft for review
Date: 2026-12-16

## 1. Goal

Repaint the okkhor authentication, onboarding and account surfaces with Disney+'s colour and CSS
language, while keeping the user experience and flow Netflix-shaped, and keeping the okkhor landing
page exactly as it is today.

Three directives, from the user:

1. **Colour and CSS → Disney+ exact reference.**
2. **User experience and flow → Netflix** (referenced through Mobbin).
3. **Button shape and UI reference → Netflix.**

Plus: **keep the current okkhor landing page**; every other page takes Disney+ CSS.

Approved scope decisions:

- Reach: the **token layer plus the auth and account surfaces**. The archive reading surfaces
  (home / episode / library) are deliberately out of scope for this change.
- Primary action on dark surfaces: **white fill with black text**.
- Post-signup onboarding: **include the profile setup step**.

## 2. What was actually observed

Everything below is recorded evidence, not recollection. Sources: Disney+'s own stylesheets, the
Disney+ web app on Mobbin (screens and flows), and a live Chrome walk of Netflix.

### 2.1 Disney+ exact values (from their CSS)

`www.disneyplus.com` is IP region-blocked from this environment (`/welcome/unavailable`), but the
origin still served its stylesheets, so the palette below was extracted by frequency from the
Disney+ CSS itself.

| Role | Value | Note |
| --- | --- | --- |
| Page background | `#040714` | 23 uses; also `--background-override` on `:root` |
| Elevated card surface | `#1a1d29` | |
| Border / outline | `#31343e` | 15 uses |
| Primary text | `#f9f9f9` | 34 uses — the most frequent token in the sheet |
| Secondary text | `#c0c0c0` | |
| Accent blue | `#0072d2`, `#0682f0` | observed |
| Accent cyan | `#02d6e8` | |
| Dominant radius | `4px` | 18 uses, the single most common radius |

Provenance caveat: these come from Disney+'s **marketing** origin (`nexus-marketing-disney`), which
is what was reachable. `#0063E5`, often quoted as the Disney+ in-app CTA blue, **did not appear** in
the fetched CSS and is therefore *not* treated as an extracted value. The Mobbin screens below
independently confirm the same palette (dark navy field, `#1a1d29` cards, `#31343e` hairlines,
white headings, grey helper text), so the values are corroborated across two sources.

### 2.2 Disney+ product surfaces (Mobbin, Disney+ web)

The Disney+ **product** surfaces are dark-first and consistent:

| Screen | Structure | Reference |
| --- | --- | --- |
| Choose your plan | Dark navy; 2-up plan cards on `#1a1d29`; selected card gets a **light border + soft glow**; price is the largest element; check-marked feature list; **one full-width white `CONTINUE` button below the grid** | [plan](https://mobbin.com/screens/e5cb61fb-6095-43c6-a92b-c8ddc0e46d7d) |
| Start streaming today | `STEP 1 OF 1` marker; a **selected-plan summary box** (name / price / features / "Cancel at any time…"); a **two-box term toggle** (`Monthly` selected / `Annual`) with a **green "Save about 20%" chip**; payment tabs with a blue underline; boxed inputs with a small uppercase label above; full-width CTA | [checkout](https://mobbin.com/screens/b6b794bd-06c4-4e1e-bfb8-d19c79207484) |
| Welcome to Disney+ | Dark; centered wordmark, heading, helper, **one white full-width `Start Streaming` button** | [welcome](https://mobbin.com/flows/0220af68-e5fa-48ad-bb98-a9a2700b8091) |
| Access the full catalogue | `Set your content rating to R21` — **two-column step**: heading + bullets left over a **stacked primary/secondary pair** (`FULL CATALOGUE` white, `NOT NOW` grey), circular avatar right | [onboarding flow](https://mobbin.com/flows/0220af68-e5fa-48ad-bb98-a9a2700b8091) |
| Who's watching? / Edit profiles | Dark; centered heading + helper; a row of **circular avatars** plus an `Add profile` tile; `EDIT PROFILES` top-right | [edit profiles](https://mobbin.com/screens/62aa0a0b-5c7c-47f9-ab74-15de7966b1a2) |
| Edit profile | **Two-column**: form field + a **section-label bar** (`Playback and language settings`, `Parental Controls`) + rows with label-left / control-right, **iOS-style toggles (on = blue)** and **chevron rows**; circular avatar right; a bottom-center **"✓ Updated" pill toast**; `DONE` button top-right | [edit profile](https://mobbin.com/screens/645533dc-5a2d-47ff-afe7-445c416a829c) |
| Manage Your Account / Change your plan | Centered column; **section labels** on a subtle bar (`Your Plans & Billing`); subscription rows with chevrons; wider surface puts actions **bottom-right** (`Back` + `Review changes`) | [manage account flow](https://mobbin.com/flows/de4d0b86-9622-4da9-962d-b0d1d1a984b5) |
| Home / Movies / Watchlist | Dark `#040714`; icon nav + centered segmented pill; hero carousel; poster rails; **filter chips** (selected = white pill with dark text); centered page headings | [home](https://mobbin.com/screens/a293f37f-86c9-48e7-8b1f-ad115948c119) |
| Marketing landing | Poster wall on a dark gradient; **cyan gradient pills** (`DISNEY+ ANNUAL` / `DISNEY+ MONTHLY`); outlined `LOG IN` | [landing](https://mobbin.com/screens/82a3c58f-34a9-41c4-b7d0-7075f0b99e55) |

Two structural findings matter most:

- **The Disney+ product CTA is a solid white fill with black text, 4px radius** (`CONTINUE`,
  `Start Streaming`, `FULL CATALOGUE`, `SAVE`, `DONE`). This is exactly the approved decision, and it
  is the same lever the Netflix shape moves.
- **Disney+ uses the Netflix two-column step layout on its own onboarding steps** — heading and
  helper on the left, the control on the right — so "flow from Netflix, CSS from Disney+" do not
  fight each other here; both references already share the grammar.

### 2.3 Disney+ runs two design systems — the one decision this creates

Disney+ ships **two** distinct looks, and they are not interchangeable:

- **(A) The Disney+ product system** — the dark navy surfaces above. White-fill CTA on dark, cyan
  accents, 4px radius.
- **(B) The MyDisney identity system** — used for sign-in and account creation across the whole Walt
  Disney family (Disney+, ESPN, Hulu, Marvel…). A **white card on a teal→blue gradient**, a
  **fully-rounded black pill CTA with white text**, blue links, larger card radius:
  [enter your password](https://mobbin.com/screens/d5ed0b60-d921-4c83-a403-e7c3b4ce1660),
  [create an account](https://mobbin.com/screens/f8da7299-050e-4228-b5af-eceea81597e9).

**Recommendation (see §7): adopt system (A).** (A) is the Disney+ *brand* surface; (B) is a partner
identity provider that happens to sit in front of it. (A) is also what realises the user's approved
"white fill + black text" primary, and it is consistent with okkhor's existing dark immersive stack
and the landing page the user wants kept. (B) is recorded as the observed alternative, not adopted.

### 2.4 Netflix flow and button shape

Observed live and confirmed on Mobbin (the "Netflix — Onboarding" flow, 11 screens). Netflix's real
onboarding is longer than the credential funnel alone:

| Order | Screen | Structure |
| --- | --- | --- |
| 1 | Landing | dark, email field + red `Get Started` |
| 2 | "Check your inbox" | `Step 1 of 3`, white, red primary, grey secondary |
| 3 | "Verify your email" | `Step 2 of 4`, white, grey `Skip` |
| 4 | "Create a password" | `STEP 1 OF 4`, white, two fields, red `Next` |
| 5 | "Choose your plan." | `STEP 3 OF 4`, white, green success banner, red `Next` |
| 6 | "Enter your code" | white, OTP, red primary, blue tertiary links |
| 7 | "Welcome to Netflix!" | white, recovery phone, red `Next` |
| 8 | "Who will be watching Netflix?" | `Step 2 of 6`, **two-column** |
| 9 | "Which languages…" | `Step 5 of 6`, two-column checkbox grid |
| 10 | "…select 3 you like." | `Step 6 of 6`, two-column poster grid |
| 11 | Home | |

The reusable structural grammar: a numbered `Step X of Y` marker, a **two-column step layout**
(heading and helper text in the left column, the control in the right), one saturated primary, a
neutral secondary beside it, tertiary actions as plain links, a green banner for a verified state,
and a **4px button radius with a solid fill** — no gradient.

## 3. Design

### 3.1 Token layer — the load-bearing change

The insight that makes this small: `PrimaryAction` already renders `bg-primary text-on-primary`. So
the Disney+ CTA signature falls out of the **token values alone** — no component edit is needed to
get a white button with black text.

`.dark` becomes the Disney+ surface:

| Token | Value |
| --- | --- |
| `--okkhor-surface` | `#040714` |
| `--okkhor-surface-lowest` | `#040714` |
| `--okkhor-surface-low` | `#0b0c0f` |
| `--okkhor-surface-container` | `#1a1d29` |
| `--okkhor-surface-high` | `#1d1f2b` |
| `--okkhor-surface-highest` | `#31343e` |
| `--okkhor-surface-bright` | `#31343e` |
| `--okkhor-on-surface` | `#f9f9f9` |
| `--okkhor-on-surface-variant` | `#c0c0c0` |
| `--okkhor-outline` | `#c0c0c0` |
| `--okkhor-outline-variant` | `#31343e` |
| **`--okkhor-primary`** | **`#f9f9f9`** |
| **`--okkhor-on-primary`** | **`#0b0c0f`** |
| `--okkhor-primary-container` | `#e5e5e5` |

`--okkhor-primary` becoming white is what produces Disney+'s white-on-dark CTA through the existing
`bg-primary` class. `--okkhor-secondary-container` carries the accent blue (`#0072d2`) for selected
and linked states — this is what the Disney+ toggles, the selected chip and the blue links use.

The light theme keeps a blue primary (Disney+'s marketing CTA blue family), so a light surface is
still coherent: `:root --okkhor-primary` moves to the Disney+ accent blue.

Per the accessibility primitive already in `theme.css`, `.high-contrast` and the
`[data-okkhor-a11y="screen-reader"]` overrides must be re-checked against the new ramp — the old
values were tuned for the periwinkle primary and will not all still hold contrast.

### 3.2 Button shape — Netflix

Netflix's shape is a 4px radius with a solid fill. Two edits:

- `primitives/action.tsx`: `rounded-lg` → `rounded` on both `PRIMARY_CLASS` and every
  `SECONDARY_CLASS` variant.
- `credential-auth-panel.tsx`: `PRIMARY_BUTTON_CLASSES` currently layers
  `bg-gradient-to-br from-primary to-primary-container`; that gradient is dropped for a solid
  `bg-primary` so it matches the Netflix shape rather than fighting it. `SECONDARY_BUTTON_CLASSES`
  and the term-toggle chips move to the same 4px radius.

The plan-grid header gradient (`TIER_GRADIENT`, Netflix's radial blue→violet→red family) is
**replaced**, not kept: the plan grid is a Disney+ surface, so its cards take the Disney+ card
treatment in §3.5. The constant becomes unused and is removed rather than left as dead code.

### 3.3 Canvas — stop the surfaces escaping the token layer

There are **two** canvases, and both currently escape the token layer:

- `auth-canvas.tsx` — the funnel frame. It hard-codes `bg-black` and re-declares
  `--okkhor-primary: #3b82f6` on its own root. That re-declaration is the *only* reason the funnel
  would not read as Disney+. It is dropped, so the canvas inherits the Disney+ dark tokens from
  `app/theme.css`. The design note in that file is rewritten to say the palette now comes from the
  token layer.
- `ImmersiveSurface` (`primitives/surface-canvas.tsx`) — the shared frame behind the landing page,
  the reading surfaces (home / episode / library / player), the account surfaces and onboarding. It
  carries `IMMERSIVE_PRIMARY_OVERRIDES` (`--okkhor-primary: #3b82f6`) and paints `bg-black`.

That second pin is why the token change alone does **not** reach the account or onboarding
surfaces, and it cannot simply be deleted: the landing page (kept exactly as it is) and the reading
surfaces both rely on it. So `ImmersiveSurface` gains an **opt-in palette**:

- `palette="immersive"` (the default) — unchanged: `bg-black` plus the pinned Netflix blue. The
  landing page and every reading surface render exactly as they do today, with no test churn.
- `palette="product"` — paints the Disney+ field (`bg-surface`, `#040714`) and carries **no** local
  override, so the surface inherits the Disney+ tokens.

The account surfaces and onboarding opt into `"product"`. This is recorded as decision 4 in §7.

`AuthBackdrop` stays only where it belongs: the `/auth` sign-in wall and the marketing landing
hero (which is kept exactly as it is). The **account hub does not reuse it** — every `/account`
surface (Overview, Membership, Plan & billing, Welcome) renders the flat `palette="product"`
field with the modest `dense` `HeroFrame` the Devices/Security tabs already use. Neither
Netflix's nor Disney+'s account screens carry background artwork, so reusing the landing cover
wall on a utility page read as a defect; the account hub is one flat Disney+ dark field.

The token set also gains a **`--okkhor-success`** role (dark `#46d369`, light `#15803d`) mapped to
`--color-success`, so §3.4's success banner is a token rather than a hard-coded green.

### 3.4 Flow — Netflix structure, already largely present

The funnel is already a numbered three-stage machine (`reassure` → `planGrid` → `account`) inside
`credential-auth-panel.tsx`, which maps closely onto Netflix's regform. The changes are structural
rather than a rewrite:

- Adopt Netflix's **two-column step layout** on wide viewports for the step marker, heading and
  helper text, with the control in the second column. Today the heading is centred above a
  phone-width column. This is now doubly grounded: Netflix's "Who will be watching" step and
  Disney+'s "Access the full catalogue" step are both two-column.
- `StatusAlert` already covers Netflix's inline-warning role. Add Netflix's **green success banner**
  as a success tone for the verified state (it exists as `tone="success"`, so this is a colour
  change plus a call site, not a new component).

### 3.5 Component decisions taken from the Disney+ screens

These are the specific, evidenced moves for the surfaces in scope. Each is a small restyle of an
element okkhor already renders, not a new component:

- **Plan grid** (`planGrid` stage). Adopt the Disney+ treatment: dark `#1a1d29` cards, a `1px`
  `#31343e` hairline, price as the largest element, a blue check list, and a **selected state of a
  light border with a soft glow** (replacing the current gradient-head selection cue). Move the
  confirming action to **one full-width white `CONTINUE` below the grid**, as Disney+ does, instead
  of a per-card emphasis. The three okkhor tiers stay three; Disney+ shows two only because it has
  two plans.
- **Term toggle** (`monthly` / `quarterly` / `annual`). Restyle from chips to Disney+'s **two
  side-by-side boxes** with the selected box carrying the light border. The green "Save about …"
  chip is **deferred**: it needs new copy in both catalogs, and the coupons are not guaranteed to be
  a flat percentage, so a hard-coded claim would be wrong. The box treatment lands now.
- **Selected-plan summary** (`account` stage). okkhor already renders a "YOUR PLAN" card with
  `selectedPlan.name · price` + `changePlan`; restyle it to Disney+'s **summary box** (name, price,
  a one-line feature summary, "Cancel at any time…" note).
- **Inputs**. Disney+ uses **boxed inputs** — a small uppercase label above a bordered field — not
  Material floating labels. Recommendation: keep okkhor's existing floating-label inputs (they
  already pass a11y and are a much smaller diff) but bring their border, fill and radius onto the
  Disney+ ramp (`#31343e` border, `#1a1d29` fill, 4px radius). Flagged in §7 as the one place where
  the "exact" reference is deliberately not taken verbatim.
- **Account surfaces** (`/account/overview`, `/account/membership`, `/account/plan`,
  `/account/welcome`). These opt into the **`palette="product"`** canvas (§3.3) so the Disney+ field
  and the white-fill CTA reach them. The **component-level** restyle Disney+ would suggest —
  section-label bars, chevron rows, iOS-style toggles, the bottom-center "✓ Updated" pill toast — is
  **deferred to a follow-up plan**, because it is a larger, independent piece of work and the palette
  opt-in is what the reach decision asked for.
- **Filter chips / segmented control** (where the surface has one). Selected chip = **white pill with
  dark text**, matching Disney+'s Movies filter row.

### 3.6 Profile setup step — already exists, restyled two-column

`/onboarding?step=language|profile|taste` already ships, including a `ProfileStep` that reuses
`ProfileDetailsForm` and the real `PATCH /api/auth/profile` write path, and a `TasteStep`. The user
asked for the profile setup screen; the finding is that **it is already built**.

The Disney+ analogue is the **Edit Profile** screen, which is **two-column with a circular avatar
preview on the right**. So this change restyles okkhor's profile step into that two-column shape —
form left, avatar preview right — using the existing `display_name` write path, and carries the new
tokens and button shape through. It does **not** add a screen, a profiles table, or a migration.

The `language` step stays a step (Netflix-shaped, and the flow directive is Netflix) even though
Disney+ folds language into the profile editor as a dropdown — the flow comes from Netflix, the look
from Disney+.

The onboarding surface opts into `palette="product"` (§3.3), so the whole sequence — not only the
profile step — reads on the Disney+ field.

## 4. Scope

In scope:

- `app/theme.css` (token values, plus the new `--okkhor-success` role).
- `src/modules/experience/ui/consumer/primitives/action.tsx` (button shape).
- `src/modules/experience/ui/consumer/primitives/surface-canvas.tsx` (the `palette` opt-in).
- `src/modules/identity/ui/auth-canvas.tsx` (drop the local override).
- `src/modules/identity/ui/credential-auth-panel.tsx` (button shape, plan grid, term toggle, summary
  box, two-column step layout, success banner).
- `src/modules/experience/ui/consumer/onboarding/onboarding-screens.tsx` (two-column profile step,
  `palette="product"`).
- The account screens (`account-overview-screen.tsx`, `account-membership-screen.tsx`,
  `account-plan-screen.tsx`, `account-welcome-screen.tsx`) — the `palette="product"` opt-in.
- `app/(staff)/auth/page.tsx` (mode-aware document title — a real gap found during the audit: the
  signup surface currently titles itself "Sign In | Okkhor").

Out of scope: the archive reading surfaces (home / episode / library), the **landing page** (kept
exactly as it is, per the user), the **component-level** account restyle (section bars, toggles,
chevrons, toast — deferred), the green "Save about …" term chip (deferred, needs new copy), any new
database table, and the language and taste steps beyond inheriting tokens.

## 5. Constraints to respect

- **i18n parity.** Any new copy needs both `en` and `bn` catalogs; a missing Bangla key is a build
  error by design.
- **ADR-002.** Client islands receive strings as plain props; the catalog never crosses the client
  boundary.
- **One `PrimaryAction` per screen.** The existing design contract is unchanged.
- **No migration** is authorised for this change, and none is needed.
- **The tree must stay green**: `lint`, `typecheck`, `test`, `docs:check`.

## 6. Verification

1. Green gate locally: `npm run lint`, `npm run typecheck`, `npm test`, `npm run docs:check`.
2. Live walk on `qa.okkhor.io` with Chrome DevTools, screen by screen, on both `/en` and `/bn`:
   landing (must be unchanged) → `/auth?mode=signup` → plan grid → account step → `/onboarding`
   profile step → `/account/profile`.
3. Capture computed styles per screen to confirm `--okkhor-primary` resolves to the Disney+ white
   and that the primary button reports a 4px radius.
4. Contrast check on the new ramp, including `.high-contrast` and the screen-reader variant.

## 7. Decisions resolved

The user asked me to proceed on my recommendation, so the previously-open items are decided here.
Each is stated plainly so it can be overridden in review:

1. **Which Disney+ system: (A) dark product or (B) MyDisney white card? → (A).** The account
   surfaces, the auth funnel and the onboarding sequence all render on the **Disney+ dark canvas**
   (`#040714`), consistent with the landing page and true to "colour and CSS from Disney+". The
   MyDisney white-card/black-pill look is *not* adopted; it is a partner identity provider, and it
   would contradict the approved white-fill-on-dark primary. The light theme is retained only for
   members who explicitly choose it.
2. **Inputs: Disney+ boxed vs okkhor floating labels? → keep floating labels**, restyled onto the
   Disney+ ramp. This is the one place the reference is not taken verbatim, because swapping the
   input pattern is the largest and riskiest diff in an otherwise small change, and the current
   inputs already pass accessibility.
3. **Landing page: unchanged.** The Disney+ marketing landing (cyan gradient pills, poster wall) is
   explicitly **not** applied; the okkhor landing page is kept as the user asked.
4. **How the change reaches the account and onboarding surfaces: an opt-in palette on
   `ImmersiveSurface`.** Those surfaces sit inside the shared canvas that pins the primary to the
   Netflix blue, so the token change alone would not reach them — and the pin cannot be deleted
   without also changing the landing page and the reading surfaces. `ImmersiveSurface` therefore
   gains `palette="immersive"` (default, today's exact look) and `palette="product"` (Disney+ field,
   inherited tokens); the account screens and onboarding opt into `"product"`. Chosen by the user
   over deferring the account surfaces or repainting every immersive page.

## 8. Provenance

- Disney+ token values: extracted from Disney+'s live stylesheets via Chrome DevTools.
- Disney+ screens and flows: Mobbin, Disney+ web (plan, checkout, welcome, access-the-catalogue,
  who's-watching, edit-profile, manage-account, home/movies/watchlist, marketing landing).
- Netflix flow and button shape: live Chrome walk plus the Mobbin "Netflix — Onboarding" flow.
- Okkhor current state: `auth-canvas.tsx`, `credential-auth-panel.tsx`, `action.tsx`,
  `onboarding-screens.tsx`, `app/theme.css`.
