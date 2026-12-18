import { brotliCompressSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

// @ts-expect-error -- plain ESM helper script without a .d.ts declaration
import { decodeHtmlBody, extractCspNonce, stampHtmlNonces } from "../../scripts/standalone-nonce.mjs";

describe("standalone CSP nonce stamping", () => {
  it("extracts the nonce from either enforcing or report-only CSP headers", () => {
    expect(
      extractCspNonce({
        "content-security-policy-report-only":
          "default-src 'self'; script-src 'self' 'nonce-abc123' 'strict-dynamic'",
      }),
    ).toBe("abc123");

    expect(
      extractCspNonce({
        "content-security-policy": "script-src 'nonce-deadbeef' 'strict-dynamic'",
      }),
    ).toBe("deadbeef");

    expect(extractCspNonce({})).toBeNull();
  });

  it("stamps un-nonced scripts and refreshes stale ISR nonces on scripts and preload links", () => {
    const html = [
      '<link rel="preload" as="script" href="/_next/static/chunks/webpack.js" nonce="stale-nonce">',
      '<script src="/_next/static/chunks/webpack.js" async="" nonce="stale-nonce"></script>',
      '<script src="/_next/static/chunks/main.js" async=""></script>',
      "<script>self.__next_f.push([1])</script>",
    ].join("");

    const out = stampHtmlNonces(html, "fresh-nonce");

    expect(out).not.toContain("stale-nonce");
    expect(out).toContain('href="/_next/static/chunks/webpack.js" nonce="fresh-nonce"');
    expect(out).toContain('<script src="/_next/static/chunks/webpack.js" async="" nonce="fresh-nonce">');
    expect(out).toContain('<script nonce="fresh-nonce" src="/_next/static/chunks/main.js" async="">');
    expect(out).toContain('<script nonce="fresh-nonce">self.__next_f.push([1])</script>');
  });

  it("decodes gzip, brotli, and uncompressed HTML bodies", () => {
    const sample = "<script>ok()</script>";

    expect(decodeHtmlBody(Buffer.from(sample), undefined)).toBe(sample);
    expect(decodeHtmlBody(gzipSync(sample), "gzip")).toBe(sample);
    expect(decodeHtmlBody(brotliCompressSync(sample), "br")).toBe(sample);
  });
});
