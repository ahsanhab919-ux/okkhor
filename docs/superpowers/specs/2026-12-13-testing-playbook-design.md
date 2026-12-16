# Okkhor — Testing Playbook & Browser Recheck

**Date:** 2026-12-13
**Status:** Approved for implementation
**Author:** brainstorming session (user-directed)
**Related:** [user-stories-design.md](2026-12-12-user-stories-design.md) (the stories this playbook steps through), [four-phase-verification-design.md](2026-12-13-four-phase-verification-design.md) (the programme this recheck closes), [docs/qa/credentials.md](../../qa/credentials.md), [docs/qa/README.md](../../qa/README.md), [edge-surface-full-qa design](2026-12-11-edge-surface-full-qa-design.md)
**Scope:** A repeatable, story-by-story testing playbook plus a executed browser recheck (Chrome DevTools MCP) against the dockerized local stack and, read-only, against QA. It adds no product features and changes no source unless the recheck surfaces a real defect.

---

## 1. Context

The four-phase programme (auth → admin CRUD → database layer → CDN) is closed and its milestone notes are recorded in [`2026-12-13-phase-verification.md`](../../archive/reports/2026-12-13-phase-verification.md). The governing request now is a **recheck**: prove that the product's own user stories still hold, end to end, through a real browser, on the stack the team actually runs — the **dockerized Supabase + Next.js stack at `http://localhost:3000`** — and corroborate read-only against QA.

Exploration established:

| Fact | Source |
|---|---|
| 13 epics, ~50 stories (`US-1.1 … US-13.3`), priorities P0/P1/P2 | [user-stories-design.md](2026-12-12-user-stories-design.md) |
| An existing browser suite: 12 Playwright specs `tests/e2e/o-1 … o-12` | `tests/e2e/**`, [playwright.config.ts](../../../playwright.config.ts) |
| A QA credential matrix for all five role categories | [docs/qa/credentials.md](../../qa/credentials.md) |
| No playbook document exists | `docs/**/*playbook*` → none |
| The Chrome DevTools plugin + MCP is available | `trae-remote-official:chrome-devtools` |

The user confirmed three choices that shape this design: target **local first, then QA**; scope **all stories E1–E13**; deliverable **a playbook doc + an executed recheck with recorded evidence**.

### 1.1 Governing constraints (carried in force)

- **Tree stays green.** `npm run typecheck`, `npm run lint`, `npm test` pass at close. *"A task that leaves the tree red is not finished."*
- **No migrations authored** without explicit instruction.
- **No live infrastructure mutated.** Local is the gate; QA is read-only.
- **Source changed only to fix a defect the recheck proves.** A playbook is documentation, not code.

---

## 2. Decision log

| # | Decision | Choice |
|---|---|---|
| P1 | Environments | **Dockerized local (`localhost:3000`) as the gate; QA read-only corroboration** |
| P2 | Story scope | **All stories E1–E13**, ordered P0 first |
| P3 | Deliverable | Playbook doc **plus** an executed recheck with per-story evidence |
| P4 | Driver model | **Tiered hybrid** — each story gets the cheapest *sufficient* driver |
| P5 | Defect handling | Playbook is doc-only; a proven defect becomes a **separate, scoped fix** |
| P6 | Red-tree rule | `typecheck` / `lint` / `test` green at close |

---

## 3. Design

### 3.1 The playbook artifact — `docs/qa/testing-playbook.md`

A single living document, the authoritative step-through reference for the product's stories.

- **Preamble** — purpose, the two environments, how to read a row, and the recheck protocol.
- **Environment setup** — the exact commands to stand up the local stack (Supabase, app role, migrate, seed, `dev`) and the QA preconditions.
- **Credential map** — points at [`docs/qa/credentials.md`](../../qa/credentials.md); adds the **local fixture table** (`.env.local`: `admin@okkhor.example` / `OkkhorAdmin2026` as staff-owner with `ADMIN_TOTP_BYPASS=true`; demo users / `OkkhorDemo2026`).
- **Story matrix** — one row per story `US-x.y`, grouped by epic, P0 first within each:

  | Column | Meaning |
  |---|---|
  | Story | `US-x.y` + the P0/P1/P2 priority |
  | Persona | Visitor / Learner / Scholar / Editor / Admin / Operator |
  | Precondition | seed/state the story needs (anonymous, trusted device, active membership, staff role…) |
  | Driver | `route` / `e2e` / `devtools` (see §3.2) |
  | Steps | the concrete actions |
  | Expected | the observable acceptance result from the story's acceptance criteria |
  | Evidence | where the proof lands (§3.4) |

- **Driver legend.**
  - `route` — an HTTP/API or CLI probe (e.g. `npm run qa:audit`, a direct `POST /api/auth/login`).
  - `e2e` — an existing Playwright spec `tests/e2e/o-*` (corroboration).
  - `devtools` — driven live through the **Chrome DevTools MCP** (sign-in forms, step-up/TOTP, gating UX, admin-console CRUD, playback, locale/URL).

### 3.2 The recheck method (local first, then QA)

**Local (the gate):**
1. Stand up the dockerized stack — `npm run supabase:start`, `npm run db:role:local`, `npm run db:migrate`, `npm run db:seed-demo`, `npm run db:bootstrap-admin`; then `npm run dev`.
2. Confirm health: `GET /api/health/ready` → 200.
3. Drive every P0 story through the Chrome DevTools MCP against `http://localhost:3000`; corroborate the O-1…O-12 flows with `OKKHOR_BASE_URL=http://localhost:3000 npm run test:e2e:public`.
4. Run the `route` probes for API-level stories.

**QA (read-only corroboration), only if reached:**
- `npm run qa:audit` and the public e2e suite against `qa.okkhor.io`. No mutation, no drill.

### 3.3 Recheck protocol (per story)

For each story: set the prerequisite state → execute the steps → compare to expected → record `pass` / `fail` / `blocked` with the evidence pointer. A `fail` is captured as a finding, not silently worked around; a `blocked` records the unmet precondition (e.g. a credential the environment does not hold).

### 3.4 Evidence & reporting

- Per-story evidence: the MCP snapshot/screenshot artifact path, or the command + observed result.
- Roll-up: **`docs/archive/testing-playbook-recheck-2026-12-13.md`** — the story-by-story outcome table, the findings list, and the gate result.

### 3.5 Gate / definition of done

1. `docs/qa/testing-playbook.md` covers every E1–E13 story.
2. Every P0 story executed on the local stack (P1 where feasible); QA corroboration recorded.
3. Every story outcome recorded; findings listed.
4. Tree green: `typecheck` / `lint` / `test`.
5. No migration authored; no live infrastructure mutated.

---

## 4. Files

- **Create** `docs/superpowers/specs/2026-12-13-testing-playbook-design.md` — this design.
- **Create** `docs/qa/testing-playbook.md` — the playbook.
- **Create** `docs/archive/testing-playbook-recheck-2026-12-13.md` — the executed recheck evidence.
- **Modify** source **only** if the recheck proves a defect — then as a separate, scoped fix with its own tests.

---

## 5. Out of scope

- New product features; phase-two scholar publishing.
- Authoring migrations.
- Live Cloudflare / operator configuration and any mutation of QA or production.
- Replacing the existing Playwright suite — it is used as corroboration, not removed.
