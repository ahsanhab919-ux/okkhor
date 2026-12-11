import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { authorizePlayback } from "@/app/api/media/playback-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const STREAM_PROVIDERS = ["stream"];

function gatedEpisode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Gated delivery",
    narrationLanguage: "en",
    accessLevel: "members_only",
    videoProvider: "stream",
    videoReference: "stream-uid-1",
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
    ...overrides,
  };
}

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/stream/ep-1/token");

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

async function memberWithAccess() {
  const session = await provisionUser({
    email: "member-01710000051@example.com",
    phoneNumber: "01710000051",
    displayName: "Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  await getMembershipRepository().upsertMembership({
    userId: session.user.id,
    accessStartsAt: "2026-01-01T00:00:00.000Z",
    accessEndsAt: "2999-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });

  return session;
}

describe("authorizePlayback", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetPlaybackStreamStoreForTesting();
  });

  it("reports a missing episode when the provider is not on this lane", async () => {
    await getEpisodeRepository().saveEpisode(
      gatedEpisode({ videoProvider: "url", videoReference: "https://cdn.test/x.mp4" }),
    );

    expect(await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "missing",
    });
  });

  it("reports a membership requirement for a signed-out viewer", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode());

    expect(await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "membership_required",
    });
  });

  it("requires an admitted stream for a member, then allows once one opens", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode());
    const session = await memberWithAccess();

    expect(await authorizePlayback(request(session.tokens.accessToken), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "stream_required",
    });

    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-1" });

    const allowed = await authorizePlayback(request(session.tokens.accessToken), "ep-1", STREAM_PROVIDERS);

    expect(allowed.ok).toBe(true);
  });

  it("allows a free title with neither a membership nor a stream", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode({ accessLevel: "free" }));

    const allowed = await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS);

    expect(allowed.ok).toBe(true);
  });
});
