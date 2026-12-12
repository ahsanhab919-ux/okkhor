import { NextRequest } from "next/server";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

import { POST as registerRoute } from "@/app/api/auth/register/route";
import { createContentItem, updateContentItem } from "@/src/modules/content/application/content-service";
import { createItemSchema } from "@/src/modules/content/domain/content-schemas";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { getSessionFromAccessToken, logoutUser, provisionUser } from "@/src/modules/identity/application/auth-service";
import { getAuthSecret } from "@/src/modules/identity/domain/auth-config";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import type { MemberAccessClaims } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { completeAssetUpload, createBatch } from "@/src/modules/media/application/media-service";
import { buildObjectKey } from "@/src/modules/media/domain/media-state";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import { getMemoryObjectStore, resetMemoryObjectStoreForTesting } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";

/**
 * A member-scholar's hand-written access claims. Under D5 `canAuthor` reads the claims (member
 * audience plus the `scholar` role), so a direct-service `ContentAuthor` literal must carry them.
 */
function memberClaims(sub: string): MemberAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "member",
    roles: ["scholar"],
    emailVerified: true,
    type: "access",
  };
}

describe("Phase 0 security & DB hardening regressions", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetMediaRepositoryForTesting();
    resetMemoryObjectStoreForTesting();
    resetEphemeralStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ignores client-supplied admin roles on POST /api/auth/register", async () => {
    const request = new NextRequest("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "self-promoter@example.com",
        displayName: "Self Promoter",
        password: "vX9!qLm2#Rw7pTz",
        roles: ["admin", "scholar"],
      }),
    });

    const response = await registerRoute(request);
    const body = (await response.json()) as { user: { roles: string[] } };

    expect(response.status).toBe(200);
    expect(body.user.roles).toEqual(["learner"]);
  });

  it("requires a configured AUTH_JWT_SECRET and a 32-character minimum in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_JWT_SECRET", "");

    expect(() => getAuthSecret()).toThrow(/AUTH_JWT_SECRET is required/);

    vi.stubEnv("AUTH_JWT_SECRET", "too-short-secret");
    expect(() => getAuthSecret()).toThrow(/at least 32 characters/);

    vi.stubEnv("AUTH_JWT_SECRET", "a".repeat(32));
    expect(getAuthSecret()).toBe("a".repeat(32));
  });

  it("invalidates access tokens immediately after logout", async () => {
    const session = await provisionUser({
      email: "session-check@example.com",
      displayName: "Session Check",
      password: "Password1",
      locale: "bn-BD",
      roles: ["learner"],
    });

    await expect(getSessionFromAccessToken(session.tokens.accessToken)).resolves.toMatchObject({
      sessionId: expect.any(String),
    });

    await logoutUser(session.tokens.refreshToken);

    await expect(getSessionFromAccessToken(session.tokens.accessToken)).rejects.toMatchObject({
      code: "AUTH_UNAUTHORIZED",
      status: 401,
    });
  });

  it("blocks backslash and control-character open redirects", () => {
    expect(resolveSafeNextPath("/\\evil.com")).toBe("/home");
    expect(resolveSafeNextPath("/\nevil.com")).toBe("/home");
    expect(resolveSafeNextPath("/scholar-os/analytics")).toBe("/scholar-os/analytics");
  });

  it("prevents horizontal scholar IDOR on content updates and rejects unsafe sourceUrl schemes", async () => {
    const authorA = { id: "scholar-a", roles: ["scholar" as const], claims: memberClaims("scholar-a") };
    const authorB = { id: "scholar-b", roles: ["scholar" as const], claims: memberClaims("scholar-b") };
    const created = await createContentItem(authorA, {
      title: "Original Draft",
      abstract: "Confidential working draft.",
      summaryBn: "খসড়া সারসংক্ষেপ।",
      sourceLanguage: "en",
      tags: [],
      status: "draft",
    });

    await expect(
      updateContentItem(authorB, created.id, { title: "Hijacked Draft" }),
    ).rejects.toMatchObject({ code: "CONTENT_ITEM_NOT_FOUND", status: 404 });

    expect(() =>
      createItemSchema.parse({
        title: "XSS Test",
        abstract: "Body",
        sourceUrl: "javascript:alert(1)",
      }),
    ).toThrow();
    expect(() =>
      createItemSchema.parse({
        title: "Data URI Test",
        abstract: "Body",
        sourceUrl: "data:text/html,<script>alert(1)</script>",
      }),
    ).toThrow();
  });

  it("blocks active XSS MIME types, dot-segment keys, and oversized R2 uploads on completion", async () => {
    const admin = {
      id: "admin-1",
      roles: ["admin" as const],
      claims: {
        sub: "admin-1",
        sessionId: "session-admin-1",
        aud: "staff" as const,
        staffTier: "admin" as const,
        scopes: ["media-manager"],
        emailVerified: true,
        type: "access" as const,
      },
    };

    expect(buildObjectKey("b1", "a1", "..")).toBe("media/b1/a1/file");
    expect(buildObjectKey("b1", "a1", ".")).toBe("media/b1/a1/file");

    await expect(
      createBatch(admin, {
        files: [{ filename: "payload.svg", contentType: "image/svg+xml", sizeBytes: 120 }],
      }),
    ).rejects.toMatchObject({ code: "MEDIA_VALIDATION_FAILED", status: 400 });

    vi.stubEnv("MEDIA_MAX_UPLOAD_BYTES", "100");
    const created = await createBatch(admin, {
      files: [{ filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 50 }],
    });
    const asset = created.assets[0];
    getMemoryObjectStore().simulateUpload(asset.objectKey, 500);

    await expect(completeAssetUpload(admin, asset.id)).rejects.toMatchObject({
      code: "MEDIA_VALIDATION_FAILED",
      status: 400,
    });
    expect(await getMemoryObjectStore().head(asset.objectKey)).toBeUndefined();
  });
});
