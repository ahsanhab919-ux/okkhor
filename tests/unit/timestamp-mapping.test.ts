import { describe, expect, it } from "vitest";

import { toIso, toIsoRequired } from "@/src/modules/platform/infrastructure/timestamp-mapping";

describe("toIso", () => {
  it("returns undefined for null/undefined", () => {
    expect(toIso(null)).toBeUndefined();
    expect(toIso(undefined)).toBeUndefined();
  });

  it("serialises a Date to an ISO-8601 instant", () => {
    expect(toIso(new Date("2026-12-03T10:00:00.000Z"))).toBe("2026-12-03T10:00:00.000Z");
  });

  it("passes a string through unchanged", () => {
    expect(toIso("2026-12-03T10:00:00.000Z")).toBe("2026-12-03T10:00:00.000Z");
  });
});

describe("toIsoRequired", () => {
  it("serialises a Date and passes a string through", () => {
    expect(toIsoRequired(new Date("2026-12-03T10:00:00.000Z"))).toBe("2026-12-03T10:00:00.000Z");
    expect(toIsoRequired("2026-12-03T10:00:00.000Z")).toBe("2026-12-03T10:00:00.000Z");
  });
});
