# Operational Calendar Model and Readiness Checklist

- Status: `Implemented`
- Related ADR: `ADR-008` (Adopt Calendar-Aware Predictive Operations)
- Owner: `Engineering Lead` (calendar owner — see §9, assigned `2026-11-29`)
- Handbook: `ENGINEERING_HANDBOOK.md` §13.1–13.3

## 1. Purpose

`ADR-008` decision: keep an explicit, durable calendar of known regional demand events and
use it to trigger pre-emptive readiness preparation ahead of predicted peaks.

Its rollout plan is deliberate about sequencing:

> Step 2. Do not build a scheduling or automation system yet; **first record the calendar
> model and the readiness checklist in durable, reviewable form.**

This document is that record. It defines the calendar event model, the rules that decide when
an event triggers readiness, and the readiness checklist the team executes. No code, table, or
scheduler is created here — those are Steps 3–6, triggered when the first real workload lands.

The operating runbook that executes this model lives in
[`docs/runbooks/regional-readiness.md`](../runbooks/regional-readiness.md).

## 2. Scope

**Applies to** (`ADR-008`):

- triggering readiness reviews and 24-hour readiness checks before known peaks
- warming caches and critical manifests ahead of predicted demand
- validating queue depth and cache hit targets before peak
- scheduling the reduction of risky background jobs around known windows
- informing operational communication about upcoming peak periods

**Does not apply to**:

- durable data ownership → `PostgreSQL`, `ADR-004`
- recommendation ranking and content selection → `Qdrant`, `ADR-006`
- incident response → the existing severity and on-call process
- offline behaviour → `ADR-007`
- autonomous user-visible degradation → requires an explicit human decision

## 3. Calendar Event Model

Every calendar entry is durable operational data (`ADR-004`), not a constant or a spreadsheet
cell. The fields below are the minimum `ADR-008` requires plus the operational metadata needed
to keep the calendar current.

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | string (UUID) | yes | Stable identifier |
| `name` | string | yes | Human label, e.g. `Eid-ul-Fitr 2027` |
| `windowStart` | string (ISO-8601) | yes | Start of the expected demand window |
| `windowEnd` | string (ISO-8601) | yes | End of the expected demand window |
| `timezone` | string (IANA) | yes | Timezone the window is expressed in; recorded, never implied |
| `region` | string | yes | Geographic scope, e.g. `BD`, `BD+IN-east`. Never derived from user-level tracking |
| `recurrence` | enum | yes | `none` \| `annual` \| `monthly` \| `weekly` \| `custom` |
| `recurrenceRule` | string | no | Required when `recurrence != none`; human-readable expansion rule |
| `confidence` | enum | yes | `low` \| `medium` \| `high` |
| `expectedImpact` | enum | yes | `low` \| `medium` \| `high` |
| `criticalPaths` | string[] | no | Which of auth / playback / progress / subscription the peak stresses |
| `expiresAt` | string (ISO-8601) | ad hoc only | When an ad hoc entry stops being trusted |
| `owner` | string | yes | Who maintains this entry |
| `notes` | string | no | Context, prior-year observations |

### 3.1 Field rules

- **Timezone.** Every window carries an explicit IANA `timezone`. The default for the primary
  region is `Asia/Dhaka`; it is a default, not an assumption — an event that spans another
  region records its own.
- **Recurrence.** Recurring events (Eid, exam season) use `recurrence` +
  `recurrenceRule` and are materialized into concrete windows when the system is built
  (`ADR-008` Step 3). Eid dates are lunar and must be set per year, not extrapolated from a
  fixed annual offset.
- **Confidence.** `ADR-008` requires ad hoc events to carry confidence. Recurring, known
  events are normally `high`. Concrete guidance:
  - `high` — date and impact are known (Eid, exam season, Friday shifts).
  - `medium` — date known, impact uncertain (a scheduled campaign).
  - `low` — suspected spike, e.g. an early viral signal; must have `expiresAt`.
- **Impact.** `expectedImpact` sets readiness intensity (how many checklist steps run, how
  early readiness begins). It does not by itself authorize any degradation.
- **Expiry.** Every ad hoc entry (`recurrence: none`) must have `expiresAt`. Stale entries
  create false confidence, which `ADR-008` names as a negative consequence.
- **No personal data.** Entries are internal operational data. `region` is geographical only
  and must not be derived from user tracking (`ADR-008` security impact).

## 4. Trigger Rule

An event triggers readiness when the current time enters its **readiness lead window**:

```
readinessStart = windowStart - leadTime(confidence, expectedImpact)
```

- The floor is the handbook's **24-Hour Readiness Rule** (§13.2): readiness checks begin **at
  least** 24 hours before `windowStart`.
- `leadTime` may be longer for `expectedImpact: high` (for example 72 hours) but never shorter
  than 24 hours.
