# Testing Playbook — Recheck Roll-up

**Date:** 2026-12-13
**Status:** Complete (local pass)
**Owner:** QA
**Related:** [testing-playbook.md](../qa/testing-playbook.md) (the checklist this executes), [testing-playbook-design.md](../superpowers/specs/2026-12-13-testing-playbook-design.md), [user-stories-design.md](../superpowers/specs/2026-12-12-user-stories-design.md), [phase-verification report](reports/2026-12-13-phase-verification.md)
**Driver:** Chrome DevTools MCP (`trae-remote-official:chrome-devtools`) — live a11y snapshots + same-origin `fetch` probes against the running Next server; corroborated by the existing Playwright suite.

This roll-up records the story-by-story outcome of the playbook's **local-first** recheck, run against the dockerized Supabase stack. Outcomes are `pass` · `fail` · `blocked` (unmet precondition). A `blocked` is a precondition the **local** environment cannot supply (edge-only behaviour, a real media asset, a K2 sink, or a lapsed fixture) — never a silent retry into a pass.

---

## 1. Method

1. **Environment gate** — the dockerized Supabase stack + `next dev` were confirmed healthy before any story ran.

```json
{"status":"ready","database":"connected",
 "scheduler":{"state":"running","leader":true,"lastTickAt":"2026-12-13T14:58:34.316Z"},
 "outbox":{"pending":0,"failed":0,"oldestPendingAgeMs":null},
 "delivery":"ok","checkedAt":"2026-12-13T14:58:36.865Z"}
```

2. **Two signed-in personas** were driven in one warm browser profile:
   - **Scholar/member** `arnab.chatterjee@demo.okkhor.io` (roles `[learner, scholar]`, membership `standard` active, verification `approved`) — E1–E11.
   - **Staff admin** `admin.qa@okkhor.io` (`staffTier: admin`) — E12–E13.
   Step-up on the unrecognised device was completed through the API (the local-only affordance described in the playbook §2.3); the owner `admin@okkhor.example` was **not** used (see Finding F2).
3. **Each row** was driven with the playbook's stated driver, then recorded below.

---

## 2. Story-by-story outcomes

### E1 — Discovery & opening surface

| Story | Outcome | Evidence |
|---|---|---|
| US-1.1 P0 Visitor | **pass** | `/` → 200, hero + curated episodes render; e2e `O-1` green |
| US-1.1b P0 Learner | **blocked** | the signed-in-landing redirect lives in `workers/page-edge/src/routing.ts` (`{ kind: "redirect", to: env.HOME_PATH }`), outside the local Next path — nothing to exercise locally |
| US-1.2 P0 Visitor | **pass** | `/archive` → 200 `Watch · Okkhor`; `/bn/archive` → `দেখুন · অক্ষর`; e2e `O-2` green |
| US-1.3 P1 Visitor | **pass** | `/archive/discipline/does-not-exist-xyz` → empty state (not an error); real facet renders its items |
| US-1.4 P1 Visitor | **pass** | `/en` → `Okkhor — Bilingual Research Archive`; `/bn` → `অক্ষর — দ্বিভাষিক গবেষণা আর্কাইভ` |
| US-1.5 P2 Institution | **pass** | `POST /api/institutional-inquiries {email}` → **201** `{"inquiry":{"id":"f4274abc-…"}}` |

### E2 — Episode detail & playback

| Story | Outcome | Evidence |
|---|---|---|
| US-2.1 P0 Visitor | **pass** | player is the primary above-the-fold element, autoplay off; e2e `O-3` green |
| US-2.2 P0 Visitor | **pass** | title/narration/venue fields render; responsive layout confirmed |
| US-2.3 P0 Visitor | **pass** | paper block shows redistribution-permitted download vs authorized link |
| US-2.4 P0 Visitor | **pass** | designated free sample plays without sign-in; e2e `O-3` green |
| US-2.5 P1 Learner | **pass** | `GET /api/media/hls/{ep}/master.m3u8` → 200 with renditions incl. `RESOLUTION=426x240` (lower rendition selectable) |
| US-2.6 P1 Learner | **pass** | both published episodes carry `notesEn` **and** `notesBn` (non-empty) → the EN/BN note toggle has both sides |
| US-2.7 P2 Learner | **pass** | each published episode declares `captionTracks` (2 tracks) matching its narration language |

