# Okkhor — Product User Stories

**Date:** 2026-12-12
**Status:** Draft for product review
**Author:** product/user-stories session (user-directed)
**Related:** [phase-one-prd.md](../../phase-one-prd.md) (the source requirements this decomposes), [ROADMAP.md](../../ROADMAP.md) §3 (launch critical path), [api-contracts.md](../../architecture/api-contracts.md), [data-models.md](../../architecture/data-models.md), [module-boundaries.md](../../architecture/module-boundaries.md), [system-overview.md](../../architecture/system-overview.md), [media-delivery-hardening.md](../../security/media-delivery-hardening.md)
**Scope:** A user-story layer over the phase-one PRD. It restates the launch requirements as role-based stories with acceptance criteria, so the backlog, the edge/API gate matrix, and the QA suites all speak one vocabulary. It does **not** re-decide product scope — the PRD is authoritative; this doc is the traceable bridge from requirement to testable story.

---

## 1. How to read this document

- **Story id** — `US-<epic>.<n>`. Stable; reference it from plans, tests, and issues.
- **Priority** — `P0` launch-blocking (phase-one critical path), `P1` launch-adjacent, `P2` post-launch.
- **Story** — `As a <role>, I want <capability>, so that <value>.`
- **Acceptance criteria** — observable, testable statements. P0 stories carry `Given/When/Then`.
- **Enforced today** — behaviours the code already guarantees (so a failing test is a regression, not a gap).

### Personas

| Role | Description |
|---|---|
| **Visitor** | Anonymous reader. Browses published episode metadata and plays designated free samples. |
| **Learner** | Signed-in member. Purchases membership, plays the members-only catalog while access is active, resumes on another device. |
| **Scholar** | Verified author. Drafts and publishes paper-backed episodes in the creator studio. |
| **Editor / Reviewer** | Staff. Reviews citations, rights, explanation and playback before publication. |
| **Admin** | Platform owner. Manages staff permissions, publishes/unpublishes/takes down any episode, routes an author through manual review. |
| **Operator / Platform** | The running system itself (background jobs, health, measurement) — expressed as stories for the operational backlog. |
| **Institution** | Prospective partner/institution that reaches the inquiry desk. |

### Traceability to the PRD

| Epic | PRD launch area (§"Launch requirements") | Primary slices |
|---|---|---|
| E1 Discovery & opening surface | Landing, Home, and Explore | [discovery-slice](../../architecture/discovery-slice.md), [topic-browse-slice](../../architecture/topic-browse-slice.md) |
| E2 Episode detail & playback | Episode detail; Playback and progress | [episodes-slice](../../architecture/episodes-slice.md), [watch-catalog-slice](../../architecture/watch-catalog-slice.md) |
| E3 Identity, checkout & membership | Identity and checkout | [payments-slice](../../architecture/payments-slice.md), [password-reset-delivery-slice](../../architecture/password-reset-delivery-slice.md) |
| E4 Access enforcement | Access enforcement | [media-delivery-hardening](../../security/media-delivery-hardening.md) |
| E5 Library & watch progress | Playback and progress | [library-slice](../../architecture/library-slice.md), [watch-resume-slice](../../architecture/watch-resume-slice.md) |
| E6 Community discussions | Bangla-first experience (engagement) | [community-slice](../../architecture/community-slice.md) |
| E7 Live sessions | Editorial / engagement | [journal-club-sessions-slice](../../architecture/journal-club-sessions-slice.md) |
| E8 Notifications & inbox | — (retention) | [notifications-slice](../../architecture/notifications-slice.md), [consumer-inbox-slice](../../architecture/consumer-inbox-slice.md) |
| E9 Account, devices & security | Identity | [profile-slice](../../architecture/profile-slice.md), [security-settings-slice](../../architecture/security-settings-slice.md) |
| E10 Search & topic browse | Landing, Home, and Explore | [discovery-slice](../../architecture/discovery-slice.md) |
| E11 Scholar verification & studio | Phase two (scholar uploads) | [scholar-verification-slice](../../architecture/scholar-verification-slice.md), [scholar-os-creator-studio-slice](../../architecture/scholar-os-creator-studio-slice.md) |
| E12 Admin & editorial workflow | Editorial workflow; Admin episode editor | [content-review-slice](../../architecture/content-review-slice.md), [admin-console-slice](../../architecture/admin-console-slice.md) |
| E13 Analytics & measurement | Release acceptance and measurement | [scholar-os-analytics-slice](../../architecture/scholar-os-analytics-slice.md) |

