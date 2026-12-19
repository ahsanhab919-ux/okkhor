# Okkhor — Testing Playbook

**Date:** 2026-12-13
**Status:** Living reference
**Owner:** QA
**Related:** [user-stories-design.md](../superpowers/specs/2026-12-12-user-stories-design.md) (the stories below), [credentials.md](credentials.md) (QA credentials), [testing-playbook-design.md](../superpowers/specs/2026-12-13-testing-playbook-design.md) (this playbook's design), [phase-verification report](../archive/reports/2026-12-13-phase-verification.md)

This playbook is the step-through reference for the product's user stories. For every story it names the **precondition**, the **driver**, the **steps**, the **expected result**, and where the **evidence** lands — so a recheck is a checklist, not an improvisation.

---

## 1. How to read a row

| Field | Meaning |
|---|---|
| **Story** | `US-x.y` and its priority (`P0` launch-blocking · `P1` launch-adjacent · `P2` post-launch) |
| **Persona** | Visitor · Learner · Scholar · Editor/Reviewer · Admin · Operator |
| **Precondition** | the state the story needs (anonymous, trusted device, active membership, staff role…) |
| **Driver** | `route` (HTTP/CLI probe) · `e2e` (existing Playwright spec) · `devtools` (live Chrome DevTools MCP) |
| **Steps** | the concrete actions |
| **Expected** | the observable acceptance result |
| **Ev.** | evidence pointer (screenshot/snapshot path or command + result) |

Outcomes are recorded as `pass` · `fail` · `blocked` (unmet precondition).

---

## 2. Environments

### 2.1 Local (the gate) — dockerized Supabase + Next.js

```powershell
npm run supabase:start        # dockerized Supabase, ports 643xx
npm run db:role:local         # create the okkhor_app runtime role
npm run db:migrate            # apply migrations (MIGRATION_DATABASE_URL owner)
npm run db:seed-demo          # demo episodes + users
npm run db:bootstrap-admin    # admin@okkhor.example
npm run dev                   # next dev --turbopack → http://localhost:3000
```

Health gate: `GET http://localhost:3000/api/health/ready` → **200**.

### 2.2 QA (read-only corroboration)

- Target `https://qa.okkhor.io`; credentials per [credentials.md](credentials.md) (never store the value — reference the Doppler key).
- `npm run qa:audit` — live credential/role audit; every fixture must show `pass`, exit 0.
- No mutation, no fail-open drill against QA in this pass.

### 2.3 Local fixture credentials

Local development runs without Doppler; fixtures come from `.env.local`. **Never paste the value into evidence.**

| Role | Email | Password source (`.env.local` key) | Notes |
|---|---|---|---|
| Staff / owner | `admin@okkhor.example` | `BOOTSTRAP_ADMIN_PASSWORD` | `ADMIN_TOTP_BYPASS=true` locally, so no authenticator needed |
| Member (free) | a `*@demo.okkhor.io` user | `DEMO_SEED_PASSWORD` | no membership → paywall paths |
| Member (paid) | a `*@demo.okkhor.io` user with a membership row | `DEMO_SEED_PASSWORD` | subscribe via seed or the plan flow |
| Scholar | a demo user with an `approved` `scholar_verifications` row | `DEMO_SEED_PASSWORD` | studio / author stories |

Member sign-in normally issues an email step-up on an unrecognised device. Locally, either run `npm run qa:trust-device` (against QA) or drive step-up through the MCP, or reuse a warm browser profile that already holds `okkhor_device`.

---

## 3. Recheck protocol

1. Set the story's **precondition**.
2. Execute the **steps** with the listed **driver**.
3. Compare the observed result to **expected**.
4. Record `pass` / `fail` / `blocked` and the **evidence** pointer.
5. A `fail` is written up as a finding — never silently retried into a pass.

---

## 4. Story matrix

### E1 — Discovery & opening surface

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-1.1 P0 | Visitor | anonymous | devtools + e2e `O-1` | open `/` | hero + featured/curated episodes render; each marked **free** or **members-only** | O-1 result; MCP snapshot |
| US-1.1b P0 | Learner | signed-in member | devtools | open `/` while signed in | routed to the member home desk, not the public landing | MCP snapshot |
| US-1.2 P0 | Visitor | anonymous | e2e `O-2` | open the Watch catalogue | only `published` items list; responsive/touch-navigable | O-2 result |
| US-1.3 P1 | Visitor | anonymous | devtools | open a facet page (category/discipline/tag); open an unknown facet | only items carrying that facet; unknown facet → empty state, not an error | MCP snapshots |
| US-1.4 P1 | Visitor | anonymous | devtools | open `/en` and `/bn`; follow in-app links | locale in the URL; links preserve it; notes load independently of the player | MCP snapshots |
| US-1.5 P2 | Institution | anonymous | devtools | open the inquiry desk | inquiry form renders and is reachable from the footer | MCP snapshot |

### E2 — Episode detail & playback

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-2.1 P0 | Visitor | anonymous | e2e `O-3` + devtools | open an episode detail page | player is the primary above-the-fold element; autoplay disabled | O-3 result |
| US-2.2 P0 | Visitor | anonymous | devtools | open an episode; resize wide then phone | title/authors/venue/year/DOI render; paper beside video on wide, immediately below on phone | MCP snapshots |
| US-2.3 P0 | Visitor | anonymous | devtools | inspect the paper block | redistribution-permitted → PDF download; else authorized link + stated conditions | MCP snapshot |
| US-2.4 P0 | Visitor | anonymous | e2e `O-3` | play a designated free sample | playback starts with no sign-in | O-3 result |
| US-2.5 P1 | Learner | signed-in | devtools | open the rendition selector; simulate a failure | lower rendition selectable; visible retry control on failure | MCP snapshot |
| US-2.6 P1 | Learner | signed-in | devtools | toggle research-note language | EN and BN notes render alongside the episode | MCP snapshot |
| US-2.7 P2 | Learner | signed-in | devtools | open captions on an episode declaring a narration language | captions available in the declared language | MCP snapshot |

### E3 — Identity, checkout & membership

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-3.1 P0 | Visitor | anonymous | e2e `O-6`, `O-7` + devtools | register; sign in with valid then invalid creds | valid → session + return to intended destination; invalid → error, no session | O-6/O-7 results |
| US-3.2 P0 | Buyer | anonymous | devtools | open the plan page `/account/plan` | price, currency, access term, renewal terms visible before payment | MCP snapshot |
| US-3.3 P0 | Buyer | anonymous | e2e `O-11` + devtools | start checkout from an episode; complete sign-in | intended episode preserved; return to that episode, not a generic page | O-11 result; MCP snapshot |
| US-3.4 P0 | Buyer | fresh purchase | route + devtools | pay; inspect access state | membership active only after verified payment; pending/failed/expired never unlock paid playback | API result; MCP snapshot |
| US-3.5 P0 | Member | anonymous | e2e `O-12` + devtools | request reset; enter one-time code | reset wizard reaches the code step; code accepted | O-12 result |
| US-3.6 P1 | Operator | local DB | route | replay a payment webhook | exactly one membership record; no double-grant | integration-test result |
| US-3.7 P1 | Member | tier at device cap | route + devtools | sign in on a new device beyond the cap | refused with `AUTH_DEVICE_LIMIT_REACHED`; entry/mid/top caps 1/3/6 | API result |

### E4 — Access enforcement

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-4.1 P0 | Visitor | no active membership | e2e `O-4` + route | request a members-only stream/manifest | server refuses; public preview metadata may stay; paid stream not delivered | O-4 result; API status |
| US-4.2 P0 | Member | active membership | devtools | play a members-only episode | playback succeeds while access is active | MCP snapshot |
| US-4.3 P1 | Lapsed member | expired membership | route + devtools | view public preview; attempt paid playback | previews stay visible; paid playback denied | API result; MCP snapshot |

### E5 — Library & watch progress

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-5.1 P0 | Member | signed-in, paid | devtools | leave mid-episode; return | playback resumes near the last position | MCP snapshots |
| US-5.2 P0 | Member | two signed-in contexts | devtools | advance on context A; open context B | progress follows the account (account-backed) | MCP snapshots |
| US-5.3 P0 | Member | mid-episode | devtools | interrupt, retry | last saved position preserved | MCP snapshot |
| US-5.4 P1 | Member | signed-in | e2e `O-9`, `O-10` | open Library; save/remove an item | saved items list; save then remove works | O-9/O-10 results |
| US-5.5 P1 | Member | in-progress items | devtools | open member home | in-progress episodes shown | MCP snapshot |

### E6 — Community discussions

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-6.1 P1 | Member | signed-in | devtools | open the discussions list | threads list renders | MCP snapshot |
| US-6.2 P1 | Member | signed-in | devtools | create a thread | thread posted and visible | MCP snapshot |
| US-6.3 P1 | Member | signed-in | devtools | reply, upvote, save a thread | actions persist and reflect in UI | MCP snapshot |
| US-6.4 P1 | Member | signed-in | devtools | report a thread | report recorded for moderation | MCP snapshot |
| US-6.5 P2 | Admin | staff | devtools | open the moderation queue | reported threads listed with actions | MCP snapshot |

### E7 — Live sessions

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-7.1 P1 | Visitor | anonymous | devtools | open the sessions page | upcoming/live sessions listed | MCP snapshot |
| US-7.2 P1 | Member | signed-in | devtools | RSVP then cancel | reservation accurate; cancelled state reflected | MCP snapshot |

### E8 — Notifications & inbox

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-8.1 P1 | Member | signed-in | devtools | open the inbox | notifications list + unread badge | MCP snapshot |
| US-8.2 P1 | Member | unread items | devtools | mark one, then all, read | badge decrements to zero | MCP snapshot |
| US-8.3 P2 | Member | signed-in | devtools | open notification preferences | toggles persist | MCP snapshot |

### E9 — Account, devices & security

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-9.1 P1 | Member | signed-in | devtools | edit profile; save | details persist; public identity updated | MCP snapshot |
| US-9.2 P1 | Member | signed-in | devtools | change password; open TOTP settings | password change works; TOTP manageable | MCP snapshot |
| US-9.3 P1 | Member | ≥1 device | devtools | view devices; revoke one | revoked device no longer listed/valid | MCP snapshot |
| US-9.4 P1 | Member | signed-in | devtools | open plan/access | plan, term, access state shown | MCP snapshot |
| US-9.5 P2 | Member | signed-in | devtools | open a public profile URL | public profile renders | MCP snapshot |

### E10 — Search & topic browse

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-10.1 P0 | Member | signed-in | e2e `O-8` + devtools | submit a query | research + threads return with type badges and a sort control | O-8 result; MCP snapshot |
| US-10.2 P1 | Operator | anonymous | route | call the search API anonymously | refused with an authorization error (not empty results) | API status |

### E11 — Scholar verification & creator studio

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-11.1 P1 | Member | signed-in | devtools | apply for scholar verification | application submitted | MCP snapshot |
| US-11.2 P1 | Scholar | verified | devtools | start a draft from a selected paper | studio draft created from the paper | MCP snapshot |
| US-11.3 P1 | Scholar | studio open | devtools | attach media + metadata | episode holds video, narration language, captions, duration, cover | MCP snapshot |
| US-11.4 P1 | Scholar | studio open | devtools | save an incomplete draft | draft saved before final media | MCP snapshot |
| US-11.5 P1 | Scholar | not under manual review | devtools | publish the episode | publishes directly; under-review authors are held | MCP snapshot |
| US-11.6 P2 | Scholar | studio open | devtools | open the earnings wallet | wallet view (placeholder) — recorded, not asserted | MCP snapshot |

### E12 — Admin & editorial workflow

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-12.1 P0 | Editor | staff, draft missing source/video | route + devtools | attempt publication | publication refused for a draft lacking source details or a playable video | API result; MCP snapshot |
| US-12.2 P0 | Reviewer | staff | devtools | review → request changes / approve | approver + time recorded; decision accountable | MCP snapshot |
| US-12.3 P0 | Admin | staff-owner | devtools | publish / unpublish / take down an episode; route an author to manual review | all succeed; admin retains editorial control | MCP snapshots |
| US-12.4 P1 | Admin | staff-owner | devtools | manage staff permissions | only authorized staff can publish | MCP snapshot |
| US-12.5 P1 | Admin | staff | devtools | moderate reports; manage users | moderation + user actions work | MCP snapshot |
| US-12.6 P1 | Admin | staff | e2e/route + devtools | sign in as admin | TOTP step-up required (local bypass inert under `NODE_ENV=production`) | API result |
| US-12.7 P1 | Editorial | staff | route | correct published notes | **unwired capability** — recorded as deferred unless wired | finding |

### E13 — Analytics & measurement

| Story | Persona | Precondition | Driver | Steps | Expected | Ev. |
|---|---|---|---|---|---|---|
| US-13.1 P0 | Operator | local | route + devtools | trigger a free-sample start, a members-only start, and a resume | launch metrics recorded for each | API/DB result |
| US-13.2 P1 | Operator | local | route | inspect QoE per delivery lane | startup time, rebuffering, completion, lane reported | API result |
| US-13.3 P1 | Operator | local | route | `GET /api/health/ready` | database, scheduler leadership, outbox pending/failed, delivery status reported | API body |

---

## 5. Driver recipes

- **`route`** — a `curl`/`fetch` or CLI probe. Capture the HTTP status + the relevant body field. Examples: `GET /api/health/ready`; anonymous `GET` of the search API (expect 401); `npm run qa:audit` for the credential matrix.
- **`e2e`** — the existing suite: `OKKHOR_BASE_URL=http://localhost:3000 npm run test:e2e:public` (when the target is local, Playwright starts the dev server itself — set `PLAYWRIGHT_WEBSERVER_COMMAND="npm run start"` to run the built standalone instead; the `@member` specs skip without a trusted device; run them via `npm run test:e2e:member`). Corroboration, not the primary driver.
- **`devtools`** — drive the **Chrome DevTools MCP**: `navigate_page` → `take_snapshot` → `click`/`fill` → `take_screenshot`. One screenshot per story, saved with the story id in the name.

---

## 6. Recording outcomes

Each recheck writes a roll-up to `docs/archive/testing-playbook-recheck-<date>.md`: the story-by-story outcome table (`pass`/`fail`/`blocked` + evidence pointer), the findings list, and the gate result (`typecheck` / `lint` / `test`). A proven defect is captured as a finding and fixed as a separate, scoped change.

## 7. Postman API Testing

Collection: `postman/collections/Okkhor API`; environments in `postman/environments/` (`Local`, `QA`).

- `npm run test:api:lint` � lint the collection (fails on errors).
- `npm run test:api:smoke` � run the collection against Local (needs the local app/Supabase up).
- `npm run test:api:qa` � run the collection against QA (read-only corroboration).

Authenticated requests need member credentials. Pass them at run time, never commit them:

```
npm run test:api:smoke -- --env-var member_email=<email> --env-var member_password=<password>
```

Use `-i "<request name>"` after `--` to run a single request.
