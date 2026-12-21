// OpenAPI coverage gate (contract-first guard).
//
// Three things must stay true, and none is checkable by the fragments alone:
//   1. the assembled spec artifact is not stale — every fragment edit has been rebuilt into
//      postman/specs/okkhor-api.openapi.yaml (`npm run spec:build`);
//   2. every route handler under app/api is described in that spec — so a new route cannot ship
//      undocumented, and a spec path cannot outlive the route it describes;
//   3. every `$ref` in the assembled spec resolves — the merge drops no component, so a moved or
//      renamed schema cannot leave a dangling reference for a caller (or the collection generator).
//
// The spec is the contract the Postman collection is generated from (see postman/skills/
// api-engineer). A route that exists only in code is a contract gap; the reviewer cannot see it.
//
// Usage: node scripts/check-api-coverage.mjs   (also wired as `npm run spec:check`)
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const API_DIR = join(repoRoot, "app", "api");
const SPEC_FILE = join(repoRoot, "postman", "specs", "okkhor-api.openapi.yaml");
const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];

// --- 1. The spec artifact must match a fresh build of the fragments ----------
const scratch = mkdtempSync(join(tmpdir(), "okkhor-spec-"));
const rebuiltFile = join(scratch, "okkhor-api.openapi.yaml");

try {
  execFileSync(process.execPath, [join(repoRoot, "scripts", "build-openapi-spec.mjs"), rebuiltFile], {
    cwd: repoRoot,
    stdio: "pipe",
  });

  const shipped = readFileSync(SPEC_FILE, "utf8");
  const rebuilt = readFileSync(rebuiltFile, "utf8");

  if (shipped !== rebuilt) {
    console.error(
      `error postman/specs/okkhor-api.openapi.yaml is stale — rebuild it with ` +
        `\`npm run spec:build\` and commit the result.`,
    );
    process.exit(1);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

// --- 2. Every app/api route must appear in the spec, and vice versa ----------
/** The OpenAPI path template Next.js serves for a `route.ts` file, e.g. `[id]` -> `{id}`. */
function routeFileToTemplate(file) {
  const rel = relative(API_DIR, file).split("\\").join("/").replace(/\/?route\.ts$/, "");
  const segments = rel
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      const dynamic = segment.match(/^\[(?:\.\.\.)?(.+)\]$/);
      return dynamic ? `{${dynamic[1]}}` : segment;
    });

  return `/api${segments.length ? `/${segments.join("/")}` : ""}`;
}

/** The HTTP method handlers a `route.ts` file exports. */
function exportedMethods(file) {
  const source = readFileSync(file, "utf8");
  const methods = new Set();
  const patterns = [
    /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
    /export\s+const\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
    /export\s*\{[^}]*\bas\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
  ];

  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) methods.add(match[1].toLowerCase());
  }

  return methods;
}

function collectRouteFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collectRouteFiles(absolute));
    else if (entry.name === "route.ts") found.push(absolute);
  }
  return found;
}

const spec = load(readFileSync(SPEC_FILE, "utf8"));
const specPaths = new Map();
for (const [template, item] of Object.entries(spec.paths ?? {})) {
  const methods = new Set(
    Object.keys(item ?? {}).filter((key) => HTTP_METHODS.includes(key)),
  );
  specPaths.set(template, methods);
}

const errors = [];
const routeTemplates = new Set();

for (const file of collectRouteFiles(API_DIR)) {
  const template = routeFileToTemplate(file);
  routeTemplates.add(template);

  const methods = exportedMethods(file);
  if (methods.size === 0) {
    errors.push(`${relative(repoRoot, file)} exports no HTTP method handler`);
    continue;
  }

  const documented = specPaths.get(template);
  if (!documented) {
    errors.push(`${relative(repoRoot, file)} (${template}) is not documented in the spec`);
    continue;
  }

  for (const method of methods) {
    if (!documented.has(method)) {
      errors.push(`${relative(repoRoot, file)}: ${method.toUpperCase()} ${template} is undocumented`);
    }
  }
}

for (const template of specPaths.keys()) {
  if (!routeTemplates.has(template)) {
    errors.push(`spec path ${template} has no matching app/api route handler`);
  }
}

// --- 3. Every local $ref must resolve to a component in the merged document --
/** Every `$ref` string anywhere in the document, including nested ones. */
function collectRefs(node, refs = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") refs.push(value);
      else collectRefs(value, refs);
    }
  }
  return refs;
}

/** Whether a JSON pointer (e.g. `#/components/schemas/Foo`) addresses a node in the document. */
function pointerResolves(doc, pointer) {
  const segments = pointer
    .slice(2)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cursor = doc;
  for (const segment of segments) {
    if (cursor === null || typeof cursor !== "object" || !(segment in cursor)) return false;
    cursor = cursor[segment];
  }
  return true;
}

const dangling = new Set();
for (const ref of collectRefs(spec)) {
  if (!ref.startsWith("#/")) {
    errors.push(`spec $ref "${ref}" is not a local reference — the merged spec cannot resolve it`);
    continue;
  }
  if (!pointerResolves(spec, ref)) dangling.add(ref);
}
for (const ref of [...dangling].sort()) {
  errors.push(`spec $ref "${ref}" resolves to no component`);
}

// --- report ------------------------------------------------------------------
if (errors.length > 0) {
  for (const error of errors) console.error(`error ${error}`);
  console.error(`\nspec:check failed with ${errors.length} error(s).`);
  process.exit(1);
}

console.log(
  `\nspec:check passed (${routeTemplates.size} route handlers covered by ` +
    `${specPaths.size} spec paths).`,
);
