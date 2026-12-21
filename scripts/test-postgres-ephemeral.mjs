#!/usr/bin/env node
/**
 * Runs the `tests/postgres` suite against a Postgres cluster that exists only for that run.
 *
 * CI's isolation has never come from the tests. It comes from `.github/workflows/ci.yml` naming a
 * disposable `postgres:17-alpine` service container. Locally `test:postgres` merely loaded
 * `.env.local`, so the identical suites ran against the *dev* database — where several of them
 * register users and delete none of them. The command therefore meant two different things
 * depending on where it ran, and nothing failed when that happened.
 *
 * This wrapper makes the command mean the same thing everywhere by giving the suite the same kind of
 * target CI gives it: a throwaway `postgres:17-alpine` container on a loopback port, migrated with
 * `scripts/db-migrate.mjs` (the applier every other environment uses, so the migration ledger keeps
 * parity) and removed on the way out — including when the suite fails. Teardown is by construction,
 * not by a `DELETE` someone remembered to write, and the dev database is never a candidate target.
 *
 * It does **not** provision the database inside the local Supabase stack, although that would be
 * cheaper. `supabase/migrations/20261207100122_okkhor_baseline.sql` installs `pg_cron` whenever the
 * extension is available, and pg_cron refuses to install anywhere but the database named by
 * `cron.database_name` ("can only create extension in database postgres"). That GUC is
 * `postmaster`-context, so it cannot be overridden per database — a sibling database on the local
 * cluster cannot run the full migration set at all. A vanilla container has no pg_cron, so the
 * migration's availability guard skips it and the same applier succeeds, exactly as in CI.
 *
 * Containers are labelled `okkhor.test-ephemeral=1`. If a run is killed outright the container can
 * outlive it; `docker rm -f $(docker ps -aq --filter label=okkhor.test-ephemeral)` clears those.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

// Pulled through Google's Docker Hub mirror, not `docker.io` directly, for the same reason CI's
// `postgres-integration` service container is: anonymous pulls from the shared GitHub-hosted runner
// IPs intermittently fail with `429 Too Many Requests`, which reds the whole `CI` run and — because
// `deploy.yml` gates on `workflow_run.conclusion == 'success'` — silently skips the QA deploy.
const POSTGRES_IMAGE = "mirror.gcr.io/library/postgres:17-alpine";
const APP_ROLE = "okkhor_app";
const OWNER_USER = "okkhor_test";
const OWNER_PASSWORD = "okkhor_test_password";
const OWNER_DATABASE = "okkhor_test";
const VITEST_ENTRY = join(repoRoot, "node_modules", "vitest", "vitest.mjs");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function docker(args) {
  return spawnSync("docker", args, { encoding: "utf8" });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (!existsSync(VITEST_ENTRY)) {
  fail("vitest not found in node_modules. Run `npm ci` first.");
}

const dockerVersion = docker(["version", "--format", "{{.Server.Version}}"]);
if (dockerVersion.status !== 0) {
  fail(
    "Docker is not available, and this command will not fall back to the dev database — that is " +
      "the behaviour it exists to prevent. Start Docker and retry.\n" +
      (dockerVersion.stderr || "").trim(),
  );
}

const runId = `${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
const containerName = `okkhor-pg-test-${runId}`;

function spawnStep(label, args, extraEnv) {
  console.log(`\n== ${label}`);
  const result = spawnSync(process.execPath, args, {
    stdio: "inherit",
    cwd: repoRoot,
    env: { ...process.env, ...extraEnv },
  });
  return result.status ?? 1;
}

/**
 * Readiness is probed with a real connection from *this* host, not `pg_isready` inside the container.
 * The entrypoint runs a throwaway server over the unix socket while it creates the role and database,
 * and `pg_isready` is satisfied by it — polling that way once let the wrapper through before the real
 * server existed, and the following TCP connection died as the throwaway shut down ("Connection
 * terminated unexpectedly"). Probing the same TCP endpoint the suite uses cannot observe that false
 * ready.
 */
async function waitForPostgres(ownerUrl) {
  const deadline = Date.now() + 60_000;
  let lastError = "no connection attempt succeeded";
  while (Date.now() < deadline) {
    const probe = new Pool({ connectionString: ownerUrl, max: 1, connectionTimeoutMillis: 2_000 });
    try {
      await probe.query("SELECT 1");
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    } finally {
      await probe.end().catch(() => {});
    }
    await delay(500);
  }
  throw new Error(`${containerName} did not accept connections within 60s (last error: ${lastError}).`);
}

