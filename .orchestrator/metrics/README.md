# Metrics

- `learnings.jsonl` — session-scoped learnings (confidence-weighted patterns).
  Managed by the `/evolve` skill.
- `sessions.jsonl` — per-session execution summaries.
  Written by `/close` via session-end.

**Do NOT gitignore** — these files are project artifacts intended to persist
across sessions and contributors.
