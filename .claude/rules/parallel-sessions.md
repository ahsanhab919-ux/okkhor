# Parallel-Sessions Rule

Vendored rule (session-orchestrator, issue #155).

When multiple agents execute in parallel waves:

- Each task owns a **disjoint file set** — no file appears in two tasks.
- Treat the working tree as shared; never stage or commit files outside your task's file set.
- Do not run repository-wide formatters or codemods while other agents are active.
- If you must touch a shared file (e.g. a barrel export), serialize it — do not parallelize.
- Report file conflicts immediately instead of resolving them silently.
