# Analysis: Netflix account-management & new-user UX audit

**Source:** Mobbin study of Netflix's account-management and sign-up surfaces (2026-12-16), compared
against Okkhor's shipped Account & Identity Hub source (`app/(site)/[locale]/account/**` and
`src/modules/experience/ui/consumer/account/**`).
**Created:** 2026-12-16
**Status:** final — audit only; no code changes. The P1 adaptations are planned in
[2026-12-16-account-overview-and-banners.md](../plans/2026-12-16-account-overview-and-banners.md).

## Summary

Okkhor has already converted most of Netflix's account surface: the seven Netflix-style immersive
primitives (`ImmersiveSurface` + `HeroFrame` + `PrimaryAction`/`SecondaryAction`, etc.) reproduce
the black-canvas pages, the Membership tab reproduces plan/payment/history, and the sign-out path
already lands on a farewell surface ("Leaving So Soon?", adapted as `/signed-out`). The remaining
gaps are **not** missing pages so much as **missing connective tissue**: Okkhor has no account
*landing* (the Hub entry point just redirects), no hub-wide status banner, and no prominent
confirmation feedback when a change is saved.

This document records the reference material, the parity that already exists, and the ranked gaps.
It is the source for the P1 plan; nothing here is implemented yet.

## Mobbin collection

All references below are saved to the Mobbin collection
**`okkhor · Netflix account & onboarding leverage`** (private):
<https://mobbin.com/collections/9804739d-9a4f-498b-a5f0-abedbc2c33a9>

Method: Mobbin MCP `search_flows` + `search_screens`, with
`task_intent: "Audit okkhor's new-user onboarding and account management UI against Netflix patterns from Mobbin."`
and `output_destination: "doc"`. 17 canonical references were saved.

### Onboarding flow (web)

| Reference | Mobbin id | Notes |
| --- | --- | --- |
| Onboarding (`Creating Account` → `Onboarding` → `Verifying`, 11 screens) | `e17508cd-b19f-4c0d-8733-23e80754616f` | The end-to-end first-run sequence |

### Sign-up (web)

| Reference | Mobbin id | Notes |
| --- | --- | --- |
| Landing email capture | `d2a260af-4107-4a5c-b3d7-647474a2b358` | "Email address" → "Get Started" (email **before** password) |
| Step 1 of 3 — create a password | `be55c64b-dffe-40a6-bc8a-a96dc12e02a9` | Progressive disclosure |
| Step 2 of 4 — verify your email | `55797d2b-799b-431a-a777-a299a4de401c` | Dedicated verify step + "Skip" |
| Step 3 of 4 — choose your plan | `516ca89e-128c-430c-b7b9-3fab7115a352` | Plan inside signup |
| Enter your code (OTP) | `59bfb4b4-4c18-4e1e-b5df-b1bc4981161e` | "+ Start Membership" |
| Step 4 of 4 — credit/debit card | `0484378c-c006-4336-8779-866360ad4c43` | Payment last |

### Account management (web)

| Reference | Mobbin id | Notes |
| --- | --- | --- |
| Account Overview | `1c7c2c3c-3488-4ac0-9b8e-553da45166c9` | Left rail (Overview/Membership/Security/Devices/Profiles) + Membership Details card + Quick Links (Change plan, Manage payment method, Manage access and devices, Update password, Transfer a profile) |
| Security | `9762be59-45ce-4607-85ff-3b25ded4052c` | password/email "✓ Verified"/mobile phone, Access and devices, Profile Transfer, Personal info access; **recovery-phone nudge banner** pinned at top |
| Membership | `4141826f-9bd9-4a1c-a21f-dc2f1362cb16` | Plan Details, Payment Info, Redeem gift or promo code, View payment history, "Cancel Membership" |
| Devices | `d71e6a15-e57b-4508-b76e-de7d1b6cd636` | "Access and devices", "Mobile download devices" (0 of 2 used) |

### Account management (iOS)

| Reference | Mobbin id | Notes |
| --- | --- | --- |
| Account with banners | `c901cdea-39e4-4a58-bf1b-84956f0f0645` | Pink **cancellation** banner + blue **permanent-deletion** banner pinned above the list |
| "You've got options!" | `67a7e084-db35-4869-ae5e-cc0ed5aa0440` | Quick-links panel |
| Cancel / Delete pair | `8dc53a48-9f0f-410c-8d6a-845cc66f2673` | Danger zone at the foot |
| Choose Your Profile | `c54c5568-8371-4748-9849-248b631a62e5` | Add / Edit |
| Maturity Rating | `86c73e4f-ac71-478b-9e08-e6d8a8298e7a` | |
| Profile Lock (4-digit PIN) | `d71dc662-7de7-46ac-8802-5b3552146277` | Save → green "Profile Lock saved." banner |
| Account (extra) | `85de8025-3cf2-4bfa-a85f-55c830ff15ea` | |

## Parity already achieved (no work)

