// @vitest-environment node
import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkPasswordBreached,
  resolvePasswordBreachDriver,
} from "@/src/modules/identity/infrastructure/password-breach";
import { renderMetrics, resetMetricsForTesting } from "@/src/modules/platform/infrastructure/metrics";

const STRONG_PASSWORD = "gT7$mQ2pLw9vXz";

function hibpSuffix(password: string) {
  return createHash("sha1")
    .update(password.normalize("NFKC").toLowerCase())
    .digest("hex")
    .toUpperCase()
    .slice(5);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetMetricsForTesting();
});

describe("resolvePasswordBreachDriver", () => {
  it("defaults to local", () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "");
    expect(resolvePasswordBreachDriver()).toBe("local");
  });

  it("recognizes hibp case-insensitively and ignores surrounding spaces", () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "  HIBP ");
    expect(resolvePasswordBreachDriver()).toBe("hibp");
  });

  it("falls back to local for an unknown value", () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "wat");
    expect(resolvePasswordBreachDriver()).toBe("local");
  });
});

describe("checkPasswordBreached", () => {
  it("refuses a bundled common password without any network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(checkPasswordBreached("password1")).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "[security] password_breached",
      JSON.stringify({ source: "local" }),
    );
  });

  it("accepts a strong password on the local driver without any network call", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "local");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(checkPasswordBreached(STRONG_PASSWORD)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a HIBP hit when the driver is hibp", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "hibp");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(hibpSuffix(STRONG_PASSWORD) + ":9", { status: 200 })),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(checkPasswordBreached(STRONG_PASSWORD)).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "[security] password_breached",
      JSON.stringify({ source: "hibp" }),
    );
  });

  it("accepts a HIBP miss when the driver is hibp", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "hibp");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("0123456789ABCDEF0123456789ABCDEF012:5", { status: 200 }),
      ),
    );

    await expect(checkPasswordBreached(STRONG_PASSWORD)).resolves.toBe(false);
  });

  it("fails open and logs when the HIBP request rejects", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "hibp");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(checkPasswordBreached(STRONG_PASSWORD)).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      "[security] password_breach_check_failed",
      JSON.stringify({ driver: "hibp" }),
    );
  });

  it("counts a fail-open breach check so the outage is alertable, not just logged", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "hibp");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await checkPasswordBreached(STRONG_PASSWORD);

    expect(
      renderMetrics().counters.find(
        (sample) => sample.name === "security.password_breach_check_failed",
      ),
    ).toMatchObject({ value: 1, labels: { driver: "hibp" } });
  });

  it("fails open when the HIBP request hangs past the timeout", async () => {
    vi.stubEnv("PASSWORD_BREACH_DRIVER", "hibp");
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
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const pending = checkPasswordBreached(STRONG_PASSWORD);
    await vi.advanceTimersByTimeAsync(2600);

    await expect(pending).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      "[security] password_breach_check_failed",
      JSON.stringify({ driver: "hibp" }),
    );
  });
});
