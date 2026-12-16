// @vitest-environment node
import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { mediaDeliveryToken, verifyViewerCookie, MEDIA_VIEWER_COOKIE as WORKER_COOKIE } from "@/workers/media-edge/src/media-token";
import { buildCdnDeliveryUrl } from "@/src/modules/media/application/hls-delivery";
import {
  createViewerBindingCookie,
  viewerBindingValue,
  MEDIA_VIEWER_COOKIE,
  MEDIA_VIEWER_COOKIE_TTL_SECONDS,
} from "@/src/modules/media/application/media-viewer-binding";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000; // 2023-11-14T22:13:20Z

describe("viewer binding contract (`M8`)", () => {
  it("names the same cookie on the app and the edge", () => {
    expect(MEDIA_VIEWER_COOKIE).toBe(WORKER_COOKIE);
  });

  it("formats the viewer as `<userId>:<deviceId>`, blank device when absent", () => {
    expect(viewerBindingValue("user-1", "device-1")).toBe("user-1:device-1");
    expect(viewerBindingValue("user-1")).toBe("user-1:");
  });

  it("signs a viewer cookie the edge verifies back to the same viewer", async () => {
    const cookie = createViewerBindingCookie("user-1:device-1", SECRET, 3600, NOW);

    const parts = cookie.split(".");
    expect(parts).toHaveLength(3);
    expect(parts[0]).toBe(String(Math.floor(NOW / 1000) + 3600));

    const signature = createHmac("sha256", SECRET).update(`viewer\nuser-1:device-1\n${parts[0]}`).digest("base64url");
    expect(parts[2]).toBe(signature);

    const nowSeconds = Math.floor(NOW / 1000);
    await expect(verifyViewerCookie(cookie, SECRET, nowSeconds)).resolves.toBe("user-1:device-1");
  });

  it("rejects an expired, tampered, malformed, or absent cookie", async () => {
    const nowSeconds = Math.floor(NOW / 1000);
    const cookie = createViewerBindingCookie("user-1:device-1", SECRET, 60, NOW);

    await expect(verifyViewerCookie(cookie, SECRET, nowSeconds + 61)).resolves.toBeNull();

    const [expires, encoded, signature] = cookie.split(".");
    const tampered = `${expires}.${encoded}.${signature.slice(0, -1)}A`;
    await expect(verifyViewerCookie(tampered, SECRET, nowSeconds)).resolves.toBeNull();
    await expect(verifyViewerCookie(`${expires}.${encoded}`, SECRET, nowSeconds)).resolves.toBeNull();
    await expect(verifyViewerCookie(null, SECRET, nowSeconds)).resolves.toBeNull();
    // A cookie signed with a different secret must not verify.
    const foreign = createViewerBindingCookie("user-1:device-1", "other-secret", 3600, NOW);
    await expect(verifyViewerCookie(foreign, SECRET, nowSeconds)).resolves.toBeNull();
  });

  it("the app's CDN signature equals the edge's recomputed token", async () => {
    const config = { mode: "cdn", baseUrl: "https://media.okkhor.io", tokenSecret: SECRET } as const;
    const bound = buildCdnDeliveryUrl(config, "media/b/seg_000.ts", 3600, NOW, "user-1:device-1");
    const unbound = buildCdnDeliveryUrl(config, "media/b/seg_000.ts", 3600, NOW);

    const expires = Math.floor(NOW / 1000) + 3600;
    const key = "media/b/seg_000.ts";

    // The edge recomputes the bound token from the viewer in the cookie; the two must agree exactly.
    await expect(mediaDeliveryToken(key, expires, "user-1:device-1", SECRET)).resolves.toBe(
      new URL(bound).searchParams.get("signature"),
    );
    await expect(mediaDeliveryToken(key, expires, "", SECRET)).resolves.toBe(
      new URL(unbound).searchParams.get("signature"),
    );
  });

  it("keeps the binding cookie alive longer than a segment token", () => {
    expect(MEDIA_VIEWER_COOKIE_TTL_SECONDS).toBeGreaterThan(60 * 60);
  });
});