| Netflix pattern | Okkhor today |
| --- | --- |
| "Step N of M" progress in a multi-step flow | `/onboarding` eyebrow `Step {current} of {total}` (`onboarding-screens.tsx`) |
| "Pick 3" taste montage | `TastePicker` with `Choose 3` / `{count} of {total} selected` |
| Membership: plan details + payment info + "Cancel Membership" | `account-membership-screen.tsx` — plan card, payment card, cancel confirmation |
| Expandable receipt per payment row + "Load more" | `account-membership-screen.tsx` — receipt `<dl>` + keyset "Load more" |
| Access & devices list with sign-out | `account-devices-screen.tsx` — **richer** than Netflix (grouped by type, inline rename, per-device sign-out, sign-out-all, login history) |
| Farewell after sign-out ("Leaving So Soon?") | `/signed-out` (`signed-out-screen.tsx`) |
| Immersive black-canvas account pages | `ImmersiveSurface` + `HeroFrame` on Plan / Membership / Welcome |

## Gaps — account management (ranked by leverage)

| # | Netflix | Okkhor today | Recommendation |
| --- | --- | --- | --- |
| **A1** | Overview landing — `/account` is a real page: a membership card + Quick Links | `/account` **redirects** to `/account/profile` (`app/(site)/[locale]/account/page.tsx`); no landing | Add an **Overview** tab at the Hub root with a plan card + Quick Links. **P1.** |
| **A2** | Persistent **left-rail** nav | Section nav lives in the shell account menu dropdown (`account-menu.tsx`); the old in-page `AccountNav` strip was removed so the eight sections are not rendered twice | Consider a left rail at `≥lg`. Deferred (layout risk). |
| **A3** | Green success banner pinned to the top of the page ("Profile Lock saved.") | Inline `<p role="status">` coloured text (`account-membership-screen.tsx` L132–139; `profile-details-form.tsx` L102) | A shared `AccountBanner`, pinned above the page content. **P1 (primitive + membership adoption).** |
| **A4** | Cancellation banner across the **whole** hub (+ "Restart Membership") | Cancellation shows only inside the Membership tab (`account-membership-screen.tsx` L176–223) | Surface hub-wide when `cancelAtPeriodEnd`, via the account **layout**. **P1.** |
| **A5** | Recovery-phone nudge (highlighted prompt in Security) | The phone form exists, but nothing nudges an unset recovery phone | Add a nudge when no verified recovery phone. Deferred. |
| **A6** | Danger zone: "Delete Account" paired beside "Cancel Membership" | Cancel only; **no account deletion** | Add Delete Account (GDPR). **Needs a scope decision + a migration — out of P1.** |
| **A7** | "Redeem gift or promo code" | Explicitly out of scope (`subscription-payment-flow.md`) | Leave as-is. |

## Gaps — new-user experience

| # | Netflix | Okkhor today | Recommendation |
| --- | --- | --- | --- |
| **N1** | Email-first capture (Email → Get Started) **before** the password | One combined `/auth` form asking email + password together | Adopt email-first progressive disclosure. Deferred (auth-flow change). |
| **N2** | Dedicated "verify your email" step (Step 2 of 4, with Skip) | Verification is enforced at login (`email_unverified`), not as a flow step | Add a verify step to the sequence. Deferred. |
| **N3** | Device-intent step ("What devices…?") | none | Skip — no analytical value for Okkhor. |
| **N4** | Plan step inside signup | Plan grid is the funnel's own Step 2; the funnel now hands the chosen plan to a focused `Step 3 of 3` checkout at `/account/plan?step=payment` | Adopted. The hub at `/account/plan` is unchanged for members who arrive there directly, and the freemium path survives on both (see below). |

## Deliberate divergences to keep

- **Freemium path.** Okkhor lets a new member continue for free; Netflix gates everything behind a
  plan. `account.plan.continueFree` is deliberate — do not remove. It renders on the plan surface,
  in the hub's method dialog, and as the demoted secondary on the funnel's `Step 3 of 3` checkout
  (`/account/plan?step=payment`). The sign-up funnel's *account* stage no longer carries its own
  peer escape: a plan-carrying signup meets the real payment step, and the freemium choice lives one
  screen later, so the primary action is never ambiguous. The key itself is unchanged.
- **One deterministic avatar.** Netflix's profile picker has no Okkhor analogue: the avatar is a
  generated mark derived from the member id (`member-profile-slice.md`). No profile-switcher to add.
- **Hub-wide chips, not a left rail (for now).** The shell account menu dropdown is the single
  section nav; A2's left rail is a visual change deferred behind A1/A3/A4.

## Leverage order

1. **A1 + A2** — the landing and its navigation shape (A2 deferred; A1 is P1).
2. **A3 + A4** — a shared banner primitive, then the hub-wide cancellation banner. **P1.**
3. **N1 + N2** — email-first signup and an explicit verify step.
4. **A5** — the recovery-phone nudge.
5. **A6** — account deletion (requires a scope decision and a migration).

## Companion

The P1 wave — **A1** (Overview + Quick Links) and **A3/A4** (the banner primitive and the hub-wide
cancellation banner) — is specified in
[2026-12-16-account-overview-and-banners.md](../plans/2026-12-16-account-overview-and-banners.md).
