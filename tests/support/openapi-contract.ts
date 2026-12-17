// Response-shape contract harness.
//
// `scripts/check-api-coverage.mjs` (`npm run spec:check`) proves every `app/api` route is *documented*
// in the assembled OpenAPI document, but it never runs a handler. An implementation can therefore
// drift from the schema it advertises — a renamed field, a dropped key, a scalar that became a string
// — and every gate still passes. This harness closes that gap for the endpoints the contract tests
// drive: it loads the committed spec, resolves the response schema for a `(method, path, status)`, and
// validates a handler's real JSON body against it.
//
// It is a *structural* validator for the JSON Schema subset this spec actually uses (see the guard in
// `validateNode`): `$ref`, `type` (string or array, including `"null"`), `const`, `enum`, `required`,
// `properties`, `items`, `additionalProperties`, `oneOf`, `allOf`, `pattern`, `format`
// (`date-time`/`email`), `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`. Any
// other keyword is reported as an error rather than ignored, so extending the spec with a new keyword
// surfaces here instead of passing vacuously.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
// `js-yaml` ships no type declarations and is reached transitively (the same hoisted copy the
// `spec:build` / `spec:check` scripts load), so it is required as an untyped module.
const yaml = require("js-yaml") as { load: (source: string) => unknown };

const SPEC_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "postman",
  "specs",
  "okkhor-api.openapi.yaml",
);

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete" | "head" | "options";
export type OpenApiDocument = Record<string, unknown>;
export type ContractTarget = { method: HttpMethod; path: string; status: number };

type Schema = Record<string, unknown>;

// Keywords that carry no assertion about the instance (annotations) versus keywords this validator
// implements. Together they whitelist the keys a schema node may carry.
const ANNOTATION_KEYWORDS = new Set([
  "$id",
  "$schema",
  "title",
  "description",
  "examples",
  "example",
  "default",
  "deprecated",
  "readOnly",
  "writeOnly",
  "$comment",
  "externalDocs",
  "xml",
]);
const VALIDATION_KEYWORDS = new Set([
  "type",
  "const",
  "enum",
  "required",
  "properties",
  "items",
  "additionalProperties",
  "oneOf",
  "allOf",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);
const KNOWN_FORMATS = new Set(["date-time", "email"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && deepEqual(a[key], b[key]));
  }
  return false;
}

function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
  switch (type) {
    case "null":
      return value === null;
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "object":
      return isObject(value);
    case "array":
      return Array.isArray(value);
    default:
      return false;
  }
}

/** A JSON pointer path rendered as a data location (`$`, `$.error.code`, `$.items[0]`). */
function where(path: string[]): string {
  return path.reduce((acc, segment) => (/^\d+$/.test(segment) ? `${acc}[${segment}]` : `${acc}.${segment}`), "$");
}

/** Resolve a local `#/...` JSON pointer within the document. */
function resolvePointer(doc: OpenApiDocument, ref: string): unknown {
  if (!ref.startsWith("#/")) {
    throw new Error(`non-local $ref "${ref}" — the merged spec cannot resolve it`);
  }
  let cursor: unknown = doc;
  for (const raw of ref.slice(2).split("/")) {
    const segment = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isObject(cursor) || !(segment in cursor)) {
      throw new Error(`$ref "${ref}" resolves to no component`);
    }
    cursor = cursor[segment];
  }
  return cursor;
}

/** Follow `$ref` chains to the referenced node (used for response objects and path items, which are
 * never annotated alongside their `$ref` in this spec). */
function deref(doc: OpenApiDocument, node: unknown): unknown {
  let cursor = node;
  const seen = new Set<string>();
  while (isObject(cursor) && typeof cursor.$ref === "string") {
    if (seen.has(cursor.$ref)) throw new Error(`circular $ref chain at ${cursor.$ref}`);
    seen.add(cursor.$ref);
    cursor = resolvePointer(doc, cursor.$ref);
  }
  return cursor;
}

/**
 * Resolve `$ref` on a schema node. JSON Schema 2020-12 lets a `$ref` sit beside other keywords that
 * then apply as well, so a node with siblings becomes the intersection of the target and the
 * siblings (`allOf`). Nodes without `$ref` are returned unchanged.
 */
function mergeRefs(doc: OpenApiDocument, schema: Schema, seen: Set<string> = new Set()): Schema {
  if (typeof schema.$ref !== "string") return schema;

  const ref = schema.$ref;
  if (seen.has(ref)) throw new Error(`circular $ref chain at ${ref}`);
  seen.add(ref);

  const target = resolvePointer(doc, ref);
  if (!isObject(target)) throw new Error(`$ref "${ref}" does not resolve to an object`);

  const siblings = { ...schema };
  delete siblings.$ref;
  const resolved = mergeRefs(doc, target, seen);

  return Object.keys(siblings).length === 0 ? resolved : { allOf: [resolved, siblings] };
}

/** The response schema the document declares for `(method, path, status)`. Throws when the operation
 * or the status is undocumented — an undocumented response is itself a contract violation. */
export function responseSchemaFor(doc: OpenApiDocument, target: ContractTarget): Schema {
  const label = `${target.method.toUpperCase()} ${target.path}`;
  const paths = doc.paths;
  if (!isObject(paths)) throw new Error("spec has no `paths` object");

  const pathItem = paths[target.path];
  if (!isObject(pathItem)) throw new Error(`spec has no path ${target.path}`);

  const operation = pathItem[target.method];
  if (!isObject(operation)) throw new Error(`spec has no ${label}`);

  const responses = operation.responses;
  if (!isObject(responses)) throw new Error(`spec declares no responses for ${label}`);

  const rawResponse = responses[String(target.status)];
  if (rawResponse === undefined) throw new Error(`spec documents no ${target.status} response for ${label}`);

  const response = deref(doc, rawResponse);
  if (!isObject(response)) throw new Error(`the ${target.status} response for ${label} does not resolve to an object`);

  const content = response.content;
  const media = isObject(content) ? content["application/json"] : undefined;
  const schema = isObject(media) ? media.schema : undefined;
  if (!isObject(schema)) {
    throw new Error(`spec declares no application/json schema for the ${target.status} response of ${label}`);
  }

  return schema;
}

