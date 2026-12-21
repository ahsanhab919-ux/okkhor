#!/usr/bin/env node
// Rendering gate (`cacheable-public-surface.md` §10).
//
// Every route the lane manifest declares Lane A or Lane B must render with no per-request input: a
// route in one of those lanes that reaches cookies(), headers(), searchParams, noStore() or
// connection() cannot be served from the edge as one artifact for every visitor. This script resolves
// each public route in the built route table to its lane (reading the same lane-manifest.json the app
// reads) and scans the route's local import graph for those primitives.
//
// It is ENFORCING (§10, graduated in Phase 3 after the shell split removed the shared chrome's
// viewer read): any hit is a build failure. Flip ENFORCING to false only to diagnose a regression.
//
// Usage: npm run render:check        (after `next build`; reads .next/app-path-routes-manifest.json)
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ENFORCING = true;
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MANIFEST = JSON.parse(
  readFileSync(join(ROOT, "src/modules/platform/domain/lane-manifest.json"), "utf8"),
);
const ROUTE_TABLE = join(ROOT, ".next/app-path-routes-manifest.json");

// Element 0 is the label printed; element 1 matches a call, not a member access (`obj.headers(`).
const PRIMITIVES = [
  ["cookies()", /(?<![.\w])cookies\s*\(/],
  ["headers()", /(?<![.\w])headers\s*\(/],
  ["searchParams", /(?<![.\w])searchParams\b/],
  ["noStore()", /(?<![.\w])noStore\s*\(/],
  ["connection()", /(?<![.\w])connection\s*\(/],
];

// Captures the module keyword and the clause before `from`, so a type-only import
// (`import type … from` / `export type … from`) can be told apart from a value import and skipped:
// TypeScript erases it at build, so it carries no code into the route's runtime graph. Following it
// produces false positives (a `type` re-export of a client island drags that island's hooks in).
const FROM_RE = /\b(import|export)\b([^;]*?)\bfrom\s+["']([^"']+)["']/g;
const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

// A server-action module exports only async actions, which Next.js runs on invocation — never
// during a render — so its own cookies()/headers() reads cannot make an importing route dynamic.
// The directive must precede every statement, so inspecting the head of the file is enough.
function isServerActionModule(text) {
  const head = text.replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  return /^["']use server["']/.test(head);
}

function isAtOrUnder(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function laneForPath(pathname) {
  for (const entry of MANIFEST.lanes) {
    const hit =
      entry.match === "exact" ? pathname === entry.pattern : isAtOrUnder(pathname, entry.pattern);
    if (hit) return entry.lane;
  }
  return MANIFEST.defaultLane;
}

function resolveSpecifier(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) base = join(ROOT, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null; // a package, not the project's own graph

  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    if (existsSync(candidate) && /\.(ts|tsx)$/.test(candidate)) return candidate;
  }
  return null;
}

function scanGraph(entryFile) {
  const hits = [];
  const seen = new Set([entryFile]);
  const queue = [entryFile];

  while (queue.length > 0) {
    const file = queue.shift();
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }

    if (isServerActionModule(text)) continue;

    text.split("\n").forEach((line, index) => {
      for (const [label, pattern] of PRIMITIVES) {
        if (pattern.test(line)) hits.push({ primitive: label, file, line: index + 1 });
      }
    });

    FROM_RE.lastIndex = 0;
    let match;
    while ((match = FROM_RE.exec(text)) !== null) {
      if (/^\s*type\b/.test(match[2])) continue; // `import type` / `export type` — erased at build
      const next = resolveSpecifier(match[3], file);
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }

  return hits;
}

function relative(file) {
  return file.slice(ROOT.length).split(sep).join("/");
}

function main() {
  if (!existsSync(ROUTE_TABLE)) {
    console.warn(
      "! render:check: no .next/app-path-routes-manifest.json — run `next build` first (advisory, skipped)",
    );
    return 0;
  }

  const routes = JSON.parse(readFileSync(ROUTE_TABLE, "utf8")); // { "/(site)/[locale]/…/page": "/[locale]/…" }
  let hits = 0;
  let scanned = 0;

  for (const key of Object.keys(routes)) {
    const match = key.match(/^\/\(site\)\/\[locale\](\/.*)?\/page$/);
    if (!match) continue;

    const routePath = match[1] ?? "/";
    const lane = laneForPath(routePath);
    if (lane !== "A" && lane !== "B") continue;

    scanned += 1;
    const entryFile = join(ROOT, "app", `${key.slice(1)}.tsx`);
    if (!existsSync(entryFile)) {
      console.warn(`! ${routePath} (lane ${lane}): source not found at ${relative(entryFile)}`);
      continue;
    }

    for (const hit of scanGraph(entryFile)) {
      hits += 1;
      console.log(
        `! ${routePath} (lane ${lane}): ${hit.primitive} at ${relative(hit.file)}:${hit.line}`,
      );
    }
  }

  if (hits === 0) {
    console.log(`✓ render:check: ${scanned} Lane A/B route(s) take no per-request input`);
  } else {
    console.log(
      `! render:check: ${hits} hit(s) across ${scanned} Lane A/B route(s) — a Lane A/B route must read no per-request input at render`,
    );
  }

  return ENFORCING && hits > 0 ? 1 : 0;
}

process.exit(main());
