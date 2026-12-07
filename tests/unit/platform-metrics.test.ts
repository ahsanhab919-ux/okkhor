import { afterEach, describe, expect, it } from "vitest";

import {
  incrementCounter,
  renderMetrics,
  resetMetricsForTesting,
  setGauge,
} from "@/src/modules/platform/infrastructure/metrics";

describe("metrics registry", () => {
  afterEach(() => resetMetricsForTesting());

  it("accumulates a counter per label series", () => {
    incrementCounter("outbox.events", { outcome: "published" });
    incrementCounter("outbox.events", { outcome: "published" });
    incrementCounter("outbox.events", { outcome: "failed" });

    expect(renderMetrics().counters).toEqual([
      { name: "outbox.events", labels: { outcome: "failed" }, value: 1 },
      { name: "outbox.events", labels: { outcome: "published" }, value: 2 },
    ]);
  });

  it("treats a differing label order as one series", () => {
    incrementCounter("x", { a: "1", b: "2" });
    incrementCounter("x", { b: "2", a: "1" });

    const { counters } = renderMetrics();

    expect(counters).toHaveLength(1);
    expect(counters[0].value).toBe(2);
  });

  it("lets a gauge take the last value", () => {
    setGauge("outbox.batch_size", 3);
    setGauge("outbox.batch_size", 7);

    expect(renderMetrics().gauges).toEqual([{ name: "outbox.batch_size", labels: {}, value: 7 }]);
  });

  it("separates counters from gauges and renders an empty registry", () => {
    expect(renderMetrics()).toEqual({ counters: [], gauges: [] });

    incrementCounter("c");
    setGauge("g", 1);

    const rendered = renderMetrics();

    expect(rendered.counters.map((sample) => sample.name)).toEqual(["c"]);
    expect(rendered.gauges.map((sample) => sample.name)).toEqual(["g"]);
  });
});
