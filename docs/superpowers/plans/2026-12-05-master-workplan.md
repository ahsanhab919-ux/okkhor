# Okkhor — Master Workplan

**Date:** 2026-12-05
**Branch:** `development` → `main` (via CI + CD)
**Status:** Approved and executed. WP-0, WP-A, WP-B (part 1), WP-C, WP-D, WP-E, and WP-G are **done**;
WP-B part 2 is resolved by **D2** (sting overlay only); **WP-F** is deferred (time-gated on live traffic);
**Launch L2–L4** is business-gated (the user owns merchant KYC).
**Guiding skill:** `brainstorming` (design/workplan approved before code)
**Sources reconciled:** the 2026-12-05 full-project audit (§1 done / §2 attention A1–A14 / §3 ranked),
[ROADMAP.md](../../ROADMAP.md), [2026-12-05-auth-reset-ux-design.md](../specs/2026-12-05-auth-reset-ux-design.md),
[2026-12-05-account-identity-hub-design.md](../specs/2026-12-05-account-identity-hub-design.md),
[2026-12-04-route-role-audit.md](../../reports/2026-12-04-route-role-audit.md), and the codebase.

This document sequences the ranked workstreams from the audit into ordered waves, states each
workstream's scope, evidence, dependency, and exit gate, and records the decisions still owed. It is
the *forward plan*; per-workstream task detail is produced by the writing-plans skill once the
relevant decision gates are locked.

---

## 0. Bootstrap admin — email-first (finding recorded, premise corrected)

**User instruction:** *"for bootstrap admin we will use email instead of phone."*

**Verified finding — already implemented.** `scripts/bootstrap-admin.ts` is already email-first:

- `BOOTSTRAP_ADMIN_EMAIL` is **required** (throws if missing/invalid).
- `BOOTSTRAP_ADMIN_PHONE` is **optional** — `const phoneNumber = rawPhone === "" ? undefined : normalizeBangladeshPhone(rawPhone)`.
- The email is the account identifier because `migrations/20261204120000_identity_email_first.cjs`
  made `auth_users.email` `NOT NULL` + unique and `phone_number` optional (partial unique index).

