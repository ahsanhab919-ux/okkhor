import { buildActivationMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

describe("activation metrics", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
  });

  it("builds the funnel in fixed step order, zero-filling steps with no events", async () => {
    await recordEvent({ name: "checkout_start", sessionId: "s1" });
    await recordEvent({ name: "checkout_start", sessionId: "s2" });
    await recordEvent({ name: "checkout_success", sessionId: "s2" });

    const metrics = await buildActivationMetrics(WINDOW);

    expect(metrics.funnel).toEqual([
      { step: "sample_start", count: 0 },
      { step: "checkout_start", count: 2 },
      { step: "checkout_success", count: 1 },
      { step: "first_paid_playback", count: 0 },
    ]);
    expect(metrics.sessions).toBe(2);
    expect(metrics.events).toEqual([
      { label: "checkout_start", count: 2 },
      { label: "checkout_success", count: 1 },
    ]);
  });
});
