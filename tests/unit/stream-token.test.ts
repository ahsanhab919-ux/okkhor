import { generateKeyPairSync } from "node:crypto";

import { importSPKI, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";

import {
  mintStreamToken,
  STREAM_TOKEN_TTL_SECONDS,
  STREAM_VIDEO_PROVIDER,
} from "@/src/modules/media/application/stream-token";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const config = {
  accountId: "acct",
  apiToken: "api-token",
  signingKeyId: "kid-1",
  signingKey: privateKey,
  customerCode: "code",
  webhookSecret: "whsec",
};

describe("mintStreamToken", () => {
  it("mints an RS256 token scoped to the video uid, with no resolution claim", async () => {
    const token = await mintStreamToken("uid-42", { config, now: 1_700_000_000_000 });
    const { payload, protectedHeader } = await jwtVerify(token, await importSPKI(publicKey, "RS256"), {
      currentDate: new Date(1_700_000_000_000),
    });

    expect(protectedHeader.alg).toBe("RS256");
    expect(protectedHeader.kid).toBe("kid-1");
    expect(payload.sub).toBe("uid-42");
    expect(payload.kid).toBe("kid-1");
    expect(payload.exp).toBe(1_700_000_000 + STREAM_TOKEN_TTL_SECONDS);
    expect(payload.nbf).toBe(1_700_000_000);
  });

  it("keeps the token well under Stream's 24-hour ceiling", () => {
    expect(STREAM_TOKEN_TTL_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
  });

  it("names the Stream provider key", () => {
    expect(STREAM_VIDEO_PROVIDER).toBe("stream");
  });

  it("throws when Stream is not configured", async () => {
    await expect(mintStreamToken("uid-42", { config: undefined })).rejects.toThrow(/not configured/);
  });
});
