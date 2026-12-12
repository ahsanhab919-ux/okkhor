import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { vi } from "vitest";

const createClient = vi.fn((url: string, key: string, options: unknown) => ({
  kind: "supabase",
  url,
  key,
  options,
}));
const Cloudflare = vi.fn(function CloudflareClient(
  this: { kind: string; apiToken?: string },
  options: { apiToken?: string },
) {
  this.kind = "cloudflare";
  this.apiToken = options.apiToken;
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: (url: string, key: string, options: unknown) => createClient(url, key, options),
}));

vi.mock("cloudflare", () => ({
  default: Cloudflare,
}));

describe("server clients", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    createClient.mockClear();
    Cloudflare.mockClear();
    vi.resetModules();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("returns no Supabase client when the URL or secret is missing", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    const { getSupabaseServerClient } = await import(
      "@/src/modules/platform/infrastructure/supabase-client"
    );

    expect(getSupabaseServerClient()).toEqual({ configured: false, client: null });
    expect(createClient).not.toHaveBeenCalled();

    process.env.SUPABASE_URL = "http://127.0.0.1:64321";
    expect(getSupabaseServerClient()).toEqual({ configured: false, client: null });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("creates a Supabase client from the server secret and does not use a publishable key", async () => {
    process.env.SUPABASE_URL = "http://127.0.0.1:64321";
    process.env.SUPABASE_SECRET_KEY = "local-secret-key";
    process.env.SUPABASE_PUBLISHABLE_KEY = "local-publishable-key";
    const { getSupabaseServerClient } = await import(
      "@/src/modules/platform/infrastructure/supabase-client"
    );

    const result = getSupabaseServerClient();

    expect(result.configured).toBe(true);
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient.mock.calls[0]?.[0]).toBe("http://127.0.0.1:64321");
    expect(createClient.mock.calls[0]?.[1]).toBe("local-secret-key");
    expect(createClient.mock.calls[0]?.[1]).not.toBe("local-publishable-key");
    expect(createClient.mock.calls[0]?.[2]).toMatchObject({
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  });

  it("returns no Cloudflare client when the app token is missing, even if the edge token is set", async () => {
    delete process.env.CLOUDFLARE_APP_API_TOKEN;
    process.env.CLOUDFLARE_API_TOKEN = "edge-admin-token";
    const { getCloudflareClient } = await import(
      "@/src/modules/platform/infrastructure/cloudflare-client"
    );

    expect(getCloudflareClient()).toEqual({ configured: false, client: null });
    expect(Cloudflare).not.toHaveBeenCalled();
  });

  it("creates a Cloudflare client from the app token", async () => {
    process.env.CLOUDFLARE_APP_API_TOKEN = "app-token";
    process.env.CLOUDFLARE_API_TOKEN = "edge-admin-token";
    const { getCloudflareClient } = await import(
      "@/src/modules/platform/infrastructure/cloudflare-client"
    );

    const result = getCloudflareClient();

    expect(result.configured).toBe(true);
    expect(Cloudflare).toHaveBeenCalledTimes(1);
    expect(Cloudflare.mock.calls[0]?.[0]).toEqual({ apiToken: "app-token" });
  });

  it("keeps the server clients out of client modules", () => {
    const roots = ["app", "src"];
    const offenders: string[] = [];

    for (const root of roots) {
      for (const file of listSourceFiles(path.join(process.cwd(), root))) {
        const source = readFileSync(file, "utf8");
        if (!source.includes('"use client"') && !source.includes("'use client'")) {
          continue;
        }
        if (
          source.includes("supabase-client") ||
          source.includes("cloudflare-client") ||
          source.includes("@supabase/supabase-js") ||
          source.includes('from "cloudflare"') ||
          source.includes("from 'cloudflare'")
        ) {
          offenders.push(path.relative(process.cwd(), file));
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});

function listSourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...listSourceFiles(full));
      continue;
    }
    if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      found.push(full);
    }
  }
  return found;
}
