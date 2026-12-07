// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import {
  DependencyInvalid,
  DependencyRejected,
} from "@/src/modules/platform/resilience/domain/dependency-policy";

const POLICY = {
  name: "test-dep",
  timeoutMs: 50,
  maxConcurrent: 1,
  failureThreshold: 1,
  cooldownMs: 10_000,
} as const;

afterEach(() => {
  resetBreakers();
  resetBulkheads();
  vi.useRealTimers();
});

describe("withResilience", () => {
  it("returns the value when the wrapped call succeeds", async () => {
    const outcome = await withResilience(POLICY, async () => "pong");

    expect(outcome).toEqual({ ok: true, value: "pong" });
  });

  it("maps a call that outlives the timeout to a timeout outcome", async () => {
    vi.useFakeTimers();

    const pending = withResilience(POLICY, () => new Promise<string>(() => {}));
    await vi.advanceTimersByTimeAsync(POLICY.timeoutMs + 1);

    await expect(pending).resolves.toMatchObject({ ok: false, reason: "timeout" });
  });

  it("maps a thrown DependencyRejected to the rejected reason", async () => {
    const outcome = await withResilience(POLICY, async () => {
      throw new DependencyRejected("provider answered 503");
    });

    expect(outcome).toMatchObject({ ok: false, reason: "rejected" });
  });

  it("maps any other throw to transport", async () => {
    const outcome = await withResilience(POLICY, async () => {
      throw new Error("socket hang up");
    });

    expect(outcome).toMatchObject({ ok: false, reason: "transport" });
  });

  it("does not open the breaker on a typed domain error", async () => {
    const first = await withResilience(POLICY, async () => {
      throw new DependencyInvalid("provider payload was unusable");
    });

    expect(first).toMatchObject({ ok: false, reason: "invalid" });

    const invoke = vi.fn(async () => "ok");
    await expect(withResilience(POLICY, invoke)).resolves.toEqual({ ok: true, value: "ok" });
    expect(invoke).toHaveBeenCalled();
  });

  it("fails fast with circuit_open once the breaker has tripped", async () => {
    const tripped = await withResilience(POLICY, async () => {
      throw new Error("boom");
    });

    expect(tripped).toMatchObject({ ok: false, reason: "transport" });

    const invoke = vi.fn(async () => "unreachable");
    const refused = await withResilience(POLICY, invoke);

    expect(refused).toEqual({ ok: false, reason: "circuit_open" });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("refuses the call that would exceed the bulkhead", async () => {
    const slow = {
      name: "test-dep",
      timeoutMs: 60_000,
      maxConcurrent: 1,
      failureThreshold: 1,
      cooldownMs: 10_000,
    } as const;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const held = withResilience(slow, async () => {
      await gate;
      return "held";
    });

    const refused = await withResilience(slow, async () => "second");
    expect(refused).toEqual({ ok: false, reason: "bulkhead_full" });

    release();
    await expect(held).resolves.toEqual({ ok: true, value: "held" });
  });
});
