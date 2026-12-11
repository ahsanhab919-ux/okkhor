import { Buffer } from "node:buffer";

import { resolveQoeConfig, resolveQoeEndpoint, type QoeConfig } from "@/src/modules/analytics/domain/qoe-config";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

/** How many times a retryable produce is retried before it is surfaced as an error. */
export const QOE_SINK_MAX_ATTEMPTS = 3;

/** The QoE sink port — the one method the service calls, so tests inject a fake (§6.4). */
export type QoeSink = {
  produce(record: QoeSessionRecord): Promise<void>;
};

/** K2's produce error body (§6.4): `{ success: false, error: { code, message, retryable } }`. */
type ProduceError = { code?: number; message?: string; retryable?: boolean };
type ProduceBody = { success?: boolean; error?: ProduceError };

type ProduceAttempt = { ok: true } | { ok: false; retryable: boolean; detail: string };

/**
 * `true` when K2 says a failed produce may be retried unchanged. K2 states the decision explicitly
 * (`error.retryable`): `10212` ("unknown outcome" — the batch may or may not have been stored)
 * reports `retryable: false` and must **never** be retried, since K2 does not deduplicate (§6.4).
 * Only when K2 returns no error object do we fall back to the HTTP status for a transport-level
 * failure.
 */
function isRetryable(status: number, error: ProduceError | undefined): boolean {
  return error?.retryable ?? (status >= 500 || status === 408 || status === 429);
}

async function produceOnce(config: QoeConfig, record: QoeSessionRecord): Promise<ProduceAttempt> {
  const content = Buffer.from(JSON.stringify(record), "utf8").toString("base64");

  const response = await fetch(`${resolveQoeEndpoint(config)}/produce`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiToken}`,
    },
    body: JSON.stringify({
      records: [{ content, headers: { "event-type": "qoe_summary", lane: record.lane } }],
    }),
  });

  let body: ProduceBody = {};

  try {
    body = (await response.json()) as ProduceBody;
  } catch {
    // A non-JSON body is treated as an unlabelled transport failure.
  }

  if (response.ok && body.success !== false) {
    return { ok: true };
  }

  const error = body.error;
  const labelled = error?.code !== undefined ? ` (K2 ${error.code})` : "";

  return {
    ok: false,
    retryable: isRetryable(response.status, error),
    detail: error?.message || `HTTP ${response.status}${labelled}`,
  };
}

/**
 * The K2 producer for QoE records (TQ design §6.4). It base64-encodes the record as the K2 record
 * `content`, tags it with routing headers, and retries **only** a retryable failure (`10211`) — never
 * the unknown-outcome code (`10212`). It throws on a terminal failure, which the service surfaces.
 */
export function createQoeK2Sink(config: QoeConfig): QoeSink {
  return {
    async produce(record) {
      let lastDetail = "";

      for (let attempt = 1; attempt <= QOE_SINK_MAX_ATTEMPTS; attempt += 1) {
        const result = await produceOnce(config, record);

        if (result.ok) {
          return;
        }

        lastDetail = result.detail;

        if (!result.retryable) {
          break;
        }
      }

      throw new Error(`K2 produce failed: ${lastDetail}`);
    },
  };
}

/**
 * The process's QoE sink, or `null` when K2 is unconfigured (§7). A `null` sink leaves the QoE path
 * dark: the beacon is still accepted, but nothing is produced.
 */
export function getQoeSink(): QoeSink | null {
  const config = resolveQoeConfig();

  return config ? createQoeK2Sink(config) : null;
}
