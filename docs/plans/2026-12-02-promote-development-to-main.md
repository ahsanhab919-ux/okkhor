# Plan: Promote `development` to `main`

Source: branch audit run under the `git-commit` skill, 2026-12-02
Created: 2026-12-02
Status: executed (2026-12-02)

## Summary

A full read-only audit of the repository's branches shows exactly two long-lived branches.
`main` (`edd68d4`) is a **strict ancestor** of `development` (`d48dc00`), which is **142 commits
ahead and 0 behind**. `development` additionally carries one local-only commit that has not reached
the remote. The audit's original claim that no other branch held advance work was based on stale
remote-tracking refs and was wrong — see the correction note under [Branches](#branches).

The house policy (`docs/standards/BRANCH_PROTECTION_RULES.md`, `CONTRIBUTING.md`) forbids direct
commits to `main` and `development` and requires a reviewed, CI-green pull request; it names squash
merge as the preferred strategy and states that release-ready changes **promote from `development`
to `main`**. The observed history already implements this: `main` receives squashed
`promote: … to main (#N)` commits, after which `development` is back-merged with
`Merge remote-tracking branch 'origin/main' into development`.

This plan promotes `development` to `main` through that same PR path. It does **not** touch the
uncommitted working tree, which stays held on `development` for further verification.

## Audit findings (the "audit everything" step)

### Branches

| Branch | Tip | Relationship to `main` |
| --- | --- | --- |
| `development` (HEAD, current) | `d48dc00` | 142 ahead / 0 behind |
| `main` | `edd68d4` | strict ancestor of `development` |
| `origin/development` | `725a6ed` | 1 behind local `development` |
| `origin/main` | `edd68d4` | equals local `main` |

- `git merge-base main development` = `edd68d4` = `main` ⇒ the two trees are linearly related and
  the promotion cannot conflict.
- `git branch` (local) listed two branches at audit time, but that was not the whole picture.
  **Correction:** a later `git fetch --prune` revealed four remote `feature/*` branches
  (`chore/integrate-feature-work` plus three others) that did hold advance work, so the pre-fetch
  inventory above and the original "sole holder" claim were incomplete. That work was integrated
  into `development` via PR #199 and the four branches were then deleted. After integration,
  `development` *is* the sole holder of the combined advance work.

### Advance work on `development`

142 non-merge-equivalent commits, `git diff --stat main..development` = **267 files, +25,104 / −1,296**.
Highlights (newest first): hero-billboard spec (`d48dc00`, local only), motion system + route
transitions + brand loader, app icon set/web manifest/OG, sign-in rebuild, paper-backed episode
catalog + player, `next/image` WebP cover pipeline, brand/asset ecosystem, video-first Watch
surface, episode domain/API/migrations/seed/admin studio, plus docs/specs.

### Working tree — held, must NOT be promoted

`git status --porcelain` = **15 modified (+730 / −211)** and **15 untracked** files. This is the
watch-resume + telemetry + analytics + F1–F5 work, still under *"Hold — do more verification"*:

- Modified: `watch-player.tsx` (+390), `analytics-screen.tsx` (+141), `auth-service.ts` (+34),
  `consumer-shell.tsx`, `watch-title-screen.tsx`, `content-service.ts`, `content-repository.ts`,
  `media-types.ts`, `library-errors.ts`, `announcement-authorization.ts`, `scholar-os/types.ts`,
  `package.json` / `package-lock.json`, three docs, two tests.
- Untracked: new `src/modules/watch-progress/` module (9 files), `app/api/watch/` (2 routes),
  `scripts/start-standalone.mjs`, `tests/unit/watch-progress.test.ts`,
  `tests/integration/watch-progress-routes.test.ts`, and two docs (the watch-resume slice and the
  hero-billboard plan).

Because this work is **uncommitted**, it exists only in `development`'s working tree; a merge of
the branches cannot carry it into `main`. It must stay uncommitted throughout.

### Secrets

Clean. `.env.local` is ignored (`git check-ignore` → `.gitignore:22:.env.*`). None of the 15
untracked files match `.env` / credential / secret / `.pem` / `.key` / token patterns.

### CI and policy gates

`.github/workflows/ci.yml` runs six jobs on every PR: `repository-standards`, `static-analysis`
(lint + typecheck), `tests` (`npm run test:ci`), `postgres-integration` (migrations up, redo,
`db:verify:postgres`, idempotent admin bootstrap, `test:postgres`), `build`, and `dependency-audit`
(`npm audit --audit-level=high`). `main` requires a PR, ≥1 approval, code-owner review
(`@ahsanhab919-ux`), all required checks green, and an up-to-date branch; force pushes and deletions
are blocked.

## Files (whole-plan)

- Create: none
- Modify: `docs/plans/2026-12-02-promote-development-to-main.md` (this plan only)
- Delete: none

No source file is edited by this plan. Every task is a git/GitHub operation.

## Decomposition

- Task 1: Push the local-only commit — maintainer — Files: none
- Task 2: Open the promotion pull request — maintainer — Files: none
- Task 3: Gate on CI — maintainer — Files: none
- Task 4: Obtain code-owner approval — reviewer — Files: none
- Task 5: Squash-merge into `main` — maintainer — Files: none
- Task 6: Back-merge `main` into `development` — maintainer — Files: none
- Task 7: Verify the promotion — verifier — Files: none

No file appears in more than one Task. One ordering constraint holds: **Task 6 must run after
Task 5**, because `main` only gains the promoted tree once the PR is merged. Tasks 1→2→3→4→5 are
strictly sequential.

---

## Task 1: Push the local-only commit

Owner: maintainer
Estimated: 2 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

State the preconditions.

```text
Local `development` is 1 ahead of `origin/development`. The only unpushed commit is d48dc00, the
hero-billboard spec doc. Nothing is staged and the held working-tree changes remain unstaged.
```

### Step 2

Run the push.

```bash
git push origin development
```

### Step 3

Expect the remote to advance to the local tip.

```text
   edd68d4..d48dc00  development -> development
```

### Step 4

Confirm local and remote agree.

```bash
git rev-list --left-right --count origin/development...development
```

Expect exactly `0  0`.

### Step 5

No commit is created by this Task; the working tree is untouched.

---

## Task 2: Open the promotion pull request

Owner: maintainer
Estimated: 4 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

Confirm `gh` is authenticated; if it is not, open the PR in the browser instead.

```bash
gh auth status
```

### Step 2

Create the PR from `development` into `main`, titled in the house `promote:` style so the squash
commit reads like the existing `promote: … to main (#N)` entries.

```bash
gh pr create --base main --head development \
  --title "promote: consumer watch surface, episodes, motion system, and brand to main" \
  --body-file .github/pull_request_template.md
```

If `gh` is not usable, open `https://github.com/ahsanhab919-ux/okkhor/compare/main...development`
and fill in `.github/pull_request_template.md` manually.

### Step 3

Fill the template: Type `feature`; Modules affected `experience, episodes, content, media, platform`;
Risk `medium`; note in **Rollback Plan** that the promotion is a single revertible squash commit and
that its migrations are already applied once deployed; tick the local-checks boxes only for checks
actually run locally.

### Step 4

Record the PR number and URL.

```bash
gh pr view --json number,url,state
```

### Step 5

No commit is created by this Task.

---

## Task 3: Gate on CI

Owner: maintainer
Estimated: watch CI

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

Wait for every job in `.github/workflows/ci.yml` to finish.

```bash
gh pr checks --watch
```

### Step 2

Confirm all six jobs are green: `repository-standards`, `static-analysis`, `tests`,
`postgres-integration`, `build`, `dependency-audit`.

### Step 3

If any job fails, stop the promotion. This plan does not author fixes; the failure is diagnosed and
remediated on `development` as separate, reviewed work, then the PR re-runs.

### Step 4

Confirm the branch is up to date with `main` (it cannot fall behind, since `main` is an ancestor and
nothing lands on `main` meanwhile), so the "up to date before merge" protection is satisfied.

```bash
gh pr view --json mergeStateStatus
```

Expect `CLEAN`.

### Step 5

No commit is created by this Task.

---

## Task 4: Obtain code-owner approval

Owner: reviewer (`@ahsanhab919-ux`)
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

Request review from the code owner named in `.github/CODEOWNERS`.

```bash
gh pr edit --add-reviewer ahsanhab919-ux
```

### Step 2

Have the reviewer read the PR against the template's **Reviewer Focus**: correctness and regression
risk, architecture fit, performance on low-end mobile, security/privacy, and rollback safety.

### Step 3

Confirm the approval is recorded and not stale (protections dismiss stale approvals on new pushes).

```bash
gh pr view --json reviewDecision
```

Expect `APPROVED`.

### Step 4

Confirm no review conversation is left unresolved, since `main` requires conversation resolution.

### Step 5

No commit is created by this Task.

---

## Task 5: Squash-merge into `main`

Owner: maintainer
Estimated: 3 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

Confirm the merge state one last time: `CLEAN`, `APPROVED`, all checks green.

```bash
gh pr view --json mergeStateStatus,reviewDecision,statusCheckRollup
```

### Step 2

Squash-merge, keeping `development` (the house keeps it as the long-lived integration branch).

```bash
gh pr merge --squash --delete-branch=false
```

### Step 3

Verify `main` now carries the promotion and that its tree equals `development`'s committed tree.

```bash
git fetch origin
git log --oneline -n 1 origin/main
git diff --stat origin/main development
```

Expect the newest `origin/main` commit to read `promote: … to main (#N)` and `git diff --stat
origin/main development` to print **no output** — the trees are identical, which is why the
back-merge in Task 6 cannot conflict with the held working tree.

### Step 4

Confirm the relationship inverted as expected.

```bash
git rev-list --left-right --count main...origin/main
```

Expect `0  0` for `main` local once fetched, and `development` to be 1 behind the new `main`
(the squash commit is not an ancestor of `development`).

### Step 5

No local commit is created by this Task; the merge happens on the remote.

---

## Task 6: Back-merge `main` into `development`

Owner: maintainer
Estimated: 3 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1

Update `main` locally and switch to `development` (the held working-tree changes travel with it and
are not staged, so they are preserved).

```bash
git checkout development
git fetch origin
```

### Step 2

Merge the promoted `main` back, matching the established
`Merge remote-tracking branch 'origin/main' into development` pattern. This is a content-free merge:
`main`'s tree already equals `development`'s committed tree.

```bash
git merge origin/main --no-edit
```

Expect `Already up to date.` or a no-content-change merge; **no conflict**, and the held working-tree
changes remain exactly as they were.

### Step 3

If git reports untracked files that would be overwritten, stop — that means a held untracked file
already exists on `main`, which the audit did not find. Do not force anything; reconcile manually.

### Step 4

Push the synced `development`.

```bash
git push origin development
```

### Step 5

Confirm the two branches are back in sync and the working tree is unchanged.

```bash
git rev-list --left-right --count origin/main...origin/development
git status --porcelain
```

Expect `0  0` for the branch count and the same 15 modified + 15 untracked entries as before.

---

## Task 7: Verify the promotion

Owner: verifier
Estimated: 4 min

### Files

- Create: none
- Modify: none
- Delete: none

No commit is made by this Task.

### Step 1

Record the post-promotion baseline.

```text
origin/main tip  = promote: … to main (#N)
origin/development tip = Merge remote-tracking branch 'origin/main' into development
main...development = 0 / 0
```

### Step 2

Confirm nothing from the held set reached either remote branch.

```bash
git ls-tree -r --name-only origin/main | Select-String -Pattern "watch-progress|api/watch"
```

Expect **no output** — the watch-progress module and the watch routes are still local-only.

### Step 3

Confirm the dev server still serves the archive surface from the current working tree.

```powershell
try {
  $response = Invoke-WebRequest -Uri "http://localhost:3060/archive" -UseBasicParsing -MaximumRedirection 0
  Write-Output "/archive -> $($response.StatusCode)"
} catch {
  Write-Output "/archive -> $($_.Exception.Response.StatusCode.value__)"
}
```

Expect `/archive -> 200`.

### Step 4

Confirm the working tree still carries the held work, untouched.

```bash
git status --porcelain
```

Expect the same 15 modified + 15 untracked entries listed in the audit.

### Step 5

Report: branches promote and resync cleanly; held work still uncommitted on `development`; nothing
from the held set reached `main`.

<!-- END OF PLAN -->
