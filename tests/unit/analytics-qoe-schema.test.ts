import { describe, expect, it } from "vitest";

import { recordEventSchema } from "@/src/modules/analytics/domain/analytics-schemas";

const VALID = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 2,
  rebufferSeconds: 3.5,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function parse(properties: unknown) {
  return recordEventSchema.safeParse({ name: "qoe_summary", sessionId: "s1", properties });
}

describe("the qoe_summary payload schema", () => {
  it("accepts a fully numeric payload", () => {
    expect(parse(VALID).success).toBe(true);
  });

  it("rejects a payload missing a required numeric field", () => {
    const rest = { ...VALID } as Record<string, unknown>;
    delete rest.startupMs;
    expect(parse(rest).success).toBe(false);
  });

  it("rejects a non-numeric startupMs", () => {
    expect(parse({ ...VALID, startupMs: "fast" }).success).toBe(false);
  });

  it("rejects an unknown lane", () => {
    expect(parse({ ...VALID, lane: "url" }).success).toBe(false);
  });

  it("rejects a negative counter", () => {
    expect(parse({ ...VALID, deliveredBytes: -1 }).success).toBe(false);
  });

  it("leaves a non-QoE event's free-form properties untouched", () => {
    expect(
      recordEventSchema.safeParse({
        name: "playback_start",
        sessionId: "s1",
        properties: { anything: true },
      }).success,
    ).toBe(true);
  });
});
