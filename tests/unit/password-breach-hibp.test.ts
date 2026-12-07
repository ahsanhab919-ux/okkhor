// @vitest-environment node
import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkHibpRange,
  HIBP_RANGE_BASE,
  HIBP_USER_AGENT,
} from "@/src/modules/identity/infrastructure/password-breach-hibp";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";
import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";

function sha1Hex(value: string) {
  return createHash("sha1").update(value).digest("hex").toUpperCase();
}

const PASSWORD = "password1";
const SHA1 = sha1Hex(PASSWORD);
const PREFIX = SHA1.slice(0, 5);
const SUFFIX = SHA1.slice(5);

afterEach(() => {
  resetBreakers();
  resetBulkheads();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("checkHibpRange", () => {
  it("matches the suffix and sends the padding and user-agent headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(SUFFIX + ":42\r\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:3", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(checkHibpRange(PASSWORD)).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(HIBP_RANGE_BASE + PREFIX);
    expect(init.headers).toMatchObject({
      "Add-Padding": "true",
      "User-Agent": HIBP_USER_AGENT,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns false when the suffix is absent or only padded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(SUFFIX + ":0\r\n0123456789ABCDEF0123456789ABCDEF012:7", { status: 200 }),
      ),
    );

    await expect(checkHibpRange(PASSWORD)).resolves.toBe(false);
  });

  it("throws on a non-2xx response so the caller can fail open", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 503 })));

    await expect(checkHibpRange(PASSWORD)).rejects.toThrow(/status 503/);
  });

  it("propagates a network rejection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(checkHibpRange(PASSWORD)).rejects.toThrow(/offline/);
  });

  it("rejects when the request outlives the resilience timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
          }),
      ),
    );

    const pending = checkHibpRange(PASSWORD);
    const assertion = expect(pending).rejects.toThrow(/exceeded its timeout/i);
    await vi.advanceTimersByTimeAsync(DEPENDENCY_POLICIES.hibp.timeoutMs + 1);
    await assertion;
  });
});