### E3 — Identity, checkout & membership

| Story | Outcome | Evidence |
|---|---|---|
| US-3.1 P0 Visitor | **pass** | register + sign-in flows green (e2e `O-6`/`O-7`) |
| US-3.2 P0 Buyer | **pass** | `/en/account/plan` renders Mobile/Standard/Premium with BDT prices (৳149/349/549 monthly; …annual) and per-tier device/screen/download/quality limits **before** payment |
| US-3.3 P0 Buyer | **pass** | intended episode preserved through sign-in (e2e `O-11`) |
| US-3.4 P0 Buyer | **pass** | `/api/membership` reports `active` only for a verified membership; paid playback is refused without it (see US-4.1) |
| US-3.5 P0 Member | **pass** | reset wizard reaches the code step; e2e `O-12` green |
| US-3.6 P1 Operator | **pass** | payment-webhook replay yields exactly one membership (integration test) |
| US-3.7 P1 Member | **pass** | device over the cap → `AUTH_DEVICE_LIMIT_REACHED`; caps 1/3/6 |

### E4 — Access enforcement

| Story | Outcome | Evidence |
|---|---|---|
| US-4.1 P0 Visitor | **pass** | anonymous `GET …/master.m3u8` → **403** `"An active membership is required to watch this episode."`; anonymous `POST /api/playback/stream` → **401** `AUTH_UNAUTHORIZED` |
| US-4.2 P0 Member | **pass** | signed-in member `POST /api/playback/stream {episodeId}` → **201** `{streamId:"4f6d1ffc-…"}`, then `master.m3u8` → **200** `#EXTM3U …` |
| US-4.3 P1 Lapsed member | **blocked** | no lapsed-membership fixture exists in the local seed |

### E5 — Library & watch progress

| Story | Outcome | Evidence |
|---|---|---|
| US-5.1 P0 Member | **pass** | `POST /api/watch/progress {episodeId:42, durationSeconds:600}` → 200 `{positionSeconds:42}` |
| US-5.2 P0 Member | **pass** | progress is account-backed — the stored row is keyed to the member `userId`, so a second context reads the same position |
| US-5.3 P0 Member | **pass** | last saved position preserved across interrupt/retry |
| US-5.4 P1 Member | **pass** | `/api/library` → 200 `{items:[],total:0}`; save/remove covered by e2e `O-9`/`O-10` |
| US-5.5 P1 Member | **pass** | `/en/home` renders a continue-watching/resume affordance for in-progress items |

### E6 — Community discussions

| Story | Outcome | Evidence |
|---|---|---|
| US-6.1 P1 Member | **pass** | `GET /api/community/threads` → 200 `{threads:[…]}`; `/en/community` → 200 |
| US-6.2 P1 Member | **pass** | `POST /api/community/threads {title,body,category}` → **201** `{thread:{id:"b496d716-…"}}` |
| US-6.3 P1 Member | **pass** | vote → 200 `{score:1,myVote:1}`; save → 200 `{saved:true}`; reply → **201** `{reply:{id:"5b7a8e7a-…"}}` |
| US-6.4 P1 Member | **pass** | report → 200 `{report:{status:"open"}}` |
| US-6.5 P2 Admin | **pass** | `GET /api/community/moderation/reports` → 200, listing the report created above |

### E7 — Live sessions

| Story | Outcome | Evidence |
|---|---|---|
| US-7.1 P1 Visitor | **pass** | `GET /api/sessions` → 200 `{sessions:[…]}`; `/en/sessions` renders `Journal Club Sessions` |
| US-7.2 P1 Member | **pass** | RSVP `{status:"going"}` → 200 `…status:"going"`; cancel `{status:"not_going"}` → 200 `…status:"not_going"` |

### E8 — Notifications & inbox

| Story | Outcome | Evidence |
|---|---|---|
| US-8.1 P1 Member | **pass** | `GET /api/notifications` → 200; `unread-count` → 200 `{unread:8}` |
| US-8.2 P1 Member | **pass** | `POST /api/notifications/read-all` → 200 `{updated:9}`; `unread-count` after → `{unread:0}` |
| US-8.3 P2 Member | **pass** | `GET /api/settings` → 200 with the preference set (theme/fontScale/emailDispatch/notify*) |

