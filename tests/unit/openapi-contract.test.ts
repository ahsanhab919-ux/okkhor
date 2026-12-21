import {
  loadOpenApiDocument,
  responseSchemaFor,
  validateResponse,
  validateValue,
  type OpenApiDocument,
} from "../support/openapi-contract";

// A tiny document stands in for `#/components/...` so `$ref` resolution can be exercised in isolation.
const fixture: OpenApiDocument = {
  components: {
    schemas: {
      Leaf: { type: "string", minLength: 2 },
    },
  },
};

const spec: OpenApiDocument = loadOpenApiDocument();

describe("validateValue — object schemas", () => {
  it("accepts an object that satisfies required and properties", () => {
    const schema = {
      type: "object",
      required: ["code", "message"],
      properties: { code: { type: "string" }, message: { type: "string" } },
    };

    expect(validateValue(fixture, { code: "A", message: "ok" }, schema)).toEqual([]);
  });

  it("reports a missing required property", () => {
    const schema = { type: "object", required: ["code", "message"], properties: {} };
    const errors = validateValue(fixture, { code: "A" }, schema);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("missing required property");
    expect(errors[0]).toContain("message");
    expect(errors[0]).toContain("$");
  });

  it("reports a value of the wrong type with the actual type", () => {
    const errors = validateValue(fixture, 42, { type: "string" });

    expect(errors[0]).toContain("expected type string");
    expect(errors[0]).toContain("received number");
  });

  it("rejects an unexpected property when additionalProperties is false", () => {
    const schema = {
      type: "object",
      properties: { code: { type: "string" } },
      additionalProperties: false,
    };

    expect(validateValue(fixture, { code: "A", extra: 1 }, schema)).toEqual([
      '$.extra: unexpected property "extra"',
    ]);
  });

  it("validates unknown properties against a schema-valued additionalProperties", () => {
    const schema = {
      type: "object",
      properties: {},
      additionalProperties: { type: "integer" },
    };

    expect(validateValue(fixture, { count: 3 }, schema)).toEqual([]);
    expect(validateValue(fixture, { count: "3" }, schema)[0]).toContain("expected type integer");
  });
});

describe("validateValue — scalars and constraints", () => {
  it("checks const and enum membership", () => {
    expect(validateValue(fixture, "ok", { const: "ok" })).toEqual([]);
    expect(validateValue(fixture, "bad", { const: "ok" })[0]).toContain("constant");
    expect(validateValue(fixture, "ready", { enum: ["ready", "not_ready"] })).toEqual([]);
    expect(validateValue(fixture, "nope", { enum: ["ready", "not_ready"] })[0]).toContain("is not one of");
  });

  it("checks string length and pattern", () => {
    expect(validateValue(fixture, "abcdef", { type: "string", minLength: 3, maxLength: 6 })).toEqual([]);
    expect(validateValue(fixture, "ab", { type: "string", minLength: 3 })[0]).toContain("at least 3 character");
    expect(validateValue(fixture, "abcdefg", { type: "string", maxLength: 6 })[0]).toContain("at most 6 character");
    expect(validateValue(fixture, "123456", { type: "string", pattern: "^\\d{6}$" })).toEqual([]);
    expect(validateValue(fixture, "12ab56", { type: "string", pattern: "^\\d{6}$" })[0]).toContain("does not match");
  });

  it("checks numeric bounds and integer-ness", () => {
    expect(validateValue(fixture, 5, { type: "integer", minimum: 1, maximum: 10 })).toEqual([]);
    expect(validateValue(fixture, 0, { type: "integer", minimum: 1 })[0]).toContain("below the minimum");
    expect(validateValue(fixture, 11, { type: "integer", maximum: 10 })[0]).toContain("above the maximum");
    expect(validateValue(fixture, 1.5, { type: "integer" })[0]).toContain("expected type integer");
    expect(validateValue(fixture, 1.5, { type: "number" })).toEqual([]);
  });

  it("checks the date-time and email formats", () => {
    expect(validateValue(fixture, new Date().toISOString(), { type: "string", format: "date-time" })).toEqual([]);
    expect(validateValue(fixture, "not-a-date", { type: "string", format: "date-time" })[0]).toContain("date-time");
    expect(validateValue(fixture, "a@b.co", { type: "string", format: "email" })).toEqual([]);
    expect(validateValue(fixture, "nope", { type: "string", format: "email" })[0]).toContain("email address");
  });

  it("accepts the null type used for explicitly nullable fields", () => {
    const nullable = { oneOf: [{ type: "boolean" }, { type: "null" }] };

    expect(validateValue(fixture, true, nullable)).toEqual([]);
    expect(validateValue(fixture, null, nullable)).toEqual([]);
    expect(validateValue(fixture, "true", nullable)[0]).toContain("expected exactly one oneOf branch");
  });
});

