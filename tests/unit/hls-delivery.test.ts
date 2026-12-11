// @vitest-environment node
import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildCdnDeliveryUrl,
  createHlsDeliverySigner,
} from "@/src/modules/media/application/hls-delivery";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";

const CDN = { mode: "cdn", baseUrl: "https://media.okkhor.io", tokenSecret: "secret-1" } as const;
const NOW = 1_700_000_000_000; // fixed clock so the token is deterministic

afterEach(() => vi.unstubAllEnvs());

describe("buildCdnDeliveryUrl", () => {
  it("signs the key, expiry, and viewer with an HMAC the edge can recompute", () => {
    const url = buildCdnDeliveryUrl(CDN, "media/b/seg_000.ts", 3600, NOW);

    const expiresAt = Math.floor(NOW / 1000) + 3600;
    // Unbound delivery (`M8`): the viewer is the empty string.
    const signature = createHmac("sha256", CDN.tokenSecret)
      .update(`media/b/seg_000.ts\n${expiresAt}\n`)
      .digest("base64url");

    expect(url).toBe(
      `https://media.okkhor.io/media/b/seg_000.ts?expires=${expiresAt}&signature=${signature}`,
    );
  });

  it("binds the token to the viewer when one is supplied", () => {
    const url = buildCdnDeliveryUrl(CDN, "media/b/seg_000.ts", 3600, NOW, "user-1:device-1");
    const expiresAt = Math.floor(NOW / 1000) + 3600;
    const bound = createHmac("sha256", CDN.tokenSecret)
      .update(`media/b/seg_000.ts\n${expiresAt}\nuser-1:device-1`)
      .digest("base64url");
    const unbound = createHmac("sha256", CDN.tokenSecret)
      .update(`media/b/seg_000.ts\n${expiresAt}\n`)
      .digest("base64url");

    expect(url).toContain(`signature=${bound}`);
    // The bound token is not the unbound one, so a copied URL cannot be replayed without the cookie.
    expect(url).not.toContain(`signature=${unbound}`);
  });

  it("is bound to the key — a token for one object does not validate another", () => {
    const expiresAt = Math.floor(NOW / 1000) + 3600;
    const a = buildCdnDeliveryUrl(CDN, "media/b/seg_000.ts", 3600, NOW);
    const b = buildCdnDeliveryUrl(CDN, "media/b/seg_001.ts", 3600, NOW);

    expect(a).not.toBe(b);
    expect(a.split("signature=")[1]).not.toBe(b.split("signature=")[1]);
    expect(a).toContain(`expires=${expiresAt}`);
  });

  it("percent-encodes each key segment", () => {
    const url = buildCdnDeliveryUrl(CDN, "media/b/seg 000.ts", 60, NOW);

    expect(url.startsWith("https://media.okkhor.io/media/b/seg%20000.ts?")).toBe(true);
  });
});

describe("createHlsDeliverySigner", () => {
  it("falls back to a presigned object-store GET when no CDN host is configured", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "");

    const sign = createHlsDeliverySigner(getMemoryObjectStore(), 3600);

    await expect(sign("media/b/seg_000.ts")).resolves.toBe("memory://object-store/media/b/seg_000.ts");
  });

  it("emits a token-signed edge URL when the CDN host and secret are configured", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "secret-1");

    const sign = createHlsDeliverySigner(getMemoryObjectStore(), 3600);
    const url = await sign("media/b/seg_000.ts");

    expect(url.startsWith("https://media.okkhor.io/media/b/seg_000.ts?expires=")).toBe(true);
    expect(url).toContain("signature=");
    expect(url).not.toContain("memory://object-store");
  });

  it("binds every signed URL to the viewer it was given (`M8`)", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "secret-1");

    const url = await createHlsDeliverySigner(getMemoryObjectStore(), 3600, "user-1:device-1")(
      "media/b/seg_000.ts",
    );
    const expires = Number(new URL(url).searchParams.get("expires"));
    const bound = createHmac("sha256", "secret-1")
      .update(`media/b/seg_000.ts\n${expires}\nuser-1:device-1`)
      .digest("base64url");

    expect(url).toContain(`signature=${bound}`);
  });
});