- Low-confidence ad hoc events may open a readiness review early; `ADR-008` is explicit that
  prediction is conservative: *a false positive costs one readiness review, while a false
  negative costs an outage.*

Only events at or above the agreed confidence threshold open a readiness review; below that
they are recorded and watched (see §8).

## 5. Readiness Checklist

Executed from `docs/runbooks/regional-readiness.md`. The checklist content is fixed here so
the runbook and the model cannot drift. Grouped by handbook section.

### 5.1 Pre-window planning (T-72h, impact-dependent)

- [ ] Confirm the calendar event is current and still expected (correct any stale entry).
- [ ] Name the readiness owner and the on-call for the window.
- [ ] Confirm expected impact and the critical paths the peak stresses.
- [ ] Announce the upcoming window to the team (operational communication).

### 5.2 24-hour readiness checks (T-24h, per §13.2)

- [ ] Warm caches and critical manifests.
- [ ] Validate queue depth against its target.
- [ ] Validate cache hit targets (hash route/probe to confirm hits, not misses).
- [ ] Reduce or pause risky background jobs for the window.
- [ ] Confirm observability covers cache hit targets, queue depth, and critical-path health.
- [ ] Confirm rollback/abort path for every automated preparation action (§7).

### 5.3 During the window (§13.3 posture)

- [ ] Preserve auth, playback, progress, and subscription-critical paths first.
- [ ] Shed non-essential writes before shedding critical ones.
- [ ] If recommendations degrade, fall back to trending/editorial content.
- [ ] Prefer degraded continuity over hard failure.

### 5.4 Exit criteria

- [ ] Traffic has returned to the pre-window baseline.
- [ ] Risky background jobs have been restored.
- [ ] Every automated action taken is recorded (what, when, why, reversible?).
- [ ] Any user-visible degradation was backed by a **recorded human decision**.

## 6. Automation Boundary

`ADR-008` limits automation to safe, reversible, pre-approved preparation actions, each
requiring explicit human confirmation at this stage:

- cache warming
- manifest warming
- reducing risky background jobs

Everything else — especially anything that changes user-facing behaviour or sheds a critical
path — is human-decided and recorded. Automation runs under least privilege and must not be
able to bypass authorization or mutate user data.

## 7. Deferral History and the Opened Gate

Per `ADR-008` Step 2, the following were **deferred** until the first workload lands:

- no `Operational Intelligence` module
- no `PostgreSQL` table or migration for calendar events
- no scheduler, recurrence materializer, or notification channel
- no automated cache/manifest warming tooling

Building any of these at that time would have contradicted the ADR.
`ADR_IMPLEMENTATION_GAP_AUDIT.md` recorded this as "deferred by design".

> **Gate opened `2026-11-29`.** The `ADR-008` gate is now **OPENED**: a named calendar owner and a
> named readiness process owner exist (both `Engineering Lead`, §9) and the first real operational
> workload has landed (§12). Steps 3–6 are therefore **authorized** and are being delivered as
> workstream **W2**. The historical deferral above is retained as context; it is no longer the
> current state.

Steps 3–6 are now **implemented** as workstream **W2**:

- the `operational-calendar` module at `src/modules/operational-calendar/**` (layered
  `domain → application → infrastructure → api` per `ADR-001`; API-only, so it has no `ui`
  island or page) — **done**
- the `operational_calendar_events` and `operational_calendar_actions` `PostgreSQL` tables
  (§10) — **done** (migration `20261129220000_create_operational_calendar.cjs`)
- the readiness view derived from the trigger rule (§4), served at
  `GET /api/operational-calendar/readiness` — **done**
- reversible, human-confirmed preparation actions (§6), served at
  `GET`/`POST /api/operational-calendar/actions` — **done**
- the operating runbook (`docs/runbooks/regional-readiness.md`) — already recorded
- tests for event windows, timezone handling, and the readiness checklist steps —
  **done** (`tests/unit/operational-calendar-readiness.test.ts`,
  `tests/integration/operational-calendar-routes.test.ts`)

Steps 3–6 above concern the **calendar** itself. Separately, W2 also delivered the minimal **recurring
job runner** the `ADR-008` model implies — the scheduling seam that lets an advisory, opt-in
behaviour run on a clock. It lives in the composition root, **not** in the `operational-calendar`
module (which stays API-only and untouched):

- `app/scheduler/recurring-job-runner.ts` — cadence only: a fixed tick, a per-job interval guard, no
  overlap of the same job, and per-job failure isolation; the last-attempt map is in-memory and resets
  on restart, so it is never a correctness guarantee.
- `app/scheduler/scheduled-jobs.ts` — the schedule; currently one job, `weekly-roundups`, on a
  one-ISO-week interval.
- `instrumentation.ts` — starts the runner once per server boot, behind one positive guard whose first
  term is `process.env.NEXT_RUNTIME === "nodejs"` (so the edge compilation dead-code-eliminates the
  Node-only producer graph) and skipped during the production build phase or when
  `OPERATIONAL_SCHEDULER_ENABLED = false`.

