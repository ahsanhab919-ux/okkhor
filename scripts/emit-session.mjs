#!/usr/bin/env node
// Session-metrics write guard.
//
// The session-orchestrator plugin's session-end skill requires every session close to append its
// metrics entry through a *validating* writer (`scripts/emit-session.mjs`) so that a malformed
// record can never reach `.orchestrator/metrics/sessions.jsonl`. That script does not ship in this
// environment (the plugin installs `skills/` only), so session metrics were being hand-composed and
// appended directly — the exact failure mode the guard exists to prevent. It produced a duration of
// zero, and then a negative one, because `started_at` had been hand-typed with a local offset
// (`+08:00`) while the container clock runs a different zone.
//
// This repo-local writer restores the invariant:
//   1. the entry is a single JSON object with every required field present and well-typed;
//   2. `started_at` / `completed_at` are canonical UTC (`YYYY-MM-DDTHH:MM:SS[.SSS]Z`) — a hand-typed
//      `+HH:MM` offset is rejected, which is what makes the platform's timezone irrelevant;
//   3. the legacy pre-v1 field names (`waves_completed`, `files_changed`, `planned_issues` at the
//      top level) are rejected so old shapes cannot creep back in;
//   4. `schema_version: 1` is stamped when absent;
//   5. one JSONL line is appended atomically (a single `O_APPEND` write).
//
// It exits 1 on a validation failure and 2 on an I/O failure, so the session close is blocked in
// either case rather than writing bad metrics.
//
// Usage:
//   node scripts/emit-session.mjs --file .orchestrator/metrics/sessions.jsonl < entry.json
//   node scripts/emit-session.mjs --input entry.json
//
// `--file` defaults to `.orchestrator/metrics/sessions.jsonl` relative to the repo root.

import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_TARGET = ".orchestrator/metrics/sessions.jsonl";

// The canonical UTC shape the metrics schema mandates. A `+HH:MM` offset is deliberately invalid:
// it makes durations depend on wherever the process happens to run.
const CANONICAL_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

const LEGACY_TOP_LEVEL = ["waves_completed", "files_changed", "planned_issues"];

const isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

function parseArgs(argv) {
  const options = { input: null, file: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--input") {
      options.input = argv[++i] ?? null;
    } else if (arg === "--file") {
      options.file = argv[++i] ?? null;
    } else {
      throw new Error(`unrecognized argument: ${arg}`);
    }
  }
  return options;
}

/** Read the entry from `--input <path>`, or from stdin when no path is given. */
function readEntry(options) {
  if (options.input) {
    return readFileSync(resolve(process.cwd(), options.input), "utf8");
  }
  try {
    return readFileSync(0, "utf8"); // fd 0 = stdin
  } catch {
    return "";
  }
}

function fail(errors) {
  for (const error of errors) console.error(`error ${error}`);
  console.error(`\nemit-session: entry rejected with ${errors.length} error(s); nothing written.`);
  process.exit(1);
}

function validateEntry(entry) {
  const errors = [];

  if (!isPlainObject(entry)) {
    return ["entry must be a single JSON object"];
  }

  for (const field of ["session_id", "session_type", "platform"]) {
    if (!isNonEmptyString(entry[field])) errors.push(`${field} must be a non-empty string`);
  }

  for (const field of ["started_at", "completed_at"]) {
    if (!isNonEmptyString(entry[field])) {
      errors.push(`${field} must be a non-empty string`);
    } else if (!CANONICAL_TIMESTAMP.test(entry[field])) {
      errors.push(
        `${field} must be canonical UTC (YYYY-MM-DDTHH:MM:SS[.SSS]Z); got ${JSON.stringify(entry[field])} — ` +
          `use new Date().toISOString(), never a hand-typed offset`,
      );
    }
  }

  for (const field of ["duration_seconds", "total_waves", "total_agents", "total_files_changed"]) {
    if (!isNumber(entry[field])) errors.push(`${field} must be a number`);
  }
  if (isNumber(entry.duration_seconds) && entry.duration_seconds < 0) {
    errors.push("duration_seconds must not be negative");
  }

  if (!isPlainObject(entry.agent_summary)) {
    errors.push("agent_summary must be an object {complete, partial, failed, spiral}");
  } else {
    for (const key of ["complete", "partial", "failed", "spiral"]) {
      if (!isNumber(entry.agent_summary[key])) errors.push(`agent_summary.${key} must be a number`);
    }
  }

  if (!Array.isArray(entry.waves) || entry.waves.length === 0) {
    errors.push("waves must be a non-empty array");
  } else {
    entry.waves.forEach((wave, index) => {
      if (!isPlainObject(wave)) {
        errors.push(`waves[${index}] must be an object`);
        return;
      }
      for (const key of ["wave", "agent_count", "files_changed"]) {
        if (!isNumber(wave[key])) errors.push(`waves[${index}].${key} must be a number`);
      }
      if (!isNonEmptyString(wave.role)) errors.push(`waves[${index}].role must be a non-empty string`);
    });
  }

  for (const legacy of LEGACY_TOP_LEVEL) {
    if (legacy in entry) {
      errors.push(
        `${legacy} is a legacy pre-v1 field name; use the nested shape ` +
          `(wave counts under waves[], files under total_files_changed, planning under effectiveness)`,
      );
    }
  }

  return errors;
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(`error ${error.message}`);
  process.exit(1);
}

const raw = readEntry(options).trim();
if (!raw) {
  fail(["no input — pipe a JSON entry on stdin or pass --input <path>"]);
}

let entry;
try {
  entry = JSON.parse(raw);
} catch (error) {
  fail([`input is not valid JSON: ${error.message}`]);
}

const errors = validateEntry(entry);
if (errors.length > 0) fail(errors);

if (entry.schema_version === undefined) entry.schema_version = 1;

const target = options.file
  ? isAbsolute(options.file)
    ? options.file
    : resolve(process.cwd(), options.file)
  : join(repoRoot, DEFAULT_TARGET);

try {
  mkdirSync(dirname(target), { recursive: true });
  appendFileSync(target, `${JSON.stringify(entry)}\n`, { encoding: "utf8", flag: "a" });
} catch (error) {
  console.error(`error failed to append to ${target}: ${error.message}`);
  process.exit(2);
}

console.log(`emit-session: appended session ${entry.session_id} to ${target}`);
