# Secrets and configuration (Doppler)

All runtime configuration lives in the Doppler project **`okkhor`**. Nothing secret is committed;
`.env.example` is the contract that lists every key the app reads.

## Environments

| Doppler config | Used by                                         | Data plane                                                                 | Who can read   |
| -------------- | ----------------------------------------------- | -------------------------------------------------------------------------- | -------------- |
| `dev`          | Local development (`localhost:3000`)            | local Supabase CLI stack + optional Redis                                  | All developers |
| `dev_personal` | One developer's overrides (branch of `dev`)     | Same as `dev` unless overridden                                            | That developer |
| `stg`          | QA, https://qa.okkhor.io (`development` branch) | Supabase `okkhor-qa`, Upstash QA, R2 `okkhor-media-qa`, bKash sandbox      | Maintainers    |
| `prd`          | Production, https://okkhor.io (`main` branch)   | Supabase `okkhor-prod`, Upstash prod, R2 `okkhor-media`, bKash live         | Owners only    |

Every config holds the **same set of keys**; only values differ. `npm run env:check` enforces it.

## First-time setup (developer)

```bash
brew install dopplerhq/cli/doppler   # or see https://docs.doppler.com/docs/install-cli
doppler login
doppler setup                         # reads doppler.yaml → project okkhor, config dev
npm install
npm run supabase:start                # local Supabase Postgres on 127.0.0.1:64322
docker compose up -d redis            # optional local Redis
npm run db:migrate:doppler
doppler run -- npm run db:role:local  # once: set the local okkhor_app password
npm run dev:doppler
```

The shared `dev` config uses the same two-URL split as local `.env.local`: `DATABASE_URL` authenticates as `okkhor_app` on `127.0.0.1:64322`, and `MIGRATION_DATABASE_URL` stays on the owner. `db:role:local` sets that local app-role password before the first `dev:doppler`.

Run any script with secrets injected: `doppler run -- npm run <script>`. Do not create `.env.local`
files with real values; if a tool insists on a file, use `doppler secrets download --no-file --format env`.

To override something only for yourself: `doppler setup --config dev_personal` and edit there.

## Adding or changing a key

1. Add it to `.env.example` (empty or a safe local default) in the same PR as the code that reads it.
2. Add it to `dev`, `stg` and `prd` in Doppler (empty is fine where not yet available) and write a
   secret note describing it (Doppler UI → secret → note, or `doppler secrets notes set KEY "…" -p okkhor`).
3. Run `npm run env:check` — it fails if any config is missing a key or has drifted.
4. Merge. Deploys download secrets fresh, so the next deploy picks the value up.
   `NEXT_PUBLIC_*` values are compiled into the bundle and only change after a rebuild/redeploy.

## How servers get secrets

The VPS holds one **read-only service token per environment**, never a personal token:

| Token              | Config | Location                              |
| ------------------ | ------ | ------------------------------------- |
| `vps-prd-readonly` | `prd`  | `/etc/okkhor/doppler_token` (0600)    |
| `vps-stg-readonly` | `stg`  | `/etc/okkhor/qa/doppler_token` (0600) |

`okkhor-deploy <qa|prod>` downloads the config into `app.env` (0600) on every deploy.

## Rotation

- **Service token:** create a new read-only token for the config, write it to the path above,
  verify with `DOPPLER_TOKEN=$(cat <path>) doppler secrets get DOPPLER_CONFIG --plain`, then revoke
  the old token in Doppler → Access.
- **App secret** (e.g. `AUTH_JWT_SECRET`, R2 or provider keys): rotate at the provider, update the
  value in Doppler, then redeploy that environment. Rotating `AUTH_JWT_SECRET` signs every user out.
- Never reuse a value across `dev`, `stg` and `prd`.
