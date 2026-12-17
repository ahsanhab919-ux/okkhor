# Netflix-style Page Conversion — Design

- **Date:** 2026-12-14
- **Status:** Approved (design), pending implementation plan
- **Scope:** Every okkhor surface — consumer (`app/(site)/[locale]/*`) and staff (`app/(staff)/*`), ~95 routes
- **Environment:** Local dev (`http://localhost:3001` or `:3000`) + local Supabase stack
- **Outcome:** Presentation-layer restructure only. No route, data, gating, migration or dependency change.

## 1. Problem

The sign-in / sign-up funnel was reworked to a Netflix-style black-and-blue canvas — poster-led
hero, one blue primary CTA, almost no chrome — and it is now the strongest brand moment in the
product (`src/modules/identity/ui/auth-canvas.tsx`). Everything behind it does not match. The
member experience, the archive, community, settings and the console each render their own ad-hoc
page headers, grids and button weights, so the product reads as several products.

This workstream adopts the language already proven on `/auth` across **every** page, in two
treatments, so the whole product reads as one.

## 2. Locked decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Direction** | **C · Hybrid by surface type** | Immersive surfaces get the *literal* black/blue canvas; dense surfaces keep the Okkhor token system and adopt Netflix *structure*. Cinema where it counts, utility elsewhere. |
| **Scope** | **B · Everything (~95 routes)**, sequenced **consumer-first** | The member experience must read as one product before the console is touched. |
| **Build approach** | **Per-page restructure** | Convert page by page rather than one global find-and-replace, so each surface is verified in the browser. |

## 3. The design-language contract

### 3.1 The rule

- **Immersive surfaces** — landing, home, title detail, player, plan, membership, welcome —
  get the literal canvas from `auth-canvas.tsx`: `bg-black`, poster/gradient backdrop, locally
  overridden `--okkhor-primary: #3b82f6` / `--okkhor-primary-container: #1d4ed8` /
  `--okkhor-on-primary: #ffffff`, one blue primary action, near-zero chrome.
- **Dense surfaces** — archive, community, scholars, sessions, library, search, inbox, settings,
  console — keep `app/theme.css` as-is and adopt Netflix structure: compressed hero band, sticky
  filter/search bar, content-shaped regions, one blue primary, progressive disclosure.

`/auth*` is already at this bar and is the reference. Nothing about it changes.

### 3.2 The seven primitives

Every page is assembled from these. All are built from `app/theme.css` +
`auth-canvas.tsx`; no new token family, no new runtime dependency.

1. **Hero** — poster-led (immersive) or compressed band (dense): eyebrow + display title + one supporting line.
2. **Rail** — horizontal title shelf for shelf-shaped content.
3. **Card** — poster tile; hover-expand with play/＋ and metadata on pointer devices.
4. **Badge** — Top 10 / New / Field note / status.
5. **Metadata row** — type · length · year · access, in one line.
6. **CTA hierarchy** — exactly one blue filled primary per screen; everything else glass/outline.
7. **Chrome** — sticky bar: brand lockup, nav, ⌘K search, bell, avatar menu.

## 4. Surface inventory

### 4.1 Immersive (literal black & blue)

`/` · `/auth`, `/auth/*` *(reference — unchanged)* · `/home` · `/library` · `/archive/[id]`
(title + player) · `/account/welcome` · `/account/plan` · `/account/membership`

### 4.2 Dense (Okkhor tokens + Netflix structure)

`/archive` + tag/discipline variants · `/content`, `/episodes` *(legacy shims)* · `/community`,
`/community/new`, `/community/[id]` · `/scholars`, `/u/[id]` · `/sessions`, `/sessions/[id]` ·
`/learning`, `/learning/[level]` · `/topics`, `/topics/community` · `/search` · `/inbox` ·
`/account/profile|devices|security|notifications|preferences` · `/feedback` · `/scholar-verify` ·
`/tags/[tag]`, `/categories/[category]`

