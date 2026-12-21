import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
  resolveCspOrigins,
  resolveStreamCspOrigins,
} from "@/src/modules/platform/domain/content-security-policy";

describe("content security policy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to report-only and reads off/enforce from the environment", () => {
    vi.stubEnv("CSP_MODE", "");
    expect(resolveCspMode()).toBe("report-only");

    vi.stubEnv("CSP_MODE", "off");
    expect(resolveCspMode()).toBe("off");

    vi.stubEnv("CSP_MODE", "enforce");
    expect(resolveCspMode()).toBe("enforce");

    vi.stubEnv("CSP_MODE", "not-a-mode");
    expect(resolveCspMode()).toBe("report-only");
  });

  it("names the header after the mode", () => {
    expect(contentSecurityPolicyHeaderName("enforce")).toBe("Content-Security-Policy");
    expect(contentSecurityPolicyHeaderName("report-only")).toBe(
      "Content-Security-Policy-Report-Only",
    );
  });

  it("locks down the directives, embeds the nonce, and reports to /api/csp-report", () => {
    const policy = buildContentSecurityPolicy("abc123");

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(policy).toContain("font-src 'self' data: https://fonts.gstatic.com");
    expect(policy).toContain("worker-src 'self' blob:");
    expect(policy).toContain("report-uri /api/csp-report");
  });

  it("adds the media and R2 origins, de-duplicated, and only when configured", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://media.okkhor.io/");
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io/");
    vi.stubEnv("R2_ACCOUNT_ID", "acct123");

    const origins = resolveCspOrigins();

    expect(origins).toContain("https://media.okkhor.io");
    expect(origins).toContain("https://media-qa.okkhor.io");
    expect(origins).toContain("https://acct123.r2.cloudflarestorage.com");
    expect(new Set(origins).size).toBe(origins.length);

    const policy = buildContentSecurityPolicy("n");
    expect(policy).toContain("https://media.okkhor.io");
    expect(policy).toContain("https://acct123.r2.cloudflarestorage.com");
  });

  it("allow-lists the paid-video delivery host for media-src and connect-src", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io/");

    const origins = resolveCspOrigins();
    const policy = buildContentSecurityPolicy("n");

    expect(origins).toContain("https://media.okkhor.io");
    expect(policy).toContain("media-src 'self' blob:");
    expect(policy).toContain("https://media.okkhor.io");
  });

  it("returns only the QA media host when the R2 environment is unset", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("MEDIA_CDN_BASE_URL", "");

    expect(resolveCspOrigins()).toEqual(["https://media-qa.okkhor.io"]);
  });

  it("adds the Stream origins only when the Stream lane is configured", () => {
    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "");

    expect(resolveStreamCspOrigins()).toEqual([]);
    expect(buildContentSecurityPolicy("n")).not.toContain("cloudflarestream.com");

    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "code99");

    const origins = resolveStreamCspOrigins();
    const policy = buildContentSecurityPolicy("n");

    expect(origins).toContain("https://*.cloudflarestream.com");
    expect(origins).toContain("https://*.videodelivery.net");
    expect(origins).toContain("https://customer-code99.cloudflarestream.com");
    expect(policy).toContain("https://*.cloudflarestream.com");
    expect(policy).toContain("frame-src 'self' https://*.cloudflarestream.com");
  });
});
