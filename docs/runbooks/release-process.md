# Release process: development → QA → production

Every change reaches production the same way, and only after QA sign-off.

| Stage             | Branch               | URL                  | Data                                                            | Secrets (Doppler config) |
| ----------------- | -------------------- | -------------------- | --------------------------------------------------------------- | ------------------------ |
| Local development | `feature/*`, `fix/*` | `localhost:3000`     | local Supabase CLI stack / Redis                                | `dev`                    |
| QA                | `development`        | https://qa.okkhor.io | Supabase `okkhor-qa`, Upstash `okkhor-qa`, R2 `okkhor-media-qa` | `stg`                    |
| Production        | `main`               | https://okkhor.io    | Supabase `okkhor-prod`, Upstash `okkhor`, R2 `okkhor-media`     | `prd`                    |

## Flow

1. Branch from `development` (`feature/<name>` or `fix/<name>`) and open a PR into `development`.
2. CI must pass (`repository-standards`, `static-analysis`, `tests`, `build`, `dependency-audit`), then merge.
3. The **Deploy** workflow runs after CI succeeds on `development` and deploys that commit to **QA** automatically.
4. QA tests on https://qa.okkhor.io (the site sends `X-Robots-Tag: noindex`).
5. When QA approves, open a release PR `development → main` and merge it once CI passes.
6. CI runs on `main`; the Deploy workflow then waits on the **production** environment. A required reviewer approves the deployment in GitHub (Actions → the run → _Review deployments_). That approval is the QA sign-off gate.
7. The VPS builds the commit, runs migrations against the production database, starts it, and checks `/api/health/ready`. If the health check fails it rolls back to the previous image automatically.

Hotfix: branch `hotfix/*` from `main`, PR into `main`, then merge `main` back into `development`.

## Manual deploy / rollback

- GitHub: Actions → Deploy → _Run workflow_ → choose `qa` or `production` and an optional commit SHA (the SHA must be on `development` / `main`). Re-running with an older SHA is a rollback.
- On the server: `okkhor-deploy qa [sha]` or `okkhor-deploy prod [sha]`.

## Server layout (VPS 189.72.189.244)

- `/opt/okkhor` (prod checkout, `main`) and `/opt/okkhor-qa` (QA checkout, `development`)
- `/opt/okkhor-deploy.yml` (project `okkhor-prod`), `/opt/okkhor-qa.yml` (project `okkhor-qa`), `/opt/okkhor-edge.yml` (shared Caddy on network `okkhor-edge`)
- `/etc/okkhor/Caddyfile`: `qa.okkhor.io` → QA app, everything else → prod app. Version-controlled copy: `infrastructure/Caddyfile.edge` — edit that, deploy the result, and keep the two in step. Every site block that fronts the app **must** carry `header_up X-Real-IP {http.request.remote.host}`; a block missing it makes the app see an empty client IP and answer `403 EDGE_UNTRUSTED` (this is what broke `qa.okkhor.io`, see [../archive/reports/2026-12-13-phase-verification.md](../archive/reports/2026-12-13-phase-verification.md) §3).
- `/etc/okkhor/doppler_token` (prd, read-only) and `/etc/okkhor/qa/doppler_token` (stg, read-only); `app.env` is regenerated from Doppler on every deploy
- `/usr/local/bin/okkhor-deploy` (deploy script) and `/usr/local/bin/okkhor-gha-deploy` (forced command for the GitHub Actions key; accepts only `deploy <qa|prod> <sha>`)

## GitHub configuration

- Environments: `qa` (no approval) and `production` (required reviewer, deployments from `main` only)
- Repository secrets: `VPS_SSH_KEY`, `VPS_HOST`, `VPS_KNOWN_HOSTS`

## Adding a secret

Add it in Doppler to `dev`, `stg`, and `prd`. The next deploy picks it up. `NEXT_PUBLIC_*` values are baked in at build time, so they also need a redeploy. Full procedure, token layout and rotation: [secrets-doppler.md](./secrets-doppler.md). Check parity with `npm run env:check`.