### 4.3 Console (dense-adapted)

`/admin-console/*` (`AdminConsoleShell`, 264px fixed sidebar) · `/scholar-os/*` (`ScholarOsShell`) ·
`/studio/*` (reuses the consumer shell) · `/admin/*` (308 redirect shims) · `/owner/*` ·
`/auth/admin|owner|verify|step-up`

## 5. Immersive surface anatomy

| Route | Changes | Keeps |
|---|---|---|
| `/` | Poster hero (full-bleed, dimmed backdrop), centered display headline, one blue **Browse the archive** + glass secondary, public poster shelf beneath. | `ArchiveLandingScreen`, transparent-over-hero header, scroll solidify, gating. |
| `/home` | Billboard that resumes the last item (with progress bar) + rails: *Continue watching* → *New in your disciplines* → *Community picks*. | `ConsumerHomeScreen`, the WS2 Continue Watching rail data. |
| `/library` | Poster-led hero + rails of saved items. | Existing library repository + gate. |
| `/archive/[id]` | Dimmed poster backdrop with title over it, metadata row (`Video · 42 min · 2024 · Open Access · ⭐ 4.8`), **Play + My Library + Cite**, tab row (About / Transcript / Citations / Discussion), *More like this* rail. Player mode = minimal chrome, cinematic. | `WatchTitleScreen`, video source, blob playback, citations. |
| `/account/plan` | Netflix planform-style grid: blue-bordered selected card, one Continue. | Plan data + selection logic. |
| `/account/membership` | Renewal line, **Payment history**, red **Cancel membership** (cancel-at-period-end). | Read-only membership + history from Task A. |
| `/account/welcome` | Receipt block + one **Start watching**. | Post-checkout confirmation. |

## 6. Dense surface anatomy

Five rules, applied per family:

1. **Compressed hero band** — eyebrow + display title + one supporting line. Replaces ad-hoc page headers.
2. **Sticky filter/search bar** — chips inline; advanced filters behind `▾ More filters`; sort + view toggle right-aligned.
3. **Content shape follows content** — shelves → rails; directories → grids; entities → list rows (thumbnail · title · meta · trailing action).
4. **One blue primary per screen** — everything else glass/outline. No competing filled buttons.
5. **Progressive disclosure** — summary first, detail on demand (drawers, tabs, "More filters").

| Family | Routes | Shape |
|---|---|---|
| Browse | `/archive` + variants, `/learning`, `/topics`, `/search`, `/library` | Hero band + filter bar + poster grid |
| Detail | `/community/[id]`, `/sessions/[id]`, `/u/[id]` | Content column + side rail + breadcrumb |
| Workbench | `/account/profile|preferences|notifications|security|devices` | Left nav + form column, one Save |
| Inbox | `/inbox` | List rows with unread dot + hard-delete dismiss |
| Forms | `/scholar-verify` (3-step), `/feedback` | Field rows + Back/Continue, step indicator |
| Composer | `/community/new` (gated 200 `SignInGateCard` for guests) | Composer panel + category rail |

### 6.1 The Account Hub — coverage & file inventory

Every `/account/*` page renders inside `app/(site)/[locale]/account/layout.tsx` → `ConsumerShellServer`.
The Hub sections are reached from the shell account menu dropdown (`account-menu.tsx`), which is the
single section nav — the in-page `AccountNav` strip was removed so the eight sections are not rendered
twice. **Billing has no page of its own** — its depth lives in
`/account/membership` (plan, renewal, payment history, cancel). **No `/account/billing` route is created.**

