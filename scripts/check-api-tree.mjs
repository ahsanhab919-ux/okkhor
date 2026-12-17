#!/usr/bin/env node
// Documentation-drift guard for the generated API tree.
//
// docs/architecture/api-tree.md is generated from the assembled OpenAPI spec by
// scripts/build-api-tree.mjs. A spec change without a matching `npm run api:tree` would leave the
// committed catalog describing an older surface, so fail when the committed file differs from a
// fresh render. Mirrors check-api-coverage.mjs's staleness check for the spec artifact itself.
//
// Usage: node scripts/check-api-tree.mjs   (also wired as `npm run api:tree:check`)
import { readFileSync } from "node:fs";

import { buildApiTree, DEFAULT_OUT_FILE } from "./build-api-tree.mjs";

const { content, moduleCount, pathCount, operationCount } = buildApiTree();

let committed;
try {
  committed = readFileSync(DEFAULT_OUT_FILE, "utf8");
} catch {
  console.error("error docs/architecture/api-tree.md is missing — run `npm run api:tree`");
  process.exit(1);
}

if (committed !== content) {
  console.error(
    "error docs/architecture/api-tree.md is stale — run `npm run api:tree` and commit the result",
  );
  process.exit(1);
}

console.log(
  `api:tree:check passed (docs/architecture/api-tree.md matches the spec: ` +
    `${moduleCount} modules, ${pathCount} paths, ${operationCount} operations).`,
);
