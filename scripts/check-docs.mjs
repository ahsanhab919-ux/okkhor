#!/usr/bin/env node
// Documentation drift guard.
//
// The repository keeps two very different kinds of documentation:
//   - LIVING docs (docs/architecture, docs/adr, docs/runbooks, docs/standards, docs/brand,
//     docs/configuration.md, the repo README/handbook) that must stay in sync with the code, and
//   - FROZEN records (everything under docs/archive, plus the repo-root execution logs) that are
//     point-in-time snapshots and are never kept live.
//
// This script enforces the living surface so it cannot silently rot:
//   1. every relative markdown link in a living doc resolves to a file that exists;
//   2. every doc in a folder with a hand-maintained index is actually listed in that index.
//
// Frozen records are deliberately excluded from both checks — their paths reflect the tree at the
// time they were written and are not maintained (see docs/archive/README.md).
//
// Usage: node scripts/check-docs.mjs   (also wired as `npm run docs:check`)

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVE_DIR = join(repoRoot, "docs", "archive");

const errors = [];
const warnings = [];

/** Recursively collect every `.md` file under `dir`, skipping dot-directories. */
function collectMarkdown(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".")) continue;
      found.push(...collectMarkdown(join(dir, entry.name)));
    } else if (entry.name.endsWith(".md")) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

const isArchived = (file) => file === ARCHIVE_DIR || file.startsWith(ARCHIVE_DIR + (process.platform === "win32" ? "\\" : "/"));

// Only tracked files belong to the repository's documentation surface; a local, git-ignored
// scratch file is not the guard's concern. Outside a git checkout, trust the filesystem walk.
let trackedFiles = null;
try {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  trackedFiles = new Set(out.split("\0").filter(Boolean).map((p) => resolve(repoRoot, p)));
} catch {
  // not a git checkout
}
const isTracked = (file) => trackedFiles === null || trackedFiles.has(resolve(file));

// Living docs = everything under docs/ except the frozen archive, plus the repo-root markdown.
const livingDocs = collectMarkdown(join(repoRoot, "docs")).filter((file) => !isArchived(file) && isTracked(file));
for (const entry of readdirSync(repoRoot, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith(".md") && isTracked(join(repoRoot, entry.name))) {
    livingDocs.push(join(repoRoot, entry.name));
  }
}

const rel = (file) => relative(repoRoot, file).split("\\").join("/");

// --- 1. Link integrity -------------------------------------------------------
// The target may contain balanced parentheses, e.g. `../../app/(okhor)/theme.css`, so the simple
// `[^)\s]+` form would stop at the first `)`.
const LINK_RE = /!?\[[^\]]*\]\(([^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)/g;

/** Drop fenced code blocks so example snippets never look like real links. */
function stripFences(text) {
  return text.replace(/```[\s\S]*?```/g, "").replace(/~~~[\s\S]*?~~~/g, "");
}

const inbound = new Map(); // absolute target path -> count of living docs referencing it

function checkLinks(file, text) {
  const body = stripFences(text);

  // Fences are stripped before matching, so a character index no longer maps cleanly back to a
  // source line; report the file plus the raw target instead of a guessed line number.
  for (const match of body.matchAll(LINK_RE)) {
    const rawTarget = match[1];
    if (/^(https?:|mailto:|tel:|data:|file:)/i.test(rawTarget)) continue;
    if (rawTarget.startsWith("#")) continue;

    let target = rawTarget.split("#")[0].split("?")[0];
    if (!target) continue; // pure in-page anchor
    try {
      target = decodeURIComponent(target);
    } catch {
      // leave the raw target if it is not percent-encoded
    }

    const base = target.startsWith("/") ? repoRoot : dirname(file);
    const abs = resolve(base, target);

    if (!existsSync(abs)) {
      errors.push(`${rel(file)} → broken link: ${rawTarget}`);
      continue;
    }
    if (target.endsWith(".md")) {
      inbound.set(abs, (inbound.get(abs) ?? 0) + 1);
    }
  }
}

for (const file of livingDocs) {
  checkLinks(file, readFileSync(file, "utf8"));
}

// --- 2. Index coverage -------------------------------------------------------
// Folders whose README.md is the authoritative index: every sibling doc must be mentioned there.
const INDEXED_FOLDERS = ["docs/architecture", "docs/adr"];
const isIndexFile = (name) => name.toUpperCase() === "README.MD";

for (const folder of INDEXED_FOLDERS) {
  const absFolder = join(repoRoot, folder);
  if (!existsSync(absFolder)) continue;
  const readmePath = join(absFolder, "README.md");
  if (!existsSync(readmePath)) {
    errors.push(`${folder}/README.md is missing (it is the index for this folder)`);
    continue;
  }
  const readme = readFileSync(readmePath, "utf8");
  for (const entry of readdirSync(absFolder, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md") || isIndexFile(entry.name)) continue;
    if (!readme.includes(entry.name)) {
      errors.push(`${folder}/${entry.name} is not listed in ${folder}/README.md`);
    }
  }
}

// --- 3. Advisory: living docs with no inbound reference ----------------------
// A doc counts as reachable if another living doc links to it, or if its folder's README
// (that folder's index) names it by filename.
const readmeCache = new Map();
function folderReadme(dir) {
  if (readmeCache.has(dir)) return readmeCache.get(dir);
  const candidate = join(dir, "README.md");
  const text = existsSync(candidate) ? readFileSync(candidate, "utf8") : null;
  readmeCache.set(dir, text);
  return text;
}

for (const file of livingDocs) {
  if (basename(file).toUpperCase() === "README.MD") continue;
  if (inbound.has(resolve(file))) continue;
  const readme = folderReadme(dirname(file));
  if (readme && readme.includes(basename(file))) continue;
  warnings.push(`${rel(file)} is not linked from any other living doc`);
}

// --- report ------------------------------------------------------------------
for (const warning of warnings) console.log(`warn  ${warning}`);
for (const error of errors) console.error(`error ${error}`);

if (errors.length > 0) {
  console.error(`\ndocs:check failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`\ndocs:check passed (${livingDocs.length} living docs; ${warnings.length} advisory warning(s)).`);
