import { Buffer } from "node:buffer";

import {
  resolveQoeConfig,
  resolveQoeEndpoint,
  type QoeConfig,
} from "@/src/modules/analytics/domain/qoe-config";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

/**
 * One bounded consume (§6.5): the records decoded from K2 and the token that acknowledges the batch.
 * `batchId` is `null` when the stream returned no records, so the caller has nothing to settle.
 */
export type QoeBatch = {
  batchId: string | null;
  records: QoeSessionRecord[];
};

/** The read half of the K2 seam (§6.5): drain a batch, then ack or nack it. */
export type QoeConsumer = {
  /** Drains one bounded batch from the K2 subscription (§6.5). */
  consume(): Promise<QoeBatch>;
  /** Settles a fully-handled batch, so K2 removes it from the subscription. */
  ack(batchId: string): Promise<void>;
  /** Returns a batch for redelivery after a transient failure. */
  nack(batchId: string): Promise<void>;
};

/** K2 caps a consume response at 10 MB and 10 000 records (§6.5), so one tick drains one batch. */
export const QOE_CONSUME_MAX_RECORDS = 10_000;

/** The single rollup consumer's worker id; K2 leases a batch to one worker at a time (§6.5). */
export const QOE_CONSUMER_WORKER_ID = "okkhor-qoe-rollup";

/** The K2 consume envelope: records and the batch token live under `result` (§6.5). */
type ConsumeResult = {
  batch_id?: string | null;
  records?: { content?: string }[];
};
type ConsumeResponse = { result?: ConsumeResult };

/**
 * The K2 consumer (§6.5). It requests a bounded batch from the K2 subscription
 * (`POST /subscriptions/<id>/consume`), base64-decodes each record's `content` back into a
 * `QoeSessionRecord`, and returns the batch token. It never retries here — the runner decides
 * whether to ack or nack — so a failed batch is redelivered rather than silently dropped.
 */
export function createQoeK2Consumer(config: QoeConfig): QoeConsumer {
  const subscription = `${resolveQoeEndpoint(config)}/subscriptions/${config.subscriptionId}`;
  const authHeaders = { authorization: `Bearer ${config.apiToken}` };

  async function settle(path: "ack" | "nack", batchId: string): Promise<void> {
    await fetch(`${subscription}/batches/${batchId}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders },
      body: JSON.stringify({ worker_id: QOE_CONSUMER_WORKER_ID }),
    });
  }

  return {
    async consume() {
      const response = await fetch(`${subscription}/consume`, {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders },
        body: JSON.stringify({
          worker_id: QOE_CONSUMER_WORKER_ID,
          max_records: QOE_CONSUME_MAX_RECORDS,
        }),
      });

      if (!response.ok) {
        throw new Error(`K2 consume failed: HTTP ${response.status}`);
      }

      const body = (await response.json()) as ConsumeResponse;
      const raw = body.result?.records ?? [];

      if (raw.length === 0) {
        return { batchId: null, records: [] };
      }

      const records = raw.map(
        (entry) =>
          JSON.parse(Buffer.from(entry.content ?? "", "base64").toString("utf8")) as QoeSessionRecord,
      );

      return { batchId: body.result?.batch_id ?? null, records };
    },
    async ack(batchId) {
      await settle("ack", batchId);
    },
    async nack(batchId) {
      await settle("nack", batchId);
    },
  };
}

/**
 * The process's QoE consumer, or `null` when K2 is unconfigured (§7). A `null` consumer leaves the
 * rollup tick a no-op, mirroring the producer's dark-unless-configured posture.
 */
export function getQoeConsumer(): QoeConsumer | null {
  const config = resolveQoeConfig();

  return config ? createQoeK2Consumer(config) : null;
}
