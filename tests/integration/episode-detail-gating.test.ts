import { NextRequest } from "next/server";

import { GET as getEpisode } from "@/app/api/episodes/[id]/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

type DetailPayload = {
  episode: Episode;
  locked: boolean;
};

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function request(id: string, token?: string) {
  const req = new NextRequest(`http://localhost/api/episodes/${id}`);

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

function seedEpisode(id: string, accessLevel: "free" | "members_only"): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id,
    researchItemId: "paper-1",
    title: "Reading sediment cores",
    narrationLanguage: "en",
    accessLevel,
    videoProvider: "url",
    videoReference: "https://cdn.example.test/episode.mp4",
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
  };
}

async function memberWithAccess(phoneNumber = "01710000021") {
  const session = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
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

describe("episode detail access gating", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("locks a members-only episode and hides the video from a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));

    const response = await getEpisode(request("ep-locked"), context("ep-locked"));
    const payload = (await response.json()) as DetailPayload;

    expect(response.status).toBe(200);
    expect(payload.locked).toBe(true);
    expect(payload.episode.videoReference).toBeUndefined();
    expect(payload.episode.videoProvider).toBeUndefined();
  });

  it("locks a members-only episode for a signed-in member without an active membership", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));
    const session = await provisionUser({
      email: "member-01710000022@example.com",
      phoneNumber: "01710000022",
      displayName: "Free viewer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });

    const response = await getEpisode(
      request("ep-locked", session.tokens.accessToken),
      context("ep-locked"),
    );
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(true);
    expect(payload.episode.videoReference).toBeUndefined();
  });

  it("unlocks a members-only episode for a member with an active membership", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));
    const session = await memberWithAccess();

    const response = await getEpisode(
      request("ep-locked", session.tokens.accessToken),
      context("ep-locked"),
    );
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(false);
    expect(payload.episode.videoReference).toBe("https://cdn.example.test/episode.mp4");
  });

  it("keeps a free episode open to a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-free", "free"));

    const response = await getEpisode(request("ep-free"), context("ep-free"));
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(false);
    expect(payload.episode.videoReference).toBe("https://cdn.example.test/episode.mp4");
  });
});
