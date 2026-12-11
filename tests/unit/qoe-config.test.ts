import { afterEach, describe, expect, it, vi } from "vitest";

import {
  resolveQoeConfig,
  resolveQoeEndpoint,
  resolveQoeRates,
} from "@/src/modules/analytics/domain/qoe-config";

describe("resolveQoeConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is undefined until the stream id, subscription id, and token are all set", () => {
    vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
    vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "");
    vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
    expect(resolveQoeConfig()).toBeUndefined();

    vi.stubEnv("QOE_K2_API_TOKEN", "");
    vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
    expect(resolveQoeConfig()).toBeUndefined();

    vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
    expect(resolveQoeConfig()).toEqual({
      streamId: "stream-1",
      subscriptionId: "sub-1",
      apiToken: "token-1",
    });
  });

  it("derives the K2 endpoint host from the stream id", () => {
    expect(resolveQoeEndpoint({ streamId: "abc123", subscriptionId: "sub-1", apiToken: "t" })).toBe(
      "https://abc123.k2.cloudflarestorage.com",
    );
  });
});

describe("resolveQoeRates", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults both rates to 0 when unset", () => {
    expect(resolveQoeRates()).toEqual({ r2EgressUsdPerGb: 0, streamUsdPerMinute: 0 });
  });

  it("reads both rates from the environment", () => {
    vi.stubEnv("QOE_R2_EGRESS_USD_PER_GB", "0.01");
    vi.stubEnv("QOE_STREAM_USD_PER_MINUTE", "0.005");
    expect(resolveQoeRates()).toEqual({ r2EgressUsdPerGb: 0.01, streamUsdPerMinute: 0.005 });
  });

  it("falls back to 0 on a malformed rate", () => {
    vi.stubEnv("QOE_R2_EGRESS_USD_PER_GB", "free");
    expect(resolveQoeRates().r2EgressUsdPerGb).toBe(0);
  });
});