---

## 2. Epics and stories

### E1 — Discovery & opening surface

**US-1.1 (P0) — Landing explains the offer**
As a **visitor**, I want a landing page that shows what membership offers and features episodes, so that I can decide whether to join.
- Given an anonymous visitor, when they open the landing page, then featured and curated episodes render and every episode is clearly marked **free** or **members-only**.
- Given a signed-in member, when they open the landing URL, then they are routed to their member home desk instead.
- *Enforced today:* the page-edge Worker redirects signed-in members off the public landing.

**US-1.2 (P0) — Browse the published catalogue**
As a **visitor**, I want to browse published episodes and research by subject/discipline, so that I can find topics I care about.
- Only `published` items appear; drafts never surface in any list.
- Wide screens and phones both render a readable, touch-navigable list.

**US-1.3 (P1) — Faceted topic browse**
As a **visitor**, I want to browse by category, discipline and tag, so that discovery is not one flat list.
- Each facet page lists only published items carrying that facet.
- An unknown facet renders an empty state, not an error.

**US-1.4 (P1) — Bangla-first, locale in URL**
As a **visitor**, I want the interface and research notes in Bangla or English, so that I can read in my preferred language.
- The locale is carried in the URL and every in-app link preserves it.
- Research notes load independently of the video player.

**US-1.5 (P2) — Institutional inquiry**
As an **institution**, I want an inquiry desk, so that I can contact Okkhor about a partnership.

### E2 — Episode detail & playback

**US-2.1 (P0) — Player leads the page**
As a **visitor**, I want to open an episode and see the player first, so that I can start watching immediately.
- Given an episode detail page, then the player is the primary element above the fold.
- Autoplay is disabled; playback is user-initiated only.

**US-2.2 (P0) — Source paper beside the video**
As a **visitor**, I want the source paper next to the video (below it on phones), so that I can verify the research.
- Title, authors, venue, year and DOI/canonical link all render.
- On wide screens the paper sits alongside the video; on phones it sits immediately below it.

**US-2.3 (P0) — Honest paper access**
As a **visitor**, I want a PDF download when redistribution is permitted, otherwise a link to the authorized copy, so that I always know how to reach the paper.
- When redistribution is permitted, an attached PDF is offered for download.
- Otherwise the authorized source is linked and its access conditions are stated.

**US-2.4 (P0) — Free samples play without sign-in**
As a **visitor**, I want to play designated free samples without an account, so that I can experience Okkhor before paying.
- Given a free sample, when a visitor plays it, then playback starts with no sign-in.
- *Enforced today:* free-sample streams are served anonymously; gated streams are not.

**US-2.5 (P1) — Low-data option and clear retry**
As a **learner** on a constrained connection, I want a low-data rendition and an explicit retry state, so that playback degrades gracefully.
- A lower rendition is selectable; on failure a visible retry control appears.

**US-2.6 (P1) — Bilingual research notes**
As a **learner**, I want English and Bangla research notes alongside the episode, so that I can understand the paper in my language.

**US-2.7 (P2) — Captions**
As a **learner**, I want captions in the declared narration language, so that I can watch without sound.

### E3 — Identity, checkout & membership

**US-3.1 (P0) — Email-first sign-in and registration**
As a **visitor**, I want to register and sign in with email and password, so that I can reach member features.
- Given valid credentials, when I sign in, then a session is established and I am returned to the intended destination.
- Given invalid credentials, when I sign in, then I see an error and no session is created.

**US-3.2 (P0) — Transparent pricing before payment**
As a **buyer**, I want to see price, currency, access term and renewal terms before paying, so that I know exactly what I am buying.

**US-3.3 (P0) — Intended episode preserved through checkout**
As a **buyer**, I want my intended episode preserved through sign-in and checkout, so that I land back where I started.
- Given I began checkout from an episode, when payment completes, then I return to that episode rather than a generic page.

**US-3.4 (P0) — Access state after payment**
As a **buyer**, I want membership activated only after verified payment, with clear pending/failed/expired states, so that I trust the access I paid for.
- Pending/failed/expired access never unlocks paid playback.
- *Enforced today:* server-side membership check gates paid playback; the client cannot grant it.