The runner makes **no** user-visible change on its own and performs **no** autonomous action — it
only triggers the opt-in weekly digest producer (W1.1). It does not warm a cache, warm a manifest, or
reduce jobs; those remain the human-confirmed, reversible actions above.

## 8. Illustrative Entries

Provided for shape only; not authoritative dates.

| name | windowStart (Asia/Dhaka) | region | recurrence | confidence | expectedImpact |
| --- | --- | --- | --- | --- | --- |
| `Eid-ul-Fitr <year>` | per-year lunar date | BD | annual | high | high |
| `Eid-ul-Adha <year>` | per-year lunar date | BD | annual | high | high |
| `Friday evening shift` | weekly, Fri | BD | weekly | high | medium |
| `Exam season <term>` | per-term date | BD | annual | high | medium |
| `Viral content spike` | rolling | BD | none (+`expiresAt`) | low | variable |

## 9. Ownership

`ADR-008` requires the calendar and the readiness process to have a **named owner**. As of
`2026-11-29` both roles are assigned:

- Calendar owner: `Engineering Lead`
- Readiness process owner: `Engineering Lead`

The owner keeps entries current, corrects stale ones, and confirms the checklist was run
before each known event.

## 10. Storage (implemented — Steps 3–6)

`ADR-008` Step 3 states the calendar is stored in `PostgreSQL` with `window`, `region`,
`recurrence`, `confidence`, and `expected impact`, exposed through a simple readiness view.
Steps 4–6 cover pre-approved reversible actions, the runbook, and tests for event windows,
timezone handling, and checklist steps. All of these are now built (workstream W2); the
sections below record what shipped.

### 10.1 Delivered deliverables

- **Module** — the new `operational-calendar` module at
  `src/modules/operational-calendar/**`. This is a genuine new module following the `ADR-001`
  layering, not an extension of an existing one.
- **Table** — `operational_calendar_events` in `PostgreSQL` (`ADR-004`), one column per field in
  the §3 field table: `id`, `name`, `window_start`, `window_end`, `timezone`, `region`,
  `recurrence`, `recurrence_rule`, `confidence`, `expected_impact`, `critical_paths`,
  `expires_at`, `owner`, `notes`; plus `operational_calendar_actions` recording each recorded
  reversible action (§6).
- **Readiness view** — derived from the trigger rule in §4
  (`readinessStart = windowStart - leadTime(...)`, floor 24 hours), served at
  `GET /api/operational-calendar/readiness`.
- **Actions** — reversible, pre-approved preparation actions, each behind explicit human
  confirmation (§6), served at `GET`/`POST /api/operational-calendar/actions`.
- **Runbook** — the operating procedure in `docs/runbooks/regional-readiness.md`.
- **Tests** — covering event windows, timezone handling, and the readiness checklist steps
  (`tests/unit/operational-calendar-readiness.test.ts`,
  `tests/integration/operational-calendar-routes.test.ts`).

The migration shipped as `migrations/20261129220000_create_operational_calendar.cjs`, following
the repo's `migrations/<timestamp>_<name>.cjs` convention (the next free timestamp slot after
`20261129200000`).

## 11. Validation Metrics

Per `ADR-008`:

- 24-hour readiness checks occur before every known regional event
- cache warming and hit-target validation happen ahead of peaks, not during them
- no critical-path outage is attributed to an unprepared, known event
- the calendar is current under a named owner, with stale entries corrected
- automated preparation actions are always reversible and always recorded
- no automated action degrades a user-facing surface without a recorded human decision
- readiness work is executed from a documented checklist, not improvised

## 12. Gate Decision Record

Recorded `2026-11-29`.

- **Decision:** the `ADR-008` rollout gate is **OPENED**.
- **Calendar owner:** `Engineering Lead`.
- **Readiness process owner:** `Engineering Lead`.
- **Workload trigger:** the platform's live production workload — 28 shipped product slices
  including live R2 media ingestion (`ADR-003`), payments, journal-club sessions, community, and
  broadcast fan-out to real recipients — plus the recurring regional demand events already in the
  model (Eid, exam season, Friday evening shifts).
- **Date:** `2026-11-29`.
- **Authorization scope:** opening the gate authorizes `ADR-008` rollout Steps 3–6 (the calendar
  module, the `operational_calendar_events` table, the readiness view, the reversible actions, the
  runbook, and the tests), delivered as workstream **W2**. Step 3 onward must remain consistent
  with §6 (Automation Boundary): automation is limited to safe, reversible, human-confirmed
  preparation actions only — no autonomous user-visible degradation and no shedding of critical
  paths.

This decision is also recorded in `docs/runbooks/regional-readiness.md` §3 and in
`ADR_IMPLEMENTATION_GAP_AUDIT.md` §4 (ADR-008) and §7.