function validateNode(doc: OpenApiDocument, value: unknown, schema: Schema, path: string[], errors: string[]): void {
  const effective = mergeRefs(doc, schema);
  if (effective !== schema) {
    validateNode(doc, value, effective, path, errors);
    return;
  }

  for (const key of Object.keys(schema)) {
    if (!VALIDATION_KEYWORDS.has(key) && !ANNOTATION_KEYWORDS.has(key)) {
      errors.push(`${where(path)}: schema uses a keyword this validator does not implement ("${key}")`);
    }
  }
  if (typeof schema.format === "string" && !KNOWN_FORMATS.has(schema.format)) {
    errors.push(`${where(path)}: schema uses an unsupported format ("${schema.format}")`);
  }

  if (schema.type !== undefined) {
    const types = (Array.isArray(schema.type) ? schema.type : [schema.type]).map(String);
    if (!types.some((type) => matchesType(value, type))) {
      errors.push(`${where(path)}: expected type ${types.join(" | ")}, received ${typeName(value)}`);
    }
  }

  if ("const" in schema && !deepEqual(value, schema.const)) {
    errors.push(`${where(path)}: expected the constant ${JSON.stringify(schema.const)}, received ${JSON.stringify(value)}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((allowed) => deepEqual(value, allowed))) {
    errors.push(`${where(path)}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`);
  }

  if (Array.isArray(schema.required) && isObject(value)) {
    for (const name of schema.required) {
      if (!(name in value)) errors.push(`${where(path)}: missing required property "${name}"`);
    }
  }

  if (isObject(schema.properties) && isObject(value)) {
    for (const [name, subschema] of Object.entries(schema.properties)) {
      if (isObject(subschema) && name in value) validateNode(doc, value[name], subschema, [...path, name], errors);
    }
  }

  if (isObject(value) && schema.additionalProperties !== undefined && schema.additionalProperties !== true) {
    const declared = isObject(schema.properties) ? new Set(Object.keys(schema.properties)) : new Set<string>();
    const extra = Object.keys(value).filter((key) => !declared.has(key));
    if (schema.additionalProperties === false) {
      for (const key of extra) errors.push(`${where([...path, key])}: unexpected property "${key}"`);
    } else if (isObject(schema.additionalProperties)) {
      for (const key of extra) {
        validateNode(doc, value[key], schema.additionalProperties, [...path, key], errors);
      }
    }
  }

  if (Array.isArray(value)) {
    if (isObject(schema.items)) {
      value.forEach((item, index) => validateNode(doc, item, schema.items as Schema, [...path, String(index)], errors));
    }
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errors.push(`${where(path)}: expected at least ${schema.minItems} item(s), received ${value.length}`);
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      errors.push(`${where(path)}: expected at most ${schema.maxItems} item(s), received ${value.length}`);
    }
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push(`${where(path)}: expected at least ${schema.minLength} character(s), received ${value.length}`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errors.push(`${where(path)}: expected at most ${schema.maxLength} character(s), received ${value.length}`);
    }
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${where(path)}: "${value}" does not match /${schema.pattern}/`);
    }
    if (schema.format === "date-time" && Number.isNaN(Date.parse(value))) {
      errors.push(`${where(path)}: "${value}" is not an RFC 3339 date-time`);
    }
    if (schema.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      errors.push(`${where(path)}: "${value}" is not an email address`);
    }
  }

  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errors.push(`${where(path)}: ${value} is below the minimum of ${schema.minimum}`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errors.push(`${where(path)}: ${value} is above the maximum of ${schema.maximum}`);
    }
  }

  if (Array.isArray(schema.oneOf)) {
    const matched = schema.oneOf.filter((branch) => isObject(branch) && isValid(doc, value, branch)).length;
    if (matched !== 1) {
      errors.push(`${where(path)}: expected exactly one oneOf branch to match, ${matched} matched`);
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const branch of schema.allOf) {
      if (isObject(branch)) validateNode(doc, value, branch, path, errors);
    }
  }
}

function isValid(doc: OpenApiDocument, value: unknown, schema: Schema): boolean {
  const errors: string[] = [];
  validateNode(doc, value, schema, [], errors);
  return errors.length === 0;
}

/** Validate `value` against a raw schema node. Returns one message per violation; empty means valid. */
export function validateValue(doc: OpenApiDocument, value: unknown, schema: Schema): string[] {
  const errors: string[] = [];
  validateNode(doc, value, schema, [], errors);
  return errors;
}

/** Validate a handler's JSON body against the response schema the document declares for it. */
export function validateResponse(doc: OpenApiDocument, target: ContractTarget, body: unknown): string[] {
  return validateValue(doc, body, responseSchemaFor(doc, target));
}

let cachedDocument: OpenApiDocument | undefined;

/** The committed, assembled OpenAPI document (`postman/specs/okkhor-api.openapi.yaml`), read once. */
export function loadOpenApiDocument(): OpenApiDocument {
  if (cachedDocument) return cachedDocument;

  const parsed = yaml.load(readFileSync(SPEC_FILE, "utf8"));
  if (!isObject(parsed)) throw new Error(`could not parse an OpenAPI document from ${SPEC_FILE}`);

  cachedDocument = parsed;
  return cachedDocument;
}
