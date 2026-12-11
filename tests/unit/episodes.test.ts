import {
  createEpisode,
  decodeEpisodeCursor,
  encodeEpisodeCursor,
  getPublishedEpisode,
  grantPublishingPermission,
  listPublishedEpisodes,
  reviewEpisode,
  updateEpisode,
} from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import type { Episode, EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";

const EDITOR: EpisodeActor = { id: "editor-1", roles: ["scholar"], canPublish: false };
const PUBLISHER: EpisodeActor = { id: "publisher-1", roles: ["admin"], canPublish: false };
const LEARNER: EpisodeActor = { id: "learner-1", roles: ["learner"], canPublish: false };

function submitReadyEpisode(overrides: Partial<Episode> = {}): Episode {
  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Reading sediment cores",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: "https://cdn.example.test/episode-1.mp4",
    durationSeconds: 420,
    accessLevel: "free",
    status: "submitted",
    discipline: "oceanography",
    notesEn: "The cores record abrupt shifts in circulation.",
    notesBn: "কোরগুলো স্রোতের আকস্মিক পরিবর্তন ধরে রাখে।",
    editorialBrief: "Internal brief.",
    tags: [],
    captionTracks: [{ language: "en", providerReference: "https://cdn.example.test/episode-1.en.vtt" }],
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

async function publishReadyEpisode() {
  await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());

  return reviewEpisode(PUBLISHER, "ep-1", {
    status: "published",
    updatedAt: "2026-11-01T00:00:00.000Z",
  });
}

describe("episode service", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
  });

  it("round-trips a cursor through encode and decode", () => {
    const cursor = { publishedAt: "2026-01-01T00:00:00.000Z", id: "abc" };

    expect(decodeEpisodeCursor(encodeEpisodeCursor(cursor))).toEqual(cursor);
  });

  it("rejects a malformed cursor", () => {
    const noSeparator = Buffer.from("nopipe", "utf8").toString("base64url");

    expect(() => decodeEpisodeCursor(noSeparator)).toThrow(EpisodeError);
  });

  it("returns an encoded nextCursor for paged catalog reads", async () => {
    const repository = getMemoryEpisodeRepository();
    await repository.saveEpisode(
      submitReadyEpisode({ id: "a", status: "published", publishedAt: "2026-01-01T00:00:00.000Z" }),
    );
    await repository.saveEpisode(
      submitReadyEpisode({ id: "b", status: "published", publishedAt: "2026-02-01T00:00:00.000Z" }),
    );

    const page = await listPublishedEpisodes({ limit: 1 });

    expect(page.episodes.map((episode) => episode.id)).toEqual(["b"]);
    expect(decodeEpisodeCursor(String(page.nextCursor))).toEqual({
      publishedAt: "2026-02-01T00:00:00.000Z",
      id: "b",
    });
  });

  it("throws a not-found episode error for unknown published ids", async () => {
    await expect(getPublishedEpisode("missing")).rejects.toMatchObject({
      code: "EPISODE_NOT_FOUND",
      status: 404,
    });
  });

  it("forbids a learner from preparing an episode", async () => {
    await expect(
      createEpisode(LEARNER, { researchItemId: "paper-1", title: "T", narrationLanguage: "en" }),
    ).rejects.toMatchObject({ code: "EPISODE_FORBIDDEN", status: 403 });
  });

  it("creates a free draft for staff, defaulting to free access and a draft status", async () => {
    const episode = await createEpisode(EDITOR, {
      researchItemId: "paper-1",
      title: "Draft episode",
      narrationLanguage: "bn",
    });

    expect(episode).toMatchObject({
      researchItemId: "paper-1",
      title: "Draft episode",
      narrationLanguage: "bn",
      accessLevel: "free",
      status: "draft",
      tags: [],
      captionTracks: [],
    });
    expect(episode.publishedAt).toBeUndefined();
  });

  it("carries the public description and browse tags through create and update", async () => {
    const created = await createEpisode(EDITOR, {
      researchItemId: "paper-1",
      title: "Draft with metadata",
      narrationLanguage: "en",
      description: "A short public lede.",
      tags: ["climate", "oceans"],
    });

    expect(created.description).toBe("A short public lede.");
    expect(created.tags).toEqual(["climate", "oceans"]);

    const updated = await updateEpisode(EDITOR, created.id, {
      description: "A revised lede.",
      tags: ["climate"],
      updatedAt: created.updatedAt,
    });

    expect(updated.description).toBe("A revised lede.");
    expect(updated.tags).toEqual(["climate"]);
  });

  it("rejects a repeated tag with 400", async () => {
    await expect(
      createEpisode(EDITOR, {
        researchItemId: "paper-1",
        title: "Draft with bad tags",
        narrationLanguage: "en",
        tags: ["climate", "climate"],
      }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("forbids a scholar from reviewing with 403", async () => {
    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());

    await expect(
      reviewEpisode(EDITOR, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_FORBIDDEN", status: 403 });
  });

  it("refuses to publish an episode that is missing the playable video", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({ videoReference: undefined, durationSeconds: undefined }),
    );

    await expect(
      reviewEpisode(PUBLISHER, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("refuses to publish an episode that is missing the editorial framing", async () => {
    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode({ notesBn: undefined }));

    await expect(
      reviewEpisode(PUBLISHER, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("refuses to publish a members-only episode delivered as a plain file URL", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({ accessLevel: "members_only" }),
    );

    await expect(
      reviewEpisode(PUBLISHER, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("publishes a members-only episode delivered through the gated HLS pipeline", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({
        accessLevel: "members_only",
        videoProvider: "hls",
        videoReference: "media/ep-1/hls/master.m3u8",
      }),
    );

    const published = await reviewEpisode(PUBLISHER, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.accessLevel).toBe("members_only");
  });

  it("publishes a members-only episode delivered through the Stream lane", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({
        accessLevel: "members_only",
        videoProvider: "stream",
        videoReference: "stream-uid-1",
      }),
    );

    const published = await reviewEpisode(PUBLISHER, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.accessLevel).toBe("members_only");
    expect(published.videoProvider).toBe("stream");
  });

  it("publishes a prepared episode, stamps the approval, and surfaces it in the catalog", async () => {
    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());

    const published = await reviewEpisode(PUBLISHER, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.approvedBy).toBe("publisher-1");
    expect(published.publishedAt).toBeTruthy();
    expect(published.reviewedAt).toBeTruthy();

    const page = await listPublishedEpisodes({ limit: 10 });

    expect(page.episodes.map((episode) => episode.id)).toEqual(["ep-1"]);
    expect(page.episodes[0].videoReference).toBe("https://cdn.example.test/episode-1.mp4");
  });

  it("sends an episode back to the editor and blocks a second decision with 409", async () => {
    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());

    const sentBack = await reviewEpisode(PUBLISHER, "ep-1", {
      status: "changes_requested",
      reviewNote: "Add the Bangla notes.",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(sentBack.status).toBe("changes_requested");
    expect(sentBack.reviewNote).toBe("Add the Bangla notes.");

    await expect(
      reviewEpisode(PUBLISHER, "ep-1", { status: "published", updatedAt: sentBack.updatedAt }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });

  it("clears the previous review when the editor resubmits", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({ status: "changes_requested", reviewNote: "Fix it", reviewedAt: "2026-11-02T00:00:00.000Z" }),
    );

    const resubmitted = await updateEpisode(EDITOR, "ep-1", {
      status: "submitted",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(resubmitted.status).toBe("submitted");
    expect(resubmitted.reviewNote).toBeUndefined();
    expect(resubmitted.reviewedAt).toBeUndefined();
  });

  it("grants publishing permission, after which a granted learner may approve", async () => {
    await expect(grantPublishingPermission(EDITOR, { userId: "learner-1" })).rejects.toMatchObject({
      code: "EPISODE_FORBIDDEN",
      status: 403,
    });

    await grantPublishingPermission(PUBLISHER, { userId: "learner-1" });

    const granted: EpisodeActor = { id: "learner-1", roles: ["learner"], canPublish: true };

    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());
    const published = await reviewEpisode(granted, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.approvedBy).toBe("learner-1");
  });

  it("rejects a publisher grant whose body carries no usable userId", async () => {
    await expect(grantPublishingPermission(PUBLISHER, {})).rejects.toMatchObject({
      code: "EPISODE_VALIDATION_FAILED",
      status: 400,
    });

    await expect(grantPublishingPermission(PUBLISHER, "learner-1")).rejects.toMatchObject({
      code: "EPISODE_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("rejects a stale edit with 409", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({ status: "draft", publishedAt: undefined }),
    );

    await updateEpisode(EDITOR, "ep-1", { title: "First edit", updatedAt: "2026-11-01T00:00:00.000Z" });

    await expect(
      updateEpisode(EDITOR, "ep-1", { title: "Stale edit", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });

  it("freezes a published episode to the editor", async () => {
    const published = await publishReadyEpisode();

    await expect(
      updateEpisode(EDITOR, "ep-1", { title: "Sneaky edit", updatedAt: published.updatedAt }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });
});
