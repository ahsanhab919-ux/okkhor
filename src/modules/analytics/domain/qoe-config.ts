/**
 * The QoE ingest configuration, resolved from the environment (TQ design §6.3). The QoE path is
 * dark unless this resolves, mirroring the Stream lane's dark-unless-configured posture: an
 * unconfigured environment records no QoE rather than failing at request time.
 */
export type QoeConfig = {
  /** The K2 stream id; the produce/consume host is derived from it. */
  streamId: string;
  /** The K2 subscription the rollup consumer drains (§6.5); created once on the stream. */
  subscriptionId: string;
  /** A `K2`-scoped API token (produce for the sink, consume for the runner); server-only. */
  apiToken: string;
};

export function resolveQoeConfig(): QoeConfig | undefined {
  const streamId = process.env.QOE_K2_STREAM_ID?.trim();
  const subscriptionId = process.env.QOE_K2_SUBSCRIPTION_ID?.trim();
  const apiToken = process.env.QOE_K2_API_TOKEN?.trim();

  if (!streamId || !subscriptionId || !apiToken) {
    return undefined;
  }

  return { streamId, subscriptionId, apiToken };
}

/** The K2 HTTP endpoint root for a stream (`§6.3`); the caller appends `/produce`, `/consume`, …. */
export function resolveQoeEndpoint(config: QoeConfig): string {
  return `https://${config.streamId}.k2.cloudflarestorage.com`;
}

/**
 * The cost rate table behind a seam (TQ design §6.7, D8); a real Cloudflare billing feed replaces
 * these later. Both rates default to `0` so an unconfigured environment computes a zero estimate
 * rather than throwing.
 */
export type QoeRates = {
  /** R2 egress price, US dollars per gigabyte delivered. */
  r2EgressUsdPerGb: number;
  /** Cloudflare Stream price, US dollars per delivered minute. */
  streamUsdPerMinute: number;
};

function readNonNegative(value: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(value ?? "");

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function resolveQoeRates(): QoeRates {
  return {
    r2EgressUsdPerGb: readNonNegative(process.env.QOE_R2_EGRESS_USD_PER_GB, 0),
    streamUsdPerMinute: readNonNegative(process.env.QOE_STREAM_USD_PER_MINUTE, 0),
  };
}
