import { beforeEach, describe, expect, it } from "vitest";

import {
  createVideoProduction,
  listVideoProductions,
  parseAdvanceVideoProductionInput,
  parseCreateVideoProductionInput,
  setVideoProductionStatus,
} from "@/src/modules/video/application/video-service";
import { VideoError } from "@/src/modules/video/domain/video-errors";
import type { VideoActor } from "@/src/modules/video/domain/video-types";
import {
  getMemoryVideoRepository,
  getVideoStore,
  resetVideoStoreForTesting,
} from "@/src/modules/video/infrastructure/video-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: VideoActor = { id: "u-admin", roles: [], claims: staffClaims("u-admin", "admin", ["media-manager"]) };
const member: VideoActor = { id: "u-member", roles: ["learner"], claims: memberClaims("u-member", ["learner"]) };

describe("video domain rules", () => {
  it("requires a non-empty title", () => {
    expect(() => parseCreateVideoProductionInput({ title: "", language: "bn", format: "landscape" })).toThrow();
    expect(() => parseCreateVideoProductionInput({ title: "   ", language: "bn", format: "landscape" })).toThrow();
  });

  it("accepts only the supported narration languages", () => {
    expect(parseCreateVideoProductionInput({ title: "Episode", language: "en", format: "landscape" }).language).toBe("en");
    expect(() => parseCreateVideoProductionInput({ title: "Episode", language: "fr", format: "landscape" })).toThrow();
  });

  it("accepts only the supported distribution formats", () => {
    expect(parseCreateVideoProductionInput({ title: "Episode", language: "bn", format: "portrait" }).format).toBe("portrait");
    expect(() => parseCreateVideoProductionInput({ title: "Episode", language: "bn", format: "imax" })).toThrow();
  });

  it("accepts only queued, in_production, or published as a status", () => {
    expect(parseAdvanceVideoProductionInput({ id: "p-1", status: "published" }).status).toBe("published");
    expect(() => parseAdvanceVideoProductionInput({ id: "p-1", status: "rendering" })).toThrow();
  });

  it("surfaces a schema failure as a 400 VIDEO_VALIDATION_FAILED", () => {
    try {
      parseCreateVideoProductionInput({ title: "", language: "bn", format: "landscape" });
      throw new Error("expected a validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(VideoError);
      expect((error as VideoError).code).toBe("VIDEO_VALIDATION_FAILED");
      expect((error as VideoError).status).toBe(400);
    }
  });
});

describe("video service", () => {
  beforeEach(() => {
    resetVideoStoreForTesting();
  });

  it("stamps a new production with its creator, a fresh id, the queued status, and the create time", async () => {
    const production = await createVideoProduction(admin, {
      title: "Quantum states, explained",
      language: "bn",
      format: "landscape",
    });

    expect(production.id).toHaveLength(36);
    expect(production.createdBy).toBe("u-admin");
    expect(production.status).toBe("queued");
    expect(production.language).toBe("bn");
    expect(production.format).toBe("landscape");
    expect(production.createdAt).toBe(production.updatedAt);
    expect(getVideoStore().productions).toHaveLength(1);
  });

  it("refuses production management by a non-administrator and stores nothing", async () => {
    await expect(
      createVideoProduction(member, { title: "Episode", language: "bn", format: "landscape" }),
    ).rejects.toMatchObject({ code: "VIDEO_FORBIDDEN", status: 403 });
    await expect(listVideoProductions(member)).rejects.toMatchObject({ code: "VIDEO_FORBIDDEN" });

    expect(getVideoStore().productions).toHaveLength(0);
  });

  it("rejects an empty title with 400 and stores nothing", async () => {
    await expect(
      createVideoProduction(admin, { title: "", language: "bn", format: "landscape" }),
    ).rejects.toMatchObject({ code: "VIDEO_VALIDATION_FAILED", status: 400 });

    expect(getVideoStore().productions).toHaveLength(0);
  });

  it("advances a production from queued through in_production to published", async () => {
    const production = await createVideoProduction(admin, {
      title: "Quantum states, explained",
      language: "bn",
      format: "landscape",
    });
    const inProduction = await setVideoProductionStatus(admin, { id: production.id, status: "in_production" });

    expect(inProduction.status).toBe("in_production");
    expect(inProduction.updatedAt >= production.createdAt).toBe(true);

    const published = await setVideoProductionStatus(admin, { id: production.id, status: "published" });

    expect(published.status).toBe("published");
    expect(getVideoStore().productions[0]?.status).toBe("published");
  });

  it("lists the created productions", async () => {
    await createVideoProduction(admin, { title: "A", language: "bn", format: "landscape" });
    await createVideoProduction(admin, { title: "B", language: "en", format: "portrait" });

    expect(await listVideoProductions(admin)).toHaveLength(2);
  });

  it("fails a status change for an unknown production with 404", async () => {
    await expect(setVideoProductionStatus(admin, { id: "missing", status: "published" })).rejects.toMatchObject({
      code: "VIDEO_NOT_FOUND",
      status: 404,
    });
  });
});

describe("video memory repository", () => {
  beforeEach(() => {
    resetVideoStoreForTesting();
  });

  it("persists a production, reads it back, and reports an unknown status change", async () => {
    const repository = getMemoryVideoRepository();
    const production = {
      id: "p-1",
      title: "Quantum states, explained",
      language: "bn" as const,
      format: "landscape" as const,
      status: "queued" as const,
      createdBy: "u-admin",
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    await repository.createProduction(production);

    expect(await repository.listProductions()).toEqual([production]);
    await expect(repository.updateProductionStatus("missing", "published", "2026-11-29T00:00:00.000Z")).resolves.toBeUndefined();
  });
});
