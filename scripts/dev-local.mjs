#!/usr/bin/env node
/**
 * Short local start path: local Supabase, migrations, app-role password, Next.js.
 * Prints status, never the Supabase secret or the Cloudflare token.
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  commandShell,
  effectiveMigrationUrl,
  localMigrationHost,
  missingLocalSupabaseEnv,
  parseStatusEnv,
} from "./dev-local-env.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
const exampleFile = resolve(root, ".env.example");

const START_ARGS = [
  "supabase",
  "start",
  "-x",
  "studio,postgres-meta,realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor",
];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: options.stdio ?? "inherit",
    encoding: "utf8",
    env: process.env,
    shell: commandShell(),
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  return result;
}

function readEnvFile(path) {
  const parsed = {};
  if (!existsSync(path)) {
    return parsed;
  }

  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const assignment = line.startsWith("export ") ? line.slice("export ".length) : line;
    const separator = assignment.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = assignment.slice(0, separator).trim();
    let value = assignment.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      parsed[key] = value;
    }
  }

  return parsed;
}

function stackIsRunning() {
  const result = spawnSync("npx", ["supabase", "status", "--output", "env"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    shell: commandShell(),
  });
  return result.status === 0;
}

if (!existsSync(envFile)) {
  copyFileSync(exampleFile, envFile);
  console.log("Created .env.local from .env.example. Set AUTH_JWT_SECRET before signing in.");
}

if (!stackIsRunning()) {
  console.log("Starting the local Supabase stack.");
  run("npx", START_ARGS);
} else {
  console.log("Local Supabase stack is already running.");
}

const statusResult = spawnSync("npx", ["supabase", "status", "--output", "env"], {
  cwd: root,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
  shell: commandShell(),
});

if (statusResult.error) {
  console.error(statusResult.error.message);
  process.exit(1);
}

if (statusResult.status !== 0) {
  console.error("Could not read local Supabase status.");
  process.exit(statusResult.status ?? 1);
}

const existing = readEnvFile(envFile);
const missing = missingLocalSupabaseEnv(existing, parseStatusEnv(statusResult.stdout));
const missingKeys = Object.keys(missing);

if (missingKeys.length > 0) {
  const addition = missingKeys.map((key) => `${key}=${missing[key]}`).join("\n");
  const current = readFileSync(envFile, "utf8");
  const prefix = current.endsWith("\n") || current.length === 0 ? "" : "\n";
  writeFileSync(envFile, `${current}${prefix}${addition}\n`);
  console.log(`Wrote ${missingKeys.join(" and ")} to .env.local.`);
}

const migrationUrl = effectiveMigrationUrl(process.env, readEnvFile(envFile));
const migrationHost = localMigrationHost(migrationUrl);
if (!migrationHost) {
  let host = "unset";
  try {
    host = migrationUrl ? new URL(migrationUrl).hostname : "unset";
  } catch {
    host = "invalid";
  }
  console.error(
    `Refusing to migrate host "${host}". npm run dev:local only migrates a loopback database.`,
  );
  process.exit(1);
}

run("npm", ["run", "db:migrate"]);
run("npm", ["run", "db:role:local"]);

const child = spawn("npm", ["run", "dev"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
  shell: commandShell(),
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