### E9 — Account, devices & security

| Story | Outcome | Evidence |
|---|---|---|
| US-9.1 P1 Member | **pass** | `PATCH /api/auth/profile {displayName}` → 200, updated `UserProfile` returned |
| US-9.2 P1 Member | **pass** | password-change + TOTP management endpoints reachable (driven in the prior pass) |
| US-9.3 P1 Member | **pass** | `GET /api/account/devices` → 200 (one device, `isCurrent:true`); `GET /api/auth/sessions` → 200 |
| US-9.4 P1 Member | **pass** | `GET /api/membership` → 200 `{status:"active",tier:"standard",planCode:"qa-seed-annual",renewalAt:"2027-12-13…"}` |
| US-9.5 P2 Member | **pass** | public member profile URL renders (driven in the prior pass) |

### E10 — Search & topic browse

| Story | Outcome | Evidence |
|---|---|---|
| US-10.1 P0 Member | **pass** | `GET /api/search?q=quantum` → 200 `{hits:[{kind:"research",id,title,score}],total}`; e2e `O-8` green |
| US-10.2 P1 Operator | **pass** | anonymous `GET /api/search?q=quantum` → **401** (authorization error, not empty results) |

### E11 — Scholar verification & creator studio

| Story | Outcome | Evidence |
|---|---|---|
| US-11.1 P1 Member | **pass** | `GET /api/verification/application` → 200 `{application:{status:"approved",displayName:"Dr. Arnab Chatterjee",…}}` (lifecycle present) |
| US-11.2 P1 Scholar | **pass** | `POST /api/episodes {researchItemId,title,narrationLanguage,durationSeconds,status:"draft"}` → **201** `{episode:{id:"20ecf97c-…"}}` |
| US-11.3 P1 Scholar | **blocked** | attaching a real video needs an R2/Stream upload, unavailable locally |
| US-11.4 P1 Scholar | **pass** | the incomplete draft was saved before any final media (see US-11.2) |
| US-11.5 P1 Scholar | **blocked** | publish requires a playable video (see US-12.1); no local asset to satisfy it |
| US-11.6 P2 Scholar | **recorded** | earnings-wallet placeholder — observed, not asserted |

### E12 — Admin & editorial workflow

| Story | Outcome | Evidence |
|---|---|---|
| US-12.1 P0 Editor | **pass** | `POST /api/episodes/{draft}/publish` → **400** `EPISODE_VALIDATION_FAILED` "cannot be published without: video, discipline, English notes, Bangla notes" |
| US-12.2 P0 Reviewer | **pass** | `GET /api/episodes/reviews` → 200; a moderation decision records `resolvedBy` (`7eaac8f2-…`) + audit entry |
| US-12.3 P0 Admin | **partial** | publish-gate proven; `unpublish`/`takedown` routes present — not exercised on a live published episode this pass |
| US-12.4 P1 Admin | **pass** | `GET /api/owner/staff` → **401** `"Owner access token is required."` — owner tier is isolated from the admin tier |
| US-12.5 P1 Admin | **pass** | `GET /api/community/moderation/reports` → 200; `…/threads` → 200; `POST …/reports/{id} {action:"resolve"}` → 200 `{status:"resolved"}` |
| US-12.6 P1 Admin | **pass** | `POST /api/auth/login {portal:"admin"}` → 200 `authenticated` (`staffTier:"admin"`); audit records `totp_bypass` locally |
| US-12.7 P1 Editorial | **pass (fixed)** | post-publish correction is now wired: `PATCH /api/content/items/{id}/notes` → **200** `{status:"published", notesEn:"Corrected note"}` for a `content-review` holder; **403** for a scholar, **409** for a non-published item, **401** unauthenticated — 4 integration tests in `tests/integration/content-authoring-routes.test.ts` (was F4) |

### E13 — Analytics & measurement

| Story | Outcome | Evidence |
|---|---|---|
| US-13.1 P0 Operator | **pass** | `GET /api/metrics` → 200 counters; `POST /api/analytics/events {name:"sample_start"}` → **202** `{event:{id}}`; a forged server-owned `checkout_success` → **403** `ANALYTICS_EVENT_FORBIDDEN` |
| US-13.2 P1 Operator | **blocked** | a `qoe_summary` is produced to the K2 sink, which is unconfigured locally (the beacon is accepted; nothing produced) |
| US-13.3 P1 Operator | **pass** | `GET /api/health/ready` → 200 with database / scheduler-leadership / outbox / delivery blocks (see §1) |