**US-3.5 (P0) — Password reset**
As a **member**, I want to reset my password with a one-time code, so that I can recover access when I forget it.

**US-3.6 (P1) — Idempotent payment notifications**
As the **platform**, I want replayed payment webhooks to leave exactly one consistent membership record, so that retries never double-grant or corrupt access.

**US-3.7 (P1) — Per-tier device limit**
As a **member**, I want sign-in limited to my plan's device count, so that my account is not shared beyond my tier.
- Given I already hold the tier's maximum signed-in devices, when I sign in on a new device, then sign-in is refused with a clear device-limit message.
- *Enforced today:* entry/mid/top tiers cap devices at 1/3/6 respectively.

### E4 — Access enforcement

**US-4.1 (P0) — Paid playback is server-authorized**
As a **visitor** without paid access, I want to be denied paid playback directly, so that membership has real value.
- Given no active membership, when I request a members-only stream or its manifest, then the server refuses it.
- Public preview metadata may remain visible; the paid stream is not delivered.

**US-4.2 (P0) — Active members play the paid catalogue**
As a **member**, I want to play members-only episodes while my access is active.

**US-4.3 (P1) — Lapsed access degrades cleanly**
As a **lapsed member**, I want to keep seeing public previews but lose paid playback, so that the boundary is predictable.

### E5 — Library & watch progress

**US-5.1 (P0) — Position saved to the account**
As a **member**, I want my playback position saved to my account, so that I can continue later.
- Given I leave mid-episode, when I return, then playback resumes near my last position.

**US-5.2 (P0) — Resume on another signed-in device**
As a **member**, I want to resume on a second signed-in device, so that progress follows me.
- *Enforced today:* progress is account-backed, not device-local.

**US-5.3 (P0) — Preserve position on interruption**
As a **member**, I want the last saved position preserved through a retry or interruption, so that a dropped connection never loses my place.

**US-5.4 (P1) — Personal library**
As a **member**, I want to save research items to a personal library, so that I can collect what I want to revisit.

**US-5.5 (P1) — In-progress home**
As a **member**, I want my home to show in-progress episodes, so that I can pick up where I left off.

### E6 — Community discussions

**US-6.1 (P1) — Browse discussions**
As a **member**, I want to browse discussion threads, so that I can follow the conversation.

**US-6.2 (P1) — Start a thread**
As a **member**, I want to create a discussion thread, so that I can raise a question or insight.

**US-6.3 (P1) — Reply, vote and save**
As a **member**, I want to reply to, upvote and save threads, so that useful discussion rises.

**US-6.4 (P1) — Report content**
As a **member**, I want to report a thread, so that moderators can act on abuse.

**US-6.5 (P2) — Moderation queue**
As an **admin**, I want to review reported threads and act on them, so that the community stays healthy.

### E7 — Live sessions

**US-7.1 (P1) — See upcoming sessions**
As a **visitor**, I want to see upcoming and live sessions, so that I can plan to attend.

**US-7.2 (P1) — RSVP and cancel**
As a **member**, I want to RSVP to a session and cancel my RSVP, so that my reservation is accurate.
- *Enforced today:* RSVP requires an authenticated member.

### E8 — Notifications & inbox

**US-8.1 (P1) — Inbox with unread badge**
As a **member**, I want an inbox of my notifications with an unread count, so that I notice what needs attention.

**US-8.2 (P1) — Mark read**
As a **member**, I want to mark a notification — or all of them — as read, so that my badge stays truthful.

**US-8.3 (P2) — Notification preferences**
As a **member**, I want to choose which notifications I receive, so that I control the noise.

### E9 — Account, devices & security

**US-9.1 (P1) — Edit profile**
As a **member**, I want to edit my profile, so that my details and public identity are accurate.

**US-9.2 (P1) — Password and TOTP**
As a **member**, I want to change my password and manage two-factor authentication, so that my account is secure.

**US-9.3 (P1) — Manage devices**
As a **member**, I want to view my signed-in devices and revoke one, so that I can cut off access I no longer trust.

**US-9.4 (P1) — See my plan and access state**
As a **member**, I want to see my plan, term and current access state, so that I know what I have and when it renews.

**US-9.5 (P2) — Public profile**
As a **member**, I want a public profile page, so that others can see my contributions.

### E10 — Search & topic browse