| Surface | Wave | Treatment | Files (presentation) |
|---|---|---|---|
| Account hub nav | 4 | dense | `experience/ui/consumer/account/account-menu.tsx` |
| `/account/profile` | 4 | dense | `identity/ui/profile-hero.tsx`, `profile-stats.tsx`, `profile-details-form.tsx`, `identity/ui/member-avatar.ts` |
| `/account/preferences` | 4 | dense | `settings/ui/settings-workbench.tsx` |
| `/account/security` — password change · active sessions · email/phone | 4 | dense | `identity/ui/security-workbench.tsx`, `email-settings-form.tsx`, `phone-enrollment-form.tsx` |
| `/account/devices` — devices · login history | 4 | dense | `experience/ui/consumer/account/account-devices-screen.tsx` |
| `/account/notifications` | 4 | dense | `experience/ui/consumer/notification-center-screen.tsx` |
| `/account/plan` | 2 | immersive | `experience/ui/consumer/account/account-plan-screen.tsx` |
| `/account/membership` — **billing**: plan · renewal · payment history · cancel | 2 | immersive | `experience/ui/consumer/account/account-membership-screen.tsx`, `account-sections.ts` |
| `/account/welcome` | 2 | immersive | `experience/ui/consumer/account/account-welcome-screen.tsx` |

Presentation only on every row: no route, data, service, or gating change.

## 7. Console anatomy

Same dense-adapted language so the whole product coheres: fixed sidebar, compressed hero band,
stat cards, one blue primary (`New item`), shared list-row table. Shells (`AdminConsoleShell`,
`ScholarOsShell`, consumer shell for `/studio`) stay as they are; only their inner presentations change.

## 8. Rollout — five waves, per-page restructure

1. **Foundation + immersive head** — extract the seven primitives into the consumer UI module;
   reuse `auth-canvas` for immersive. Rebuild `/` and `/home`.
2. **Immersive tail** — `/archive/[id]` title detail + player, `/account/plan`, `/account/membership`, `/account/welcome`.
3. **Browse family** — `/archive` + tag/discipline variants, `/learning`, `/topics`, `/search`, `/library`.
4. **Detail + workbench + community** — `/community*`, `/scholars`, `/u/[id]`, `/sessions*`, `/inbox`, `/account/*` settings, `/scholar-verify`, `/feedback`.
5. **Console** — `/admin-console/*`, `/scholar-os/*`, `/studio/*`, `/owner/*`, staff `/auth/*`.

## 9. Guardrails & acceptance

- **Green gate after every wave** — `npm run typecheck` · `npm run lint` · `npm test` · `npm run docs:check`. A wave that leaves the tree red is not finished.
- **No new runtime dependency, no new token family.**
- **No migrations** — presentation only; routes, data, gating and repositories are untouched.
- **i18n parity** — every new `en` string gets its matching `bn` string in the same change.
- **Bounded diffs** — each task lists its own `### Files`; the diff does not wander past it.
- **CSP hash** — if `THEME_SCRIPT` in `src/modules/platform/domain/content-security-policy.ts` is ever touched, recompute `THEME_SCRIPT_HASH` (pinned by `tests/unit/experience/theme.test.ts`). Otherwise leave it.
- **Browser verification** — each wave is walked with chrome-devtools against the local dev server before it is called done.
- **Acceptance per surface** — the page renders on its designated treatment, carries exactly one blue primary, uses the shared primitives, and passes the green gate.

## 10. Non-goals

- No change to the auth funnel itself, its flow spec, or its tests.
- No new features, routes, or data.
- No redesign of the console's information architecture — presentation only.

## 11. References

- Aesthetic source of truth: [`src/modules/identity/ui/auth-canvas.tsx`](../../../src/modules/identity/ui/auth-canvas.tsx)
- Token source of truth: [`app/theme.css`](../../../app/theme.css)
- Funnel doc: [`docs/architecture/subscription-payment-flow.md`](../../architecture/subscription-payment-flow.md)
- IP note: [`docs/brand/PRESS_KIT.md`](../../brand/PRESS_KIT.md) — "Okkhor adopts a Netflix-inspired presentation structure only."
- Structure references: Mobbin — *Netflix (Web)* screen catalog (home rows, title detail, profile menu, planform).
