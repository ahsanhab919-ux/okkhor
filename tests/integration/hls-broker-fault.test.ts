import { NextRequest } from "next/server";

import { GET as masterPlaylist } from "@/app/api/media/hls/[episodeId]/master.m3u8/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

describe("HLS broker fault boundary", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("answers 503 (not 500) when the object store throws", async () => {
    const now = "2026-01-01T00:00:00.000Z";
    await getEpisodeRepository().saveEpisode({
      id: "ep-1",
      researchItemId: "paper-1",
      title: "Adaptive stream",
      narrationLanguage: "en",
      accessLevel: "free",
      videoProvider: "hls",
      videoReference: "media/batch-1/asset-ep-1/hls/master.m3u8",
      durationSeconds: 420,
      discipline: "oceanography",
      notesEn: "Notes.",
      notesBn: "নোট।",
      tags: [],
      captionTracks: [],
      status: "published",
      approvedBy: "publisher-1",
      publishedAt: now,
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    } satisfies Episode);

    const store = getObjectStore();
    const original = store.getObject;
    store.getObject = async () => {
      throw new Error("R2 could not read the object (status 503).");
    };

    try {
      const response = await masterPlaylist(request(), { params: Promise.resolve({ episodeId: "ep-1" }) });

      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("5");
    } finally {
      store.getObject = original;
    }
  });
});

function request() {
  return new NextRequest("http://localhost/api/media/hls/ep-1/master.m3u8");
}
