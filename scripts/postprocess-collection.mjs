// Post-process the generated Postman collection so its auth actually works.
//
// `postman spec generate collection` maps an OpenAPI `apiKey`/`in: cookie`
// security scheme into Postman's API-Key auth with `in: header` (Postman's
// API-Key auth supports only header/query, never cookies). The Okkhor backend
// authenticates from the HttpOnly `okkhor_access` cookie, so a bare header would
// never authenticate a protected request.
//
// This rewrites the collection-level auth block to emit a `Cookie` header
// carrying `okkhor_access={{apiKey}}`, which every request inherits. The fix is
// idempotent and must run after each `spec generate collection`.
//
// Run: node scripts/postprocess-collection.mjs "postman/collections/Okkhor API (generated)"
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const collectionDir = process.argv[2];
if (!collectionDir) {
  throw new Error(
    'Usage: node scripts/postprocess-collection.mjs "<collection dir>"',
  );
}

const definitionPath = join(collectionDir, ".resources", "definition.yaml");
let yaml = readFileSync(definitionPath, "utf8");

if (yaml.includes('value: "okkhor_access={{apiKey}}"')) {
  console.log("Collection auth already uses the okkhor_access cookie; nothing to do.");
  process.exit(0);
}

const OLD_CREDENTIALS = [
  "      key: okkhor_access",
  '      value: "{{apiKey}}"',
  "      in: header",
].join("\n");
const NEW_CREDENTIALS = [
  "      key: Cookie",
  '      value: "okkhor_access={{apiKey}}"',
  "      in: header",
].join("\n");

if (!yaml.includes(OLD_CREDENTIALS)) {
  throw new Error(
    `Could not find the expected collection auth block in ${definitionPath}. ` +
      "The generator output changed; update this script.",
  );
}

yaml = yaml
  .replace("    name: apikey auth", "    name: Session cookie (okkhor_access)")
  .replace(OLD_CREDENTIALS, NEW_CREDENTIALS);

writeFileSync(definitionPath, yaml);
console.log(`Rewrote collection auth to send the okkhor_access cookie in ${definitionPath}`);
