#!/usr/bin/env node
/**
 * Applies `supabase/migrations` to a database with the Supabase CLI.
 *
 * The schema is authored once, under `supabase/migrations`, and applied with
 * `supabase db push --remote=<url>`. Pointing the CLI at an arbitrary Postgres URL means the *same*
 * applier drives every environment — the local Supabase stack, CI's vanilla `postgres:17-alpine`,
 * the self-hosted compose stack, and the hosted QA/Prod instances — and the CLI records what it ran
 * in `supabase_migrations.schema_migrations` either way (this replaced `node-pg-migrate`).
 *
 * Connection: `MIGRATION_DATABASE_URL` (the schema **owner**, e.g. `postgres.<ref>`) is preferred so
 * this keeps working once the runtime is re-pointed at the least-privilege `okkhor_app` role; it
 * falls back to `DATABASE_URL`. The CLI derives TLS from the connection string (`DB_SSL` does not
 * apply here).
 *
 * Usage:
 *   npm run db:migrate                 # apply pending migrations (forward-only)
 *   npm run db:migrate -- --dry-run    # show what would be applied
 *   npm run db:migrate:list            # list local vs remote migration history
 *   node ./scripts/db-migrate.mjs repair --status applied <version>   # baseline an existing DB
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const url = (process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL || "").trim();
if (!url) {
  console.error(
    "Set MIGRATION_DATABASE_URL (owner) or DATABASE_URL before running db:migrate.",
  );
  process.exit(1);
}

// Prefer the locally installed CLI over PATH so this behaves the same in CI, Docker, and a dev
// shell. `node` runs the CLI's entry script directly, which sidesteps the `.cmd` shim (and the space
// in this workspace path) on Windows.
const cliCandidates = [
  join(repoRoot, "node_modules", "supabase", "dist", "supabase.js"),
  join(repoRoot, "node_modules", "supabase", "bin", "supabase.js"),
];
const cli = cliCandidates.find((candidate) => existsSync(candidate));
if (!cli) {
  console.error("Supabase CLI not found in node_modules. Run `npm ci` first.");
  process.exit(1);
}

const [mode = "push", ...rest] = process.argv.slice(2);
const argsByMode = {
  push: ["db", "push", `--remote=${url}`, "--include-all", "--yes"],
  list: ["migration", "list", `--remote=${url}`],
  // `repair` records a version in the remote ledger without running it — the sanctioned way to
  // baseline an existing database onto the CLI (e.g. QA/Prod already carry the baseline schema).
  // Extra flags come through `rest`, e.g. `repair --status applied 20261207100122`.
  repair: ["migration", "repair", `--remote=${url}`],
};
const args = argsByMode[mode];
if (!args) {
  console.error(`Unknown mode "${mode}". Use "push" (default), "list", or "repair".`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [cli, ...args, ...rest], {
  stdio: "inherit",
  cwd: repoRoot,
});
process.exit(result.status ?? 1);