**US-10.1 (P0) — Unified member search**
As a **member**, I want to search research and community threads in one place with filters and sorting, so that I can find the exact thing I need.
- Given a signed-in member, when they submit a query, then matching research and threads return with result-type badges and a sort control.

**US-10.2 (P1) — Search is members-only**
As the **platform**, I want anonymous search requests denied, so that discovery-by-search remains a member benefit.
- Given an anonymous request, when it calls the search API, then it is refused with an authorization error (not silently empty results).

### E11 — Scholar verification & creator studio

**US-11.1 (P1) — Apply for scholar verification**
As a **member**, I want to apply for scholar verification, so that I can publish as a verified author.

**US-11.2 (P1) — Draft from a selected paper**
As a **scholar**, I want a studio that turns a selected paper into an episode, so that I can author without a separate toolchain.

**US-11.3 (P1) — Attach media and metadata**
As a **scholar**, I want to upload a produced video (or link an approved remote source) and record narration language, captions, duration and cover, so that the episode is complete.

**US-11.4 (P1) — Save an incomplete draft**
As a **scholar**, I want to save an incomplete draft while the video is produced, so that I am not blocked on final media.

**US-11.5 (P1) — Author self-publishing**
As a **scholar author**, I want to publish my episode directly, unless an administrator has placed me under manual review, so that publishing is fast by default and controlled where needed.

**US-11.6 (P2) — Earnings wallet**
As a **scholar**, I want a wallet showing my earnings, so that I can track what my work earns.

### E12 — Admin & editorial workflow

**US-12.1 (P0) — Publish gate requires source and video**
As an **editor**, I want publication blocked unless a traceable source paper and playable video exist, so that nothing untraceable ships.
- Given a draft missing source details or a playable video, when publication is attempted, then it is refused.
- *Enforced today:* drafts with missing source information cannot be published.

**US-12.2 (P0) — Traceable review decision**
As a **reviewer**, I want to review, request changes, or approve, with the approver and time recorded, so that every published episode has an accountable decision.

**US-12.3 (P0) — Admin control over any episode**
As an **admin**, I want to publish, unpublish or take down any episode and route a specific author through manual review, so that I retain editorial control.

**US-12.4 (P1) — Staff permissions**
As an **admin**, I want to manage staff permissions, so that only authorized staff can publish.

**US-12.5 (P1) — Community and user administration**
As an **admin**, I want to moderate community reports and manage users, so that the platform stays safe.

**US-12.6 (P1) — Hardened admin sign-in**
As an **admin**, I want sign-in to require a step-up code, so that privileged access is protected.
- *Enforced today:* admin sign-in requires a TOTP step-up challenge.

**US-12.7 (P1) — Correct published notes**
As the **editorial team**, I want to correct published notes after release, so that accuracy can be maintained.

### E13 — Analytics & measurement

**US-13.1 (P0) — Launch metrics instrumented**
As the **platform**, I want to measure sample starts, checkout conversion, first paid playback, playback-start failures and returning watchers, so that launch targets can be set from real data.
- *Enforced today:* first paid playback is counted only when the player starts a members-only episode; resume success is counted when a returning player restores its saved position.

**US-13.2 (P1) — Playback quality by lane**
As an **operator**, I want QoE (startup time, rebuffering, completion, lane) per delivery lane, so that I can judge cost and quality.

**US-13.3 (P1) — System health and delivery status**
As an **operator**, I want a readiness endpoint plus outbox and delivery status, so that I know the system is healthy and nothing is stuck.
- *Enforced today:* readiness reports database, scheduler leadership, outbox pending/failed counts, and delivery status.

---

## 3. Coverage & gaps

- **Covered** — every PRD launch area maps to at least one P0 story; every P0 story maps to an enforced server-side behaviour or an explicit acceptance test.
- **Deliberately out of scope** — phase-two scholar uploads beyond verification, paid scholar offerings/commission/refunds (US-11.6 is a placeholder), audio editions, release emails, team seats and courses.
- **Open product decisions carried over** — initial markets, membership price and term, renewal policy, payment provider, playback hosting and release cadence (PRD "Phase two and open decisions").
- **Known friction to watch** — the entry tier's single-device cap makes repeated sign-in tests brittle (see US-3.7); search and members-only playback are members-only by design, so anonymous tests must expect a refusal, not empty data.
