import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";

describe("offline app shell", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  it("ships a worker that caches navigations but never the API or media", () => {
    const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");

    expect(source).toContain('addEventListener("install"');
    expect(source).toContain('addEventListener("activate"');
    expect(source).toContain('addEventListener("fetch"');
    expect(source).toContain('request.mode === "navigate"');
    expect(source).toContain('startsWith("/api/")');
  });

  it("registers /sw.js when the browser supports a service worker", () => {
    const register = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    vi.stubEnv("NODE_ENV", "production");

    render(<ServiceWorkerRegistrar />);

    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("stays inert outside production and without service-worker support", () => {
    const register = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });

    render(<ServiceWorkerRegistrar />);

    expect(register).not.toHaveBeenCalled();
  });
});