/** `ALTER ROLE` is a utility statement, so the password is inlined via `format()` rather than bound. */
async function mintAppRolePassword(ownerUrl) {
  const pool = new Pool({ connectionString: ownerUrl, max: 1 });
  try {
    const { rows } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [APP_ROLE]);
    if (rows.length === 0) {
      throw new Error(`${APP_ROLE} was not created by the migrations — cannot point DATABASE_URL at it.`);
    }
    const {
      rows: [statement],
    } = await pool.query(
      `SELECT format('ALTER ROLE %I WITH LOGIN NOBYPASSRLS PASSWORD %L', $1::text, $2::text) AS sql`,
      [APP_ROLE, OWNER_PASSWORD],
    );
    await pool.query(statement.sql);
  } finally {
    await pool.end();
  }
}

let exitCode = 1;
let started = false;

try {
  console.log(`Ephemeral cluster: ${containerName} (${POSTGRES_IMAGE}, labelled okkhor.test-ephemeral)`);

  const run = docker([
    "run",
    "--detach",
    "--rm",
    "--name",
    containerName,
    "--label",
    "okkhor.test-ephemeral=1",
    "--env",
    `POSTGRES_USER=${OWNER_USER}`,
    "--env",
    `POSTGRES_PASSWORD=${OWNER_PASSWORD}`,
    "--env",
    `POSTGRES_DB=${OWNER_DATABASE}`,
    // An empty host port lets Docker pick a free one, so parallel runs never collide.
    "--publish",
    "127.0.0.1::5432",
    POSTGRES_IMAGE,
  ]);
  if (run.status !== 0) {
    throw new Error(`docker run failed:\n${(run.stderr || "").trim()}`);
  }
  started = true;

  const published = docker(["port", containerName, "5432"]);
  const endpoint = (published.stdout || "").trim().split("\n")[0];
  if (published.status !== 0 || !endpoint) {
    throw new Error(`Could not resolve the published port for ${containerName}.`);
  }
  const [host, port] = endpoint.split(":");

  const ownerUrl = `postgres://${OWNER_USER}:${OWNER_PASSWORD}@${host}:${port}/${OWNER_DATABASE}`;
  const appUrl = `postgres://${APP_ROLE}:${OWNER_PASSWORD}@${host}:${port}/${OWNER_DATABASE}`;

  await waitForPostgres(ownerUrl);
  console.log(`Owner  : ${ownerUrl}`);
  console.log(`Runtime: ${appUrl}`);

  const migrateStatus = spawnStep("Applying supabase/migrations to the ephemeral cluster", [
    join(repoRoot, "scripts", "db-migrate.mjs"),
  ], { MIGRATION_DATABASE_URL: ownerUrl, DATABASE_URL: ownerUrl });
  if (migrateStatus !== 0) {
    throw new Error("db:migrate failed against the ephemeral cluster.");
  }

  // The migrations create `okkhor_app` with LOGIN but deliberately no password: minting it is the
  // job of `scripts/setup-local-app-role.mjs` locally and of provisioning elsewhere.
  await mintAppRolePassword(ownerUrl);

  // Only the throwaway cluster is reachable from here — `DATABASE_URL` from `.env.local` is
  // deliberately discarded, which is the whole point of the wrapper.
  exitCode = spawnStep("Running tests/postgres", [
    VITEST_ENTRY,
    "run",
    "tests/postgres",
    "--no-file-parallelism",
  ], { DATABASE_URL: appUrl, MIGRATION_DATABASE_URL: ownerUrl });
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  if (started) {
    const removed = docker(["rm", "--force", containerName]);
    if (removed.status !== 0) {
      console.error(`Failed to remove ${containerName}: ${(removed.stderr || "").trim()}`);
      exitCode = 1;
    } else if (docker(["inspect", containerName]).status === 0) {
      console.error(`${containerName} still exists after teardown.`);
      exitCode = 1;
    } else {
      console.log("\nVerified: ephemeral cluster removed.");
    }
  }
}

process.exit(exitCode);
