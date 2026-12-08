#!/usr/bin/env node
// Local dev launcher that removes the Doppler-vs-.env.local precedence drift.
//
// `doppler run` injects the shared config into the child environment *before* Next.js boots, and
// Next.js never overrides an already-set `process.env` value from `.env.local`. A Doppler key that
// is intentionally blank or wrong locally therefore silently shadows the real value a developer set
// in `.env.local` — historically `MEDIA_OBJECT_DRIVER=auto` plus blank `R2_*` (forcing the memory
// fallback) and a stale `REDIS_URL` port.
//
// This wrapper loads `.env.local`, seeds those values into the child environment, and asks Doppler
// to preserve exactly those keys (`--preserve-env=`). So `.env.local` wins for every key it defines,
// while Doppler keeps supplying every secret it does not. Run with `npm run dev:doppler`.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = resolve(root, ".env.local");

/** Minimal dotenv reader: one `KEY=value` per line, `#` comments, optional `export`, quoted values. */
function readEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }

  const parsed = {};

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

const localEnv = readEnvFile(envFile);
const preservedKeys = Object.keys(localEnv);

const args = ["run"];
if (preservedKeys.length > 0) {
  // The value must follow an `=`, hence the single joined argument.
  args.push(`--preserve-env=${preservedKeys.join(",")}`);
}
args.push("--", "next", "dev", "--turbopack");

const child = spawn("doppler", args, {
  cwd: root,
  env: { ...process.env, ...localEnv },
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
