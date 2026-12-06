import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLogger } from "@/src/modules/platform/infrastructure/logger";

/** Parses the last JSON line a console spy received. */
function lastRecord(spy: MockInstance): Record<string, unknown> {
  const calls = spy.mock.calls;

  return JSON.parse(calls[calls.length - 1][0] as string) as Record<string, unknown>;
}

describe("createLogger", () => {
  let info: MockInstance;
  let warn: MockInstance;
  let error: MockInstance;

  beforeEach(() => {
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("emits one JSON record carrying level, scope, message, and fields", () => {
    const log = createLogger("outbox");
    log.info("Event processed.", { outcome: "published" });

    expect(info).toHaveBeenCalledTimes(1);

    const record = lastRecord(info);

    expect(record).toMatchObject({
      level: "info",
      scope: "outbox",
      message: "Event processed.",
      outcome: "published",
    });
    expect(typeof record.time).toBe("string");
  });

  it("suppresses lines below the configured level", () => {
    vi.stubEnv("LOG_LEVEL", "warn");

    const log = createLogger("scheduler");
    log.debug("hidden");
    log.info("hidden");
    log.warn("shown");

    expect(info).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(lastRecord(warn)).toMatchObject({ level: "warn", message: "shown" });
  });

  it("lets debug through when LOG_LEVEL=debug", () => {
    vi.stubEnv("LOG_LEVEL", "debug");

    createLogger("scheduler").debug("visible");

    expect(info).toHaveBeenCalledTimes(1);
  });

  it("nests child scopes with a colon", () => {
    createLogger("outbox").child("relay").info("claimed");

    expect(lastRecord(info)).toMatchObject({ scope: "outbox:relay" });
  });

  it("routes warn and error to their channels and serialises a thrown error", () => {
    const log = createLogger("health");
    log.warn("careful");
    log.error("broke", { code: "X" }, new Error("boom"));

    expect(warn).toHaveBeenCalledTimes(1);

    const record = lastRecord(error);

    expect(record).toMatchObject({
      level: "error",
      message: "broke",
      code: "X",
      errorName: "Error",
      errorMessage: "boom",
    });
    expect(typeof record.stack).toBe("string");
  });

  it("never throws on a circular field, degrading to the message alone", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(() => createLogger("x").info("circular", { circular })).not.toThrow();
    expect(info).toHaveBeenCalledTimes(1);
    expect(lastRecord(info)).toMatchObject({ message: "[unserialisable log fields]" });
  });
});
