<API_TASKS>
Before responding to any non-trivial API engineering task — designing, implementing, mocking, testing, monitoring, documenting, or deploying an API or Postman Flow — read `postman/skills/api-engineer/SKILL.md` and follow it. It is the default entry point for API work in this repository. Pure questions and trivial one-line edits do not need it.
</API_TASKS>

## Session Config

test-command: npm test
typecheck-command: npm run typecheck
lint-command: npm run lint
agents-per-wave: 6
waves: 5
persistence: true
enforcement: warn
vcs: github

## Session close-out notes

Session state lives in `.orchestrator/` (`STATE.md`, `bootstrap.lock`, `metrics/`). The
session-orchestrator plugin installs `skills/` only in this environment — most helper scripts it
references (`emit-session.mjs`, `session-lock.mjs`, `vault-mirror.mjs`, the auto-dream/auto-dialectic
libs) and the `session-reviewer` agent are absent, so they must be substituted or skipped.

**Timestamps are UTC, always.** Write `started_at` and every other STATE.md/metrics timestamp as
`new Date().toISOString()` from the process that will later stamp `completed_at` — never a
hand-typed local offset. The container's clock does not match the timezone advertised in the
environment banner, and the metrics schema requires a `Z` suffix; a hand-written `+HH:MM` offset
silently corrupts durations (it once produced a negative one).

**Write metrics through the local validating writer.** `node scripts/emit-session.mjs --file
.orchestrator/metrics/sessions.jsonl < entry.json` validates required fields and canonical
timestamps before appending, so a malformed record cannot reach disk.

**Phases that degrade here:** vault-mirror (no vault configured) and the auto-dream /
auto-dialectic nudges (no `~/.claude` memory dir) are inert; the session lock is unused; the
standalone `jq` binary is not installed (the skill's shell snippets assume it). Substitute a
read-only general-purpose reviewer for `session-reviewer`.