describe("validateValue — combinators, arrays, and $ref", () => {
  it("requires exactly one oneOf branch to match", () => {
    const ambiguous = { oneOf: [{ type: "number" }, { type: "integer" }] };

    expect(validateValue(fixture, 1, ambiguous)[0]).toContain("2 matched");
    expect(validateValue(fixture, 1.5, ambiguous)).toEqual([]);
  });

  it("requires every allOf branch to match", () => {
    const combined = { allOf: [{ type: "object" }, { required: ["id"] }] };

    expect(validateValue(fixture, { id: "x" }, combined)).toEqual([]);
    expect(validateValue(fixture, {}, combined)[0]).toContain("missing required property");
  });

  it("validates array items and length bounds", () => {
    const schema = { type: "array", items: { type: "string" }, minItems: 1, maxItems: 2 };

    expect(validateValue(fixture, ["a", "b"], schema)).toEqual([]);
    expect(validateValue(fixture, [], schema)[0]).toContain("at least 1 item");
    expect(validateValue(fixture, ["a", "b", "c"], schema)[0]).toContain("at most 2 item");
    expect(validateValue(fixture, [1], schema)[0]).toContain("$[0]: expected type string");
  });

  it("resolves a $ref to a component", () => {
    expect(validateValue(fixture, "ab", { $ref: "#/components/schemas/Leaf" })).toEqual([]);
    expect(validateValue(fixture, "a", { $ref: "#/components/schemas/Leaf" })[0]).toContain("at least 2 character");
  });

  it("applies sibling keywords alongside a $ref", () => {
    const schema = { $ref: "#/components/schemas/Leaf", maxLength: 1 };

    expect(validateValue(fixture, "ab", schema)[0]).toContain("at most 1 character");
  });

  it("treats an unimplemented keyword as an error rather than ignoring it", () => {
    const errors = validateValue(fixture, "x", { type: "string", patternProperties: {} });

    expect(errors.some((error) => error.includes("patternProperties"))).toBe(true);
  });

  it("reports an unsupported format", () => {
    const errors = validateValue(fixture, "x", { type: "string", format: "uuid" });

    expect(errors.some((error) => error.includes("unsupported format"))).toBe(true);
  });

  it("fails loudly on a dangling $ref", () => {
    expect(() => validateValue(fixture, "x", { $ref: "#/components/schemas/Missing" })).toThrow(/resolves to no component/);
  });
});

describe("responseSchemaFor — resolving the committed spec", () => {
  it("returns the schema the document declares for a real endpoint", () => {
    const schema = responseSchemaFor(spec, { method: "get", path: "/api/health", status: 200 });

    // The 200 is a `$ref`; `responseSchemaFor` returns the declared node unresolved, and
    // `validateResponse` resolves it (the 401 case above and `validateResponse` below cover that).
    expect(schema.$ref).toBe("#/components/schemas/RuntimeStatus");
  });

  it("resolves a shared response component (401 -> ErrorEnvelope)", () => {
    const schema = responseSchemaFor(spec, { method: "get", path: "/api/notifications", status: 401 });

    expect(schema.$ref).toBe("#/components/schemas/ErrorEnvelope");
  });

  it("throws when the status is undocumented", () => {
    expect(() => responseSchemaFor(spec, { method: "get", path: "/api/health", status: 404 })).toThrow(
      /documents no 404 response/,
    );
  });

  it("throws when the path is undocumented", () => {
    expect(() => responseSchemaFor(spec, { method: "get", path: "/api/does-not-exist", status: 200 })).toThrow(
      /spec has no path/,
    );
  });
});

describe("validateResponse — against the committed spec", () => {
  it("accepts a conforming health payload", () => {
    const body = {
      name: "Okkhor",
      status: "ok",
      architecture: "modular-monolith",
      defaultLocale: "bn-BD",
      summary: "up",
      timestamp: new Date().toISOString(),
    };

    expect(validateResponse(spec, { method: "get", path: "/api/health", status: 200 }, body)).toEqual([]);
  });

  it("rejects a health payload whose status drifted from the documented constant", () => {
    const body = {
      name: "Okkhor",
      status: "degraded",
      architecture: "modular-monolith",
      defaultLocale: "bn-BD",
      summary: "up",
      timestamp: new Date().toISOString(),
    };

    expect(validateResponse(spec, { method: "get", path: "/api/health", status: 200 }, body)[0]).toContain("constant");
  });

  it("accepts the readiness payload shape, including a null outbox", () => {
    const body = {
      status: "ready",
      database: "memory",
      scheduler: { state: "not_started", leader: null, lastTickAt: null },
      outbox: null,
      delivery: "ok",
      checkedAt: new Date().toISOString(),
    };

    expect(validateResponse(spec, { method: "get", path: "/api/health/ready", status: 200 }, body)).toEqual([]);
  });

  it("rejects an error envelope missing its message", () => {
    const errors = validateResponse(spec, { method: "get", path: "/api/notifications", status: 401 }, {
      error: { code: "AUTH_UNAUTHORIZED" },
    });

    expect(errors[0]).toContain("$.error: missing required property");
  });
});
