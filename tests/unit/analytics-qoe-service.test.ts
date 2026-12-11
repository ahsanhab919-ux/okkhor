import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const PROPERTIES = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function configureSink() {
  vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
  vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
  vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
}

function producedRecord(fetchMock: { mock: { calls: unknown[][] } }, index = 0) {
  const call = (fetchMock.mock.calls[index] ?? []) as [string, { body?: string }?];
  const body = JSON.parse(call[1]?.body ?? "{}") as { records: { content: string }[] };
  return JSON.parse(
    Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
  ) as Record<string, unknown>;
}

describe("recordEvent (qoe_summary)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetAnalyticsStoreForTesting();
  });

  it("produces the record to K2 and never writes the analytics store", async () => {
    configureSink();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));

    const event = await recordEvent(
      { name: "qoe_summary", sessionId: "sess-1", episodeId: "ep-1", properties: PROPERTIES },
      "member-1",
      { expectedLane: "hls" },
    );

    expect(event.id).toBe("sess-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const record = producedRecord(fetchMock);
    expect(record.userId).toBe("member-1");
    expect(record.lane).toBe("hls");
    expect(record.expectedLane).toBe("hls");
    expect(record.laneMismatch).toBe(false);
  });

  it("flags a lane mismatch when the played lane differs from the expected lane", async () => {
    configureSink();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));

    await recordEvent(
      { name: "qoe_summary", sessionId: "sess-2", episodeId: "ep-1", properties: PROPERTIES },
      null,
      { expectedLane: "stream" },
    );

    expect(producedRecord(fetchMock).laneMismatch).toBe(true);
  });

  it("stays dark when the K2 sink is unconfigured", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const event = await recordEvent({
      name: "qoe_summary",
      sessionId: "sess-3",
      properties: PROPERTIES,
    });

    expect(event.id).toBe("sess-3");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed QoE payload before producing", async () => {
    configureSink();
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(
      recordEvent({ name: "qoe_summary", sessionId: "sess-4", properties: { lane: "hls" } }),
    ).rejects.toMatchObject({ code: "ANALYTICS_VALIDATION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
