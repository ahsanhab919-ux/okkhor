// Assemble the single OpenAPI 3.1 spec from the per-module fragments under
// postman/specs/_fragments/. Run: node scripts/build-openapi-spec.mjs
//
// Each fragment is a standalone, independently lintable OpenAPI document. This
// script unions their paths + components into postman/specs/okkhor-api.openapi.yaml,
// the artifact used to generate the Postman collection.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { load, dump } from "js-yaml";

const FRAGMENT_DIR = "postman/specs/_fragments";
const OUT_FILE = process.argv[2] ?? "postman/specs/okkhor-api.openapi.yaml";

const files = readdirSync(FRAGMENT_DIR)
  .filter((name) => name.endsWith(".yaml") || name.endsWith(".yml"))
  .sort();

if (files.length === 0) {
  throw new Error(`No fragments found in ${FRAGMENT_DIR}`);
}

const merged = {
  openapi: "3.1.0",
  info: undefined,
  servers: [],
  security: [],
  tags: [],
  paths: {},
  components: {
    securitySchemes: {},
    parameters: {},
    responses: {},
    schemas: {},
  },
};

const seenTag = new Set();
const seenSecurityScheme = new Set();

for (const file of files) {
  const doc = load(readFileSync(join(FRAGMENT_DIR, file), "utf8"));
  if (!doc || typeof doc !== "object") continue;

  if (!merged.info && doc.info) merged.info = doc.info;
  if (Array.isArray(doc.servers) && merged.servers.length === 0) {
    merged.servers = doc.servers;
  }
  if (Array.isArray(doc.security) && merged.security.length === 0) {
    merged.security = doc.security;
  }

  for (const tag of doc.tags ?? []) {
    if (tag?.name && !seenTag.has(tag.name)) {
      seenTag.add(tag.name);
      merged.tags.push(tag);
    }
  }

  for (const [pathKey, pathItem] of Object.entries(doc.paths ?? {})) {
    if (merged.paths[pathKey]) {
      Object.assign(merged.paths[pathKey], pathItem);
    } else {
      merged.paths[pathKey] = pathItem;
    }
  }

  const components = doc.components ?? {};
  // Shared, defined once here (00-shared.yaml) and repeated in fragments so each
  // fragment lints standalone: keep the first definition, ignore later repeats.
  for (const key of ["parameters", "responses", "securitySchemes"]) {
    for (const [name, value] of Object.entries(components[key] ?? {})) {
      if (merged.components[key][name] !== undefined) continue;
      merged.components[key][name] = value;
    }
  }
  // Schemas are per-module and uniquely named. A fragment may repeat a shared
  // schema (identical) so it lints standalone; a repeat with different content
  // is a real conflict.
  for (const [name, value] of Object.entries(components.schemas ?? {})) {
    const existing = merged.components.schemas[name];
    if (existing !== undefined) {
      if (JSON.stringify(existing) !== JSON.stringify(value)) {
        throw new Error(`Conflicting components.schemas.${name} (from ${file})`);
      }
      continue;
    }
    merged.components.schemas[name] = value;
  }
}

const pathCount = Object.keys(merged.paths).length;
const opCount = Object.values(merged.paths).reduce(
  (n, item) =>
    n +
    Object.keys(item).filter((k) =>
      ["get", "post", "put", "patch", "delete", "head", "options"].includes(k),
    ).length,
  0,
);

writeFileSync(OUT_FILE, dump(merged, { lineWidth: 120, noRefs: true }));
console.log(
  `Wrote ${OUT_FILE}: ${pathCount} paths, ${opCount} operations, ` +
    `${Object.keys(merged.components.schemas).length} schemas.`,
);
