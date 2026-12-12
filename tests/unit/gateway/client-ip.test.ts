// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  CLOUDFLARE_IPV4_RANGES,
  CLOUDFLARE_IPV6_RANGES,
  isCloudflareIp,
  isValidIp,
  parseIpv4,
  resolveTrustedClientIp,
} from "@/src/modules/gateway/domain/client-ip";

describe("parseIpv4", () => {
  it("parses dotted-quad addresses into a 32-bit integer", () => {
    expect(parseIpv4("0.0.0.0")).toBe(0);
    expect(parseIpv4("255.255.255.255")).toBe(0xffffffff);
    expect(parseIpv4("1.2.3.4")).toBe(1 * 2 ** 24 + 2 * 2 ** 16 + 3 * 2 ** 8 + 4);
  });

  it("rejects malformed or out-of-range input", () => {
    expect(parseIpv4("256.0.0.1")).toBeUndefined();
    expect(parseIpv4("1.2.3")).toBeUndefined();
    expect(parseIpv4("1.2.3.4.5")).toBeUndefined();
    expect(parseIpv4("2400:cb00::1")).toBeUndefined();
    expect(parseIpv4("not-an-ip")).toBeUndefined();
  });
});

describe("isValidIp", () => {
  it("accepts IPv4 and IPv6 shapes", () => {
    expect(isValidIp("203.0.113.7")).toBe(true);
    expect(isValidIp("2400:cb00::1")).toBe(true);
    expect(isValidIp("2606:4700:4700::1111")).toBe(true);
  });

  it("rejects empty, partial, or garbage values", () => {
    expect(isValidIp("")).toBe(false);
    expect(isValidIp("   ")).toBe(false);
    expect(isValidIp("999.1.1.1")).toBe(false);
    expect(isValidIp("hello")).toBe(false);
    expect(isValidIp("1::2::3")).toBe(false);
  });
});

describe("isCloudflareIp", () => {
  it("recognises an in-range IPv4 address", () => {
    expect(isCloudflareIp("173.245.48.1")).toBe(true);
  });

  it("rejects an address outside every Cloudflare range", () => {
    expect(isCloudflareIp("8.8.8.8")).toBe(false);
  });

  it("respects IPv4 CIDR boundaries", () => {
    // 173.245.48.0/20 spans .48.0 – .63.255.
    expect(isCloudflareIp("173.245.48.0")).toBe(true);
    expect(isCloudflareIp("173.245.63.255")).toBe(true);
    expect(isCloudflareIp("173.245.47.255")).toBe(false);
    expect(isCloudflareIp("173.245.64.0")).toBe(false);

    // 104.16.0.0/13 spans .16.0 – .23.255.
    expect(isCloudflareIp("104.16.0.0")).toBe(true);
    expect(isCloudflareIp("104.23.255.255")).toBe(true);
    expect(isCloudflareIp("104.15.255.255")).toBe(false);

    // 131.0.72.0/22 spans .72.0 – .75.255.
    expect(isCloudflareIp("131.0.72.0")).toBe(true);
    expect(isCloudflareIp("131.0.75.255")).toBe(true);
    expect(isCloudflareIp("131.0.76.0")).toBe(false);
    expect(isCloudflareIp("131.0.71.255")).toBe(false);
  });

  it("recognises Cloudflare IPv6 ranges including bit-level prefixes", () => {
    expect(isCloudflareIp("2400:cb00::1")).toBe(true);
    expect(isCloudflareIp("2606:4700::6810:84e5")).toBe(true);
    expect(isCloudflareIp("2001:4860:4860::8888")).toBe(false);

    // 2a06:98c0::/29 — the 29-bit prefix covers ...98c0 through ...98c7.
    expect(isCloudflareIp("2a06:98c0::1")).toBe(true);
    expect(isCloudflareIp("2a06:98c7:ffff::1")).toBe(true);
    expect(isCloudflareIp("2a06:98c8::1")).toBe(false);
  });

  it("ships a non-empty range table for both address families", () => {
    expect(CLOUDFLARE_IPV4_RANGES.length).toBeGreaterThan(0);
    expect(CLOUDFLARE_IPV6_RANGES.length).toBeGreaterThan(0);
  });
});

describe("resolveTrustedClientIp", () => {
  it("returns the CF-injected client IP when the peer is a Cloudflare edge", () => {
    expect(resolveTrustedClientIp({ peerIp: "173.245.48.1", cfConnectingIp: "203.0.113.7" })).toBe(
      "203.0.113.7",
    );
  });

  it("ignores a spoofed CF header from a non-Cloudflare peer and binds to the peer", () => {
    expect(resolveTrustedClientIp({ peerIp: "198.51.100.9", cfConnectingIp: "203.0.113.7" })).toBe(
      "198.51.100.9",
    );
  });

  it("returns the connection peer when no CF header is present", () => {
    expect(resolveTrustedClientIp({ peerIp: "198.51.100.9" })).toBe("198.51.100.9");
  });

  it("falls back to the peer when the CF header is not a valid IP", () => {
    expect(resolveTrustedClientIp({ peerIp: "173.245.48.1", cfConnectingIp: "not-an-ip" })).toBe(
      "173.245.48.1",
    );
  });

  it("does not trust CF-Connecting-IP when there is no connection peer", () => {
    expect(resolveTrustedClientIp({ cfConnectingIp: "203.0.113.7" })).toBe("");
    expect(resolveTrustedClientIp({ peerIp: "   ", cfConnectingIp: "203.0.113.7" })).toBe("");
    expect(resolveTrustedClientIp({ peerIp: "not-an-ip", cfConnectingIp: "203.0.113.7" })).toBe("");
  });

  it("returns an empty string when nothing resolves", () => {
    expect(resolveTrustedClientIp({})).toBe("");
    expect(resolveTrustedClientIp({ peerIp: "   ", cfConnectingIp: "" })).toBe("");
    expect(resolveTrustedClientIp({ peerIp: "garbage", cfConnectingIp: "garbage" })).toBe("");
  });

  it("trims surrounding whitespace on both inputs", () => {
    expect(
      resolveTrustedClientIp({ peerIp: " 173.245.48.1 ", cfConnectingIp: " 203.0.113.7 " }),
    ).toBe("203.0.113.7");
  });
});
