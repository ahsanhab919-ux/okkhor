import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  createQoeK2Consumer,
  QOE_CONSUMER_WORKER_ID,
} from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";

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

function content(value: QoeSessionRecord): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

function consumeResponse(records: { content: string }[], batchId: string | null = "batch-1") {
  return new Response(
    JSON.stringify({
      result: { batch_id: batchId, leased_until_ms: 1790165100000, records },
      success: true,
      errors: [],
      messages: [],
    }),
    { status: 200 },
  );
}

describe("createQoeK2Consumer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("decodes a batch's base64 records and returns the batch token", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(consumeResponse([{ content: content(RECORD) }]));

    const batch = await createQoeK2Consumer(CONFIG).consume();

    expect(batch.batchId).toBe("batch-1");
    expect(batch.records).toHaveLength(1);
    expect(batch.records[0]?.id).toBe("sess-1");
    const call = fetchMock.mock.calls[0] ?? [];
    expect(call[0]).toBe("https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/consume");
    const headers = (call[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer token-1");
    const body = JSON.parse((call[1]?.body as string) ?? "{}") as Record<string, unknown>;
    expect(body).toEqual({ worker_id: QOE_CONSUMER_WORKER_ID, max_records: 10_000 });
  });

  it("returns a null batch token when the stream is empty", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(consumeResponse([], null));

    const batch = await createQoeK2Consumer(CONFIG).consume();

    expect(batch.batchId).toBeNull();
    expect(batch.records).toEqual([]);
  });

  it("settles a batch by worker id on the subscription's ack and nack paths", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const consumer = createQoeK2Consumer(CONFIG);

    await consumer.ack("batch-1");
    await consumer.nack("batch-1");

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/batches/batch-1/ack",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/batches/batch-1/nack",
    );
    const body = JSON.parse(
      ((fetchMock.mock.calls[0]?.[1] as { body: string }).body),
    ) as Record<string, unknown>;
    expect(body).toEqual({ worker_id: QOE_CONSUMER_WORKER_ID });
  });

  it("surfaces a transport failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 503 }));

    await expect(createQoeK2Consumer(CONFIG).consume()).rejects.toThrow(/K2 consume failed/);
  });
});
