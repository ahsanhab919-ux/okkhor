// Emit the module-grouped API tree from the assembled OpenAPI spec.
//
// The spec (postman/specs/okkhor-api.openapi.yaml) is the contract; this renders it as a
// human-readable catalog grouped by module (OpenAPI tag), so a reviewer can read the surface
// without opening the spec or the route files. The tree is generated, never hand-edited —
// rerun `npm run api:tree` after `npm run spec:build` so it does not drift, and
// `npm run api:tree:check` (scripts/check-api-tree.mjs) fails CI when the committed copy is stale.
//
// Usage: node scripts/build-api-tree.mjs [out-file]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_FILE = join(repoRoot, "postman", "specs", "okkhor-api.openapi.yaml");
export const DEFAULT_OUT_FILE = join(repoRoot, "docs", "architecture", "api-tree.md");

const METHOD_ORDER = ["get", "post", "put", "patch", "delete", "head", "options"];
const UNTAGGED = "Untagged";

/** Render the assembled spec as the module-grouped catalog. Pure: reads the spec, returns the
 * markdown plus the counts the CLI reports. Shared by the writer and the drift checker so they
 * can never disagree about the expected content. */
export function buildApiTree() {
  const spec = load(readFileSync(SPEC_FILE, "utf8"));

  /** Whether an operation is reachable without a session. The spec's global `security` applies
   * unless the operation sets its own (an empty list means explicitly public). */
  const isPublic = (operation) => {
    const effective = operation.security !== undefined ? operation.security : spec.security ?? [];
    return !Array.isArray(effective) || effective.length === 0;
  };

  /** The distinct non-2xx status codes an operation declares, so the tree shows its failure shape. */
  const failureCodes = (operation) =>
    Object.keys(operation.responses ?? {})
      .filter((code) => /^\d{3}$/.test(code) && Number(code) >= 400)
      .sort();

  // Collect operations under their first tag; a tag's order comes from the spec's tags list.
  const modules = new Map();
  const tagOrder = [];
  for (const tag of spec.tags ?? []) {
    if (tag?.name) tagOrder.push(tag.name);
    modules.set(tag.name, { description: tag?.description ?? "", operations: [] });
  }

  let pathCount = 0;
  let operationCount = 0;
  for (const [pathKey, pathItem] of Object.entries(spec.paths ?? {})) {
    pathCount += 1;
    for (const method of METHOD_ORDER) {
      const operation = pathItem?.[method];
      if (!operation) continue;
      operationCount += 1;

      const tag = (operation.tags ?? [])[0] ?? UNTAGGED;
      if (!modules.has(tag)) {
        modules.set(tag, { description: "", operations: [] });
        tagOrder.push(tag);
      }
      modules.get(tag).operations.push({
        method,
        path: pathKey,
        operationId: operation.operationId ?? "",
        summary: operation.summary ?? "",
        public: isPublic(operation),
        failures: failureCodes(operation),
      });
    }
  }

  for (const name of modules.keys()) {
    if (!tagOrder.includes(name)) tagOrder.push(name);
  }
  tagOrder.push(...[...modules.keys()].filter((name) => !tagOrder.includes(name)));
  tagOrder.sort((a, b) => {
    if (a === UNTAGGED) return 1;
    if (b === UNTAGGED) return -1;
    return 0;
  });

  const lines = [];
  lines.push("# API Tree");
  lines.push("");
  lines.push("- Status: `Active`");
  lines.push("- Related ADRs: `ADR-002`, `ADR-011`");
  lines.push(
    "- Generated: **do not edit by hand** — run `npm run api:tree` after `npm run spec:build`",
  );
  lines.push("- Source of truth: `postman/specs/okkhor-api.openapi.yaml`");
  lines.push("");
  lines.push(
    `The Okkhor HTTP surface: **${modules.size} modules, ${pathCount} paths, ` +
      `${operationCount} operations**. Grouped by module (OpenAPI tag). Auth is a session ` +
      "(`okkhor_access` cookie) unless the row is marked public. Failures use the shared " +
      "`{ error: { code, message } }` envelope.",
  );
  lines.push("");
  lines.push("## Legend");
  lines.push("");
  lines.push("- **Auth** — `session` = a valid `okkhor_access` cookie is required; `public` = no session.");
  lines.push("- **Failures** — the declared 4xx/5xx status codes, for quick error-shape reference.");
  lines.push("");

  for (const name of tagOrder) {
    const mod = modules.get(name);
    if (!mod) continue;
    const ops = [...mod.operations].sort(
      (a, b) =>
        a.path.localeCompare(b.path) ||
        METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method),
    );
    if (ops.length === 0) continue;

    lines.push(`## ${name} (${ops.length})`);
    lines.push("");
    if (mod.description) {
      lines.push(mod.description);
      lines.push("");
    }
    lines.push("| Method | Path | Auth | Failures | Summary |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const op of ops) {
      const auth = op.public ? "public" : "session";
      const failures = op.failures.length > 0 ? op.failures.join(", ") : "—";
      const summary = op.summary.replace(/\|/g, "\\|");
      lines.push(
        `| \`${op.method.toUpperCase()}\` | \`${op.path}\` | ${auth} | ${failures} | ${summary} |`,
      );
    }
    lines.push("");
  }

  return {
    content: `${lines.join("\n").trimEnd()}\n`,
    moduleCount: modules.size,
    pathCount,
    operationCount,
  };
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const outFile = process.argv[2] ?? DEFAULT_OUT_FILE;
  const { content, moduleCount, pathCount, operationCount } = buildApiTree();
  writeFileSync(outFile, content);
  console.log(
    `Wrote ${outFile}: ${moduleCount} modules, ${pathCount} paths, ${operationCount} operations.`,
  );
}
