// @vitest-environment node
import { describe, expect, it } from "vitest";

import { CircuitBreaker } from "@/src/modules/platform/resilience/application/breaker";

describe("CircuitBreaker", () => {
  it("stays closed while failures remain below the threshold", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.record(false, 0);

    expect(breaker.state()).toBe("closed");
    expect(breaker.allow(0)).toBe(true);
  });

  it("opens after the configured number of consecutive failures", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.record(false, 0);

    expect(breaker.state()).toBe("open");
  });

  it("refuses calls while open and before the cooldown elapses", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);

    expect(breaker.allow(500)).toBe(false);
  });

  it("admits exactly one half-open probe after the cooldown", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);

    expect(breaker.allow(1_000)).toBe(true);
    expect(breaker.state()).toBe("half-open");
    expect(breaker.allow(1_000)).toBe(false);
  });

  it("closes again when the half-open probe succeeds", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.allow(1_000);
    breaker.record(true, 1_001);

    expect(breaker.state()).toBe("closed");
    expect(breaker.allow(1_002)).toBe(true);
  });

  it("re-opens when the half-open probe fails", () => {
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });

    breaker.record(false, 0);
    breaker.allow(1_000);
    breaker.record(false, 1_001);

    expect(breaker.state()).toBe("open");
    expect(breaker.allow(1_500)).toBe(false);
  });
});