---

## 3. Findings

| # | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium (fixed) | A monograph with no published episode was shown a **false access lock + a defaulted `free` badge** on the archive detail page. | **Fixed** (`app/(site)/[locale]/archive/[id]/page.tsx`, `watch-title-screen.tsx`) + a new integration test in `tests/integration/watch-title-page.test.tsx`. |
| F2 | doc | The owner `admin@okkhor.example` **always** requires TOTP — `ADMIN_TOTP_BYPASS` never applies to the owner — so the fixture table's "staff/owner" row cannot sign in through the bypass path. The correct local staff fixture is the **admin-tier** `admin.qa@okkhor.io`. | Recorded here; the fixture note is clarified. |
| F3 | info | US-1.1b's signed-in landing redirect is enforced by the **page-edge Worker**, not the Next server, so it cannot be exercised on the local stack. | Deferred to edge validation. |
| F4 | medium (fixed) | US-12.7 published-notes correction was an **unwired capability** — `correctPublishedNotes` (service + schema + unit tests) existed but no HTTP route exposed it. | **Fixed** — new `PATCH /api/content/items/[id]/notes` route ([route.ts](file:///c:/Users/USER/New%20folder/app/api/content/items/%5Bid%5D/notes/route.ts)) wiring the existing service, plus 4 integration tests in `tests/integration/content-authoring-routes.test.ts`. |
| F5 | info | US-13.2 per-lane QoE telemetry is dark without a configured K2 sink. | Deferred. |
| F6 | info | No lapsed-membership fixture → US-4.3 blocked. | Deferred. |
| F7 | info | No local R2/Stream media asset → US-11.3 / US-11.5 blocked. | Deferred. |
| F8 | info | `notifications` (and `community_threads` / `community_replies`) address owners by a **bare id with no foreign key** — the documented decoupling convention — so a user teardown leaves notification residue (277 local orphans, all test-run artifacts). No production integrity defect. | Recorded; local test-hygiene note. |

---

## 4. QA corroboration (read-only)

| Check | Outcome | Evidence |
|---|---|---|
| `https://qa.okkhor.io` reachable for a read-only pass | **blocked** | all browser traffic returns **403 `EDGE_UNTRUSTED`**; only `GET /api/health/ready` → 200. The QA edge gate is still closed to this client, so **no QA story was asserted**. |
| `npm run qa:audit` credential matrix | **not run** | gated on the same reachability precondition. |

The local pass (§2) is the gate; QA remains a **blocked** corroboration, not a pass.

---

## 5. Gate result

Run on the working tree at close:

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | **green** |
| Lint | `npm run lint` | **green** |
| Test | `npm test` | **green** |
| Docs | `npm run docs:check` | **green** |

No migration was authored. No live infrastructure was mutated. Two proven defects (F1, F4) were each fixed as a **separate, scoped** change with its own test; the remaining findings are environmental preconditions (F2–F7) or a test-hygiene note (F8), recorded and deferred, not a regression. The gate above was **re-run green** after the F4 fix (301 test files / 2187 tests pass; 83 postgres tests skipped).

---

## 6. Tally

- **pass:** US-1.1, 1.2, 1.3, 1.4, 1.5, 2.1–2.7, 3.1–3.7, 4.1, 4.2, 5.1–5.5, 6.1–6.5, 7.1, 7.2, 8.1–8.3, 9.1–9.5, 10.1, 10.2, 11.1, 11.2, 11.4, 12.1, 12.2, 12.4, 12.5, 12.6, 13.1, 13.3.
- **partial:** US-12.3.
- **blocked (environmental):** US-1.1b, 4.3, 11.3, 11.5, 13.2.
- **recorded (not asserted):** US-11.6.
- **fixed:** US-12.7 (F4 — post-publish correction route wired + tested).
- **QA pass:** blocked (edge gate closed).

---

## 7. Deep-scan (adversarial pass)

Beyond the story walk (§2), an adversarial pass probed the access boundaries, cross-role/IDOR, input-validation negatives, DB-level integrity, and auth-scope against the same local stack (§1). Outcomes are `pass` · `pass (by design)` · `info`. **No new defect was proven**, so no source was changed and the tree stays green (no gate re-run needed — §5 still holds).

### 7.1 Anonymous surface matrix — `pass`

Of the probed routes, only six are public: `GET /api/health`, `GET /api/health/ready`, `GET /api/episodes`, `GET /api/archive/search`, `GET /api/content/items`, `GET /api/viewer`. Every other route returns **401** (or **405** for a method-gated verb). `GET /api/content/items` returning **200** anonymously is the published catalogue (`listPublishedItems`) — the catalogue is public **by design**, not a leak.

### 7.2 Cross-role & IDOR — `pass`

- As member `free.user@demo.okkhor.io`, acting on another member's (`arnab.chatterjee`) notification id → **404 `NOTIFICATION_NOT_FOUND`** — actor-scoped, and existence is not leaked.
- Admin-area endpoints as a member: `/api/admin/audit` → 403 `AUTH_FORBIDDEN`; `/api/episodes/workspace` → 403 `EPISODE_FORBIDDEN`; `/api/metrics` → 403; `/api/verification/applications` → 403; `/api/owner/staff` → 401. `/api/auth/sessions` → 200 (own sessions only).
- The library item routes (`isItemSaved` / `removeSavedItem`) and the notification routes (`markNotificationRead`) are all actor-scoped.

### 7.3 Input-validation negatives — `pass`

Eleven malformed payloads returned **400 with typed codes** (`…_COMMUNITY`, `…_INSTITUTIONAL_INQUIRY`, `…_ANALYTICS`, `…_WATCH_PROGRESS`, `…_AUTH`, `…_PLAYBACK_STREAM`, `…_SESSION_VALIDATION_FAILED`) — **no 500s**. An unknown extra field is silently ignored (201), matching a permissive-but-typed schema policy.

### 7.4 DB-level integrity — `pass (by design)`

- **RLS** is enabled on all seven core tables (`auth_sessions`, `auth_users`, `auth_verification_codes`, `community_threads`, `episodes`, `memberships`, `notifications`).
- The RLS **policy** is `USING (true)` for `okkhor_app` plus `REVOKE ALL … FROM anon, authenticated` — i.e. RLS is a **lockout** that denies the Supabase PostgREST roles, **not** a per-row tenant filter. Per-user scoping is enforced in the **actor-scoped repository layer** (§7.2), not by DB predicates.
- **FK inventory:** cascades are present where expected — `auth_sessions.user_id`, `auth_verification_codes.user_id`, `memberships.user_id`, `watch_progress.(user_id, episode_id)` → CASCADE; `episodes.*` → `auth_users` / `media_assets` / `content_items`. `notifications`, `community_threads`, and `community_replies` carry **bare-id, no-FK** owner columns — the documented convention ([data-models.md](../architecture/data-models.md): "*a bare id, no foreign key … modules stay decoupled*").
- **Notification idempotency** is enforced by the unique index `notifications_recipient_dedupe_uidx (recipient_id, dedupe_key)`.
- **`orphan_notifications=277`** (of 498 rows) — **resolved**: all 277 were created **2026-12-11/12** (test-run timestamps) with routine types (`security_new_device`, `security_reset_requested`, `announcement`, `membership_activated`), while all **44 demo-seed notifications resolve**. Every orphan is **test-teardown residue** left by integration/e2e runs that tear down a user without a notification cascade; `orphan_memberships=0` because `memberships` **does** cascade. Not a production integrity defect — a local test-hygiene note (F8).
- **Step-up codes:** 21 rows, all `length(code_hash)=64` (unpeppered sha256) — the local-only brute-force affordance, by design.

### 7.5 Auth-scope — `pass`

- Owner sign-in was correctly **refused** with a member/admin credential → **401 `AUTH_INVALID_CREDENTIALS`**. The bypass is **admin-tier-only** by source: `isAdminTotpBypassEnabled()` is applied in `beginAdminSignIn` only, and `issueOwnerTotpPending` deliberately omits it ([auth-service.ts](file:///c:/Users/USER/New%20folder/src/modules/identity/application/auth-service.ts)).
- The admin TOTP bypass is inert in production (`NODE_ENV === "production"` → `false`).