**Consequence:** the ROADMAP's premise that an empty `BOOTSTRAP_ADMIN_PHONE` blocks the first admin
(and audit **A2**'s phone half) is **stale**. No code change is required. The only actionable work is
doc truth (WP-0).

---

## 1. How to read this workplan

- **Ordering principle:** highest *user-visible / business* value first, cheapest first within a tier,
  and never start a workstream whose decision gate is unresolved.
- **Two decision gates remain open** (WP-B part 2 and WP-C). Each workstream lists whether it is gated.
- **Effort** uses the audit's scale: XS / S / M / L.
- **Nothing here is implemented yet.** Each workstream becomes a writing-plans artifact, then a
  wave-executor run, after approval.

---

## 2. Workstreams

### WP-0 — Truth fixes (docs + env) · XS · **done**

Status: **`Implemented`** — committed as `bcc498d docs(truth): align ROADMAP, audit, and env with
email-first bootstrap`. ROADMAP L3/L4 reworded email-first, `.env.example` comments set (email required,
phone optional), and the stale audit findings corrected.

Align the documentation with what the code already does, so the audit's stale findings stop
propagating.

| Item | Change | Evidence |
|---|---|---|
| 0.1 | ROADMAP **L3** reworded: bootstrap admin is **email-first**; set `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD` (phone optional). Remove "the only remaining prod secret gap = `BOOTSTRAP_ADMIN_PHONE`". | `scripts/bootstrap-admin.ts` |
| 0.2 | ROADMAP **L4** dependency `L3` retained (the bootstrap *step*), but its blocker text updated. | §3 above |
| 0.3 | `.env.example` comment: `BOOTSTRAP_ADMIN_EMAIL` = required identifier; `BOOTSTRAP_ADMIN_PHONE` = optional contact. | `.env.example` L94–96 |
| 0.4 | Correct audit **A2** (phone half) and the two `security-audit-report.md` findings already fixed (root admin layout exists; `middleware.ts` L212 role-checks). | `app/admin/layout.tsx`, `middleware.ts` L206–214 |

**Exit gate:** ROADMAP and audit artifacts describe the shipped behaviour; no code changed.

---

### WP-A — Reset / sign-in UX + shared `CodeInput` · S–M · **done**

Status: **`Implemented`** — committed as `bda775a feat(identity): rebuild password reset as a 3-screen
wizard with shared CodeInput`. The reset is a 3-screen wizard (Identify → Verify → Renew → Done), the
shared `CodeInput` ([code-input.tsx](../../../src/modules/identity/ui/code-input.tsx)) is adopted by the
reset / verification / step-up panels, dev prefill + the `resetTokenPreview` echo are gone, and the dead
`rememberSession` control is removed.

**Fixes:** audit **A3** (highest user-visible credibility defect) and **A10**-adjacent a11y.
**Design:** approved — [2026-12-05-auth-reset-ux-design.md §4–6](../specs/2026-12-05-auth-reset-ux-design.md).

**Scope**
1. Reset becomes an in-place **3-screen wizard** (Identify → Verify → Renew → Done) with one primary
   CTA per screen, back navigation, and neutral account-enumeration-safe copy.
2. New shared **`CodeInput`** component (`src/modules/identity/ui/code-input.tsx`) adopted by reset,
   `email-verification-panel.tsx`, and `step-up-panel.tsx`; never auto-submits.
3. Remove dev prefill and the `resetTokenPreview` echo (design D3).
4. Success is a terminal **Done** panel; new password never pre-filled into login (D4).
5. Per-field inline errors + one `role="alert"` summary (D5).
6. Remove the dead `rememberSession` control (D6); registration routes to `/auth/verify` (D7).

**Evidence:** `credential-auth-panel.tsx` L117–123, L244, L269–270, L539–604; three hand-rolled code
inputs; `rememberSession` never sent to `login()`.

**Exit gate:** design §10 test plan green (`tests/integration/auth-reset-panel.test.tsx`, `CodeInput`
unit); `npm run typecheck && npm run lint && npm test && npm run build` green.

---

### WP-B — Sonic sting + loader + sign→Watch transition · M · **done (part 1; part 2 resolved by D2)**

Status: **`Implemented`** — part 1 committed as `a170c20 feat(auth): play a brand sting after sign-in
with a member sound preference` (the `BrandSignInSting` overlay +
`migrations/20261205190000_add_member_brand_sound.cjs` + the settings toggle). **Part 2** is gated by
**D2**, whose approved resolution is the design's **D8** choice — *keep the destination and play the sting
overlay only*; the global sign→`/archive` redirect is an optional follow-on and is **not** required, so
part 2 is closed by decision rather than by code.

**Fixes:** audit **A4**. **Assets already shipped** (`public/audio/okkhor-sonic-logo.*`,
`public/brand/*.svg`) — currently unreferenced.

**Part 1 — the sign-in sting (design approved, not gated).**
Per [design §7](../specs/2026-12-05-auth-reset-ux-design.md):
- New `BrandSignInSting` client component mounted once in `app/(okhor)/layout.tsx`; plays as a
  full-viewport overlay after a completed authentication via `markSignInSting()` (event +
  `sessionStorage` fallback).
- New `brandSound` member preference — **migration `20261205140000_add_member_brand_sound.cjs`
  (not yet created)**, threaded through the settings schema/service/repository + a Settings toggle,
  mirrored to `localStorage['okkhor_brand_sound']`.
- Gating contract: `prefers-reduced-motion` ⇒ visual-only; `brandSound=false` ⇒ silent; rejected
  `play()` swallowed; always dismissible; never load-bearing.

**Part 2 — loader + sign→Watch transition (gated by **D2**).**
- A brand **loader** (using `okkhor-loader.svg`) that makes the sting a real *transition* rather than
  a decorative flash.
- Post-sign-in **destination** decision: (a) route every completed sign-in to `/archive` ("Watch")
  globally, or (b) keep the destination as-is and only play the sting overlay (the design's current
  D8 choice).

**Exit gate:** §10 brand-sting tests (reduced-motion / `brandSound=false` / rejected-play paths);
migration applies + rolls back; settings round-trip test.

---

### WP-C — Admin-login hardening · M–L · **done**

Status: **`Implemented`** — the dedicated `/auth/admin` entry shipped (commits `953810d` … `3b1d885`,
closing with `3b1d885 docs(identity): document the admin-auth slice`). **D1** resolved as recommended:
a **dedicated route + TOTP**. Admins get an RFC 6238 authenticator factor, single-use recovery codes, and
an `auth_admin_audit` trail; the member email/SMS step-up path is unchanged.
See [admin-signin-hardening.md](2026-12-05-admin-signin-hardening.md).

**Fixes:** audit **A5**. Security-led.
**Scope:** dedicated admin sign-in entry; **TOTP / authenticator** second factor; **recovery codes**;
admin sign-in **audit trail**. Today the second factor is email/SMS only
(`auth-service.ts` L581–596; admins always step-up).

**D1 decision** — dedicated admin route + TOTP, or harden the existing `/auth`? (recommendation in §3).

**Blocked by:** WP-A (shared `CodeInput` / auth UX primitives land first) and D1.
**Exit gate:** TOTP enrolment + verification + recovery-code flow tested; admin authn events written
to the audit trail; no regression in the member journey.

---

### Launch L2 → L3 → L4 — critical path · S–M + KYC wait · **business-gated (user)**

**Fixes:** audit **A1, A2 (email form), A14**. Turns a green codebase into a live paid product.

| Step | Action | Owner | Gate |
|---|---|---|---|
| **L2** | Live bKash credentials (`BKASH_*`) — merchant KYC is the long pole | user | live checkout takes money end-to-end |
| **L3** | Set `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD` (**email-first**, phone optional) | user | `npm run db:bootstrap-admin` creates the first admin |
| **L4** | Apply pending migrations to PRD → bootstrap admin → deploy → tag `v0.1.0` | deployment-engineer | production serves the phase-one paid journey; `v0.1.0` released |

**PRD is currently 3–4 migrations behind QA** (`20261205120000`, `20261205160000`, `20261205170000`,
plus `20261205180000` once committed) — applied to PRD as part of L4.

**Blocked by:** merchant KYC (L2) — not an engineering blocker.

---

### WP-D — Player / Archive truthfulness + scale · L · **done**

**Fixes:** audit **A6, A7, A9, A10**. Status: **`Implemented`** — see
[watch-catalog-slice.md](../../architecture/watch-catalog-slice.md).

- **A9 decision (recorded):** `/content` is now a `permanentRedirect("/archive")` that forwards `tag`
  and `cursor`; every internal list link was repointed to `/archive`. `/content/[id]` item-detail
  routes and the `/admin*/content` routes are **not** catalogue surfaces and were deliberately kept.

- **A6 truthfulness:** remove synthetic rails from `watch-screen.tsx` L211–213 (`index%4` / `first 6`
  / `index%7`) and the hash-assigned discipline/category/difficulty (L187–189); drive rails from real
  catalogue attributes.
- **A7 scale:** `/archive` currently loads 50 items with client-side filter only (`archive/page.tsx`
  L33) — move filtering/pagination server-side.
- **A9 IA consolidation:** three overlapping archive surfaces (`/archive` video, `/content` public,
  `/library` saved) + two route trees + two design systems → one canonical archive surface.
- **A10 player:** captions **language menu** (not just toggle), buffered-track + tooltip, persistent
  study notes, ARIA `menu` semantics for the speed control.

**Exit gate:** no synthetic data remains; `/archive` pages server-side; a11y checks on the player menus.

---

### WP-E — Admin-console consolidation · L · **done**

**Fixes:** audit **A8.** Status: **`Implemented`** — see
[admin-console-slice.md](../../architecture/admin-console-slice.md).

- Two parallel admin consoles (`app/admin/**` ≈21 leaves + `app/(okhor)/admin-console/**`) → one
  survivor, `/admin-console`.
- Every legacy `/admin/**` leaf is now a `permanentRedirect` into its console counterpart, forwarding
  the query string through a shared `app/admin/_redirect-to-console.ts` helper; the five legacy admin
  layouts (and their `admin-gate` test) are deleted; residual in-app `/admin` links are repointed; and
  `ADMIN_CONSOLE_NAV` is extended with the five console-only screens.
- `middleware.ts` `isAdminArea` is **not** weakened — `/admin` stays gated at the edge, and the
  console layout re-asserts the `admin` role.

**Exit gate:** every retired URL `308`s to a live console route; `typecheck`, `lint`, `test`, and
`build` are green.

---

### WP-F — Debt · S · **deferred (time-gated)**

Status: **`Deferred`** — both items need production signals, so there is no code change to make yet.
The index re-audit cannot start until the first real cohort generates traffic, and the read replica is a
post-launch concern. No action this wave.

**Fixes:** audit **A11.**
- **D2** (42 unused indexes) — re-audit after the first real cohort, then drop zero-scan indexes.
  **Time-gated (needs traffic).**
- **D4** (`REPLICA_DATABASE_URL` placeholder) — no read replica wired; acceptable for launch.

---

### WP-G — Repo hygiene · XS · **done**

Status: **`Implemented`** — `.gitattributes` (`* text=auto eol=lf` + binary guards) committed as
`de50adb chore: add .gitattributes to normalize line endings to LF`; the `members_only` dev-seed episode
committed as `97e6f64 feat(seed): add members-only episode fixture for the paid content-lock path`
(`DEMO_GATED_EPISODE_ID` in [seed-demo.ts](../../../scripts/seed-demo.ts)).

**Fixes:** audit **A12, A13.**
- **A12:** add `.gitattributes` `* text=auto eol=lf` (or `core.autocrlf` guidance) to kill the 18
  CRLF-only "modified" files → clean `git status`.
- **A13:** add a `members_only` episode to the dev seed so the paid content-lock path is exercisable.

---

### Playback-streams indexes (carried from the Supabase audit) · **done**

`migrations/20261205180000_playback_streams_covering_indexes.cjs` — created, applied locally,
rollback-verified, and **committed** as `3f7b7f0 chore(db): index playback_streams foreign keys`. Adds the
two covering indexes for the `playback_streams.device_id` / `.episode_id` FKs flagged by the Supabase
performance advisor.

---

## 3. Decision gates

| # | Gate | Question | Recommendation |
|---|---|---|---|
| **D1** | WP-C | Dedicated admin sign-in **route** + TOTP authenticator, or harden the existing `/auth` with TOTP? | **Dedicated route + TOTP.** A separate admin entry isolates the admin second factor, enables a distinct audit trail, and keeps member authn unchanged. |
| **D2** | WP-B part 2 | Post-sign-in destination — route **all** sign-ins to `/archive` ("Watch"), or keep the destination and play the sting overlay only? | **Sting overlay now (design D8); `/archive` redirect as a followed-on nicety** behind WP-D, so the redirect lands on a catalogue that is not yet synthetic (A6). |

**Both gates are resolved** (as recommended): **D1** → dedicated `/auth/admin` route + TOTP (WP-C done);
**D2** → keep the post-sign-in destination and play the sting overlay only (WP-B part 1 done). No decision
gate remains open.

---

## 4. Sequence and critical path

**Highest product value (audit §3):** #1 WP-A → #2 WP-B → #3 WP-C.
**Critical path to launch (audit §3):** L2 (KYC) → L4 (deploy).

```
Wave 1 (ungated)          WP-0 truth fixes                              ✔ done
                          + commit playback_streams migration          ✔ done
                          + WP-A  reset/sign-in UX + CodeInput         ✔ done
                          + WP-G  repo hygiene                         ✔ done

Wave 2                    WP-B part 1  sign-in sting + brandSound pref ✔ done
                          WP-B part 2  loader + sign→Watch             ✔ resolved by D2 (overlay only)

Wave 3                    WP-C  admin hardening                        ✔ done (D1)

Launch (business-gated)   L2 → L3 → L4                                ← runs in parallel; user owns KYC

Wave 4 (post-launch)      WP-D  player/archive truth + scale          ✔ done
                          WP-E  admin-console consolidation            ✔ done

Backlog                   WP-F  debt (index re-audit after cohort; D4 at read-scale)   ← deferred
```

**Parallelism:** Launch (L2–L4) is business-gated, not engineering-gated — it runs whenever the user
clears merchant KYC, independent of Waves 1–4. **Every engineering wave is now complete**; the only
remaining items are the user-owned **Launch L2–L4** and the time-gated **WP-F** backlog.

---

## 5. Out of scope (this workplan)

- Legacy "Stitch" design-system migration (journey items J1–J3, J5–J6 in the auth-reset design §8).
- Read replica / read-scaling (D4) beyond recording it.
- Any change to the two `video/` motion masters, or sonic-logo surfaces beyond post-sign-in.
- Phase 2/3/4 product milestones (mobile apps, TV, scholar publishing) — ROADMAP §5.

---

## 6. Next step

All engineering workstreams are **done** (WP-0, WP-A, WP-B part 1, WP-C, WP-D, WP-E, WP-G), and both
decision gates (D1, D2) are resolved. What remains is not engineering:

1. **Launch L2 → L3 → L4** — business-gated on merchant **KYC**. Once live bKash credentials exist, set
   `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD`, apply the pending migrations to PRD, bootstrap the
   first admin, deploy, and tag `v0.1.0`. Owned by the user + deployment-engineer.
2. **WP-F** — deferred until live traffic exists (index re-audit) / read scale is reached (replica).

<!-- END OF DOCUMENT -->
