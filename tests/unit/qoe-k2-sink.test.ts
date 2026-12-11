import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createQoeK2Sink } from "@/src/modules/analytics/infrastructure/qoe-k2-sink";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const CONFIG = { streamId: "stream-1", subscriptionId: "sub-1", apiToken: "token-1" };

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: "member-1",
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T00:00:00.000Z",
};

function okResponse() {
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}

function errorResponse(code: number, retryable: boolean, status: number) {
  return new Response(
    JSON.stringify({ success: false, error: { code, message: `K2 ${code}`, retryable } }),
    { status },
  );
}

describe("createQoeK2Sink", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("base64-encodes the record and tags it with the lane header", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(okResponse());

    await createQoeK2Sink(CONFIG).produce(RECORD);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] ?? [];
    expect(call[0]).toBe("https://stream-1.k2.cloudflarestorage.com/produce");
    const headers = (call[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer token-1");
    const body = JSON.parse((call[1]?.body as string) ?? "{}") as {
      records: { content: string; headers: Record<string, string> }[];
    };
    expect(body.records[0]?.headers).toEqual({ "event-type": "qoe_summary", lane: "hls" });
    const decoded = JSON.parse(
      Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
    ) as QoeSessionRecord;
    expect(decoded.id).toBe("sess-1");
  });

  it("retries a retryable K2 failure (10211) and then succeeds", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(errorResponse(10211, true, 503))
      .mockResolvedValueOnce(okResponse());

    await createQoeK2Sink(CONFIG).produce(RECORD);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry the unknown-outcome code (10212)", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(errorResponse(10212, false, 503));

    await expect(createQoeK2Sink(CONFIG).produce(RECORD)).rejects.toThrow(/K2 produce failed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a terminal failure without retrying", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(errorResponse(10204, false, 400));

    await expect(createQoeK2Sink(CONFIG).produce(RECORD)).rejects.toThrow(/K2 produce failed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
