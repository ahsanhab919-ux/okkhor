// @vitest-environment node
import { describe, expect, it } from "vitest";

import { Bulkhead } from "@/src/modules/platform/resilience/application/bulkhead";

describe("Bulkhead", () => {
  it("admits up to maxConcurrent callers", () => {
    const bulkhead = new Bulkhead(2);

    const first = bulkhead.tryAcquire();
    const second = bulkhead.tryAcquire();

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(bulkhead.active()).toBe(2);
  });

  it("refuses the caller that would exceed the bound", () => {
    const bulkhead = new Bulkhead(1);

    bulkhead.tryAcquire();

    expect(bulkhead.tryAcquire()).toBeNull();
  });

  it("frees a slot when a caller releases", () => {
    const bulkhead = new Bulkhead(1);

    const release = bulkhead.tryAcquire();
    release?.();

    expect(bulkhead.active()).toBe(0);
    expect(bulkhead.tryAcquire()).not.toBeNull();
  });

  it("ignores a repeated release", () => {
    const bulkhead = new Bulkhead(1);

    const release = bulkhead.tryAcquire();
    release?.();
    release?.();

    expect(bulkhead.active()).toBe(0);
  });
});
