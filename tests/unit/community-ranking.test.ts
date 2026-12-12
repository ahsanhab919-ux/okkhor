import { vi } from "vitest";

import {
  listRecentReplies,
  listThreads,
  listViewerThreadVotes,
  setThreadVote,
} from "@/src/modules/community/application/community-service";
import { CommunityError } from "@/src/modules/community/domain/community-errors";
import { threadVoteSchema } from "@/src/modules/community/domain/community-schemas";
import type {
  CommunityActor,
  CommunityThread,
  ThreadVoteValue,
} from "@/src/modules/community/domain/community-types";
import {
  getMemoryCommunityRepository,
  resetCommunityStoreForTesting,
} from "@/src/modules/community/infrastructure/community-store";
import type { AccessClaims, MemberRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

const member: CommunityActor = {
  id: "u-member",
  roles: ["learner"],
  claims: memberClaims("u-member", ["learner"]),
};
const other: CommunityActor = {
  id: "u-other",
  roles: ["scholar"],
  claims: memberClaims("u-other", ["scholar"]),
};

const repository = () => getMemoryCommunityRepository();

async function seedThread(
  id: string,
  overrides: Partial<CommunityThread> = {},
): Promise<CommunityThread> {
  const now = new Date().toISOString();
  const thread: CommunityThread = {
    id,
    authorId: "u-author",
    title: `Thread ${id}`,
    body: `Body of ${id}`,
    category: "General",
    createdAt: now,
    updatedAt: now,
    moderationState: "visible",
    locked: false,
    ...overrides,
  };

  await repository().createThread(thread);

  return thread;
}

describe("community ranking domain rules", () => {
  it("accepts an up-vote, a down-vote, and a clear, and rejects anything else", () => {
    expect(threadVoteSchema.parse({ value: 1 }).value).toBe(1);
    expect(threadVoteSchema.parse({ value: -1 }).value).toBe(-1);
    expect(threadVoteSchema.parse({ value: 0 }).value).toBe(0);
    expect(() => threadVoteSchema.parse({ value: 2 })).toThrow();
    expect(() => threadVoteSchema.parse({ value: "up" })).toThrow();
    expect(() => threadVoteSchema.parse({})).toThrow();
  });
});

describe("community voting service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("records an up-vote and returns the recomputed score and the member's vote", async () => {
    await seedThread("t1");

    const result = await setThreadVote(member, "t1", { value: 1 });

    expect(result).toEqual({ threadId: "t1", score: 1, myVote: 1 });
  });

  it("keeps one vote per member: a changed mind overwrites rather than adds", async () => {
    await seedThread("t1");

    await setThreadVote(member, "t1", { value: 1 });
    const flipped = await setThreadVote(member, "t1", { value: -1 });

    expect(flipped).toEqual({ threadId: "t1", score: -1, myVote: -1 });
  });

  it("sums two members' votes and lets an up-vote and a down-vote cancel out", async () => {
    await seedThread("t1");

    await setThreadVote(member, "t1", { value: 1 });
    const both = await setThreadVote(other, "t1", { value: -1 });

    expect(both.score).toBe(0);
  });

  it("clears the member's vote when the value is zero", async () => {
    await seedThread("t1");

    await setThreadVote(member, "t1", { value: 1 });
    const cleared = await setThreadVote(member, "t1", { value: 0 });

    expect(cleared).toEqual({ threadId: "t1", score: 0, myVote: 0 });
  });

  it("returns 404 for an unknown thread and for a hidden thread", async () => {
    await seedThread("t1", { moderationState: "hidden" });

    await expect(setThreadVote(member, "missing", { value: 1 })).rejects.toMatchObject({
      code: "COMMUNITY_THREAD_NOT_FOUND",
      status: 404,
    });
    await expect(setThreadVote(member, "t1", { value: 1 })).rejects.toBeInstanceOf(CommunityError);
  });

  it("rejects an invalid vote value with 400", async () => {
    await seedThread("t1");

    await expect(setThreadVote(member, "t1", { value: 5 as ThreadVoteValue })).rejects.toMatchObject({
      code: "COMMUNITY_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("returns the viewer's own votes keyed by thread id", async () => {
    await seedThread("t1");
    await seedThread("t2");
    await setThreadVote(member, "t1", { value: 1 });
    await setThreadVote(other, "t2", { value: -1 });

    const votes = await listViewerThreadVotes(member, ["t1", "t2"]);

    expect(votes).toEqual({ t1: 1 });
    expect(await listViewerThreadVotes(member, [])).toEqual({});
  });
});

describe("community ranking sorts", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("orders the list by score descending for the `top` sort, breaking ties newest first", async () => {
    await seedThread("low", { createdAt: "2026-03-01T00:00:00.000Z" });
    await seedThread("high", { createdAt: "2026-03-02T00:00:00.000Z" });
    await seedThread("mid", { createdAt: "2026-03-03T00:00:00.000Z" });
    await setThreadVote(member, "high", { value: 1 });
    await setThreadVote(other, "high", { value: 1 });
    await setThreadVote(member, "mid", { value: 1 });

    const { threads } = await listThreads({ sort: "top" });

    expect(threads.map((thread) => thread.id)).toEqual(["high", "mid", "low"]);
    expect(threads.map((thread) => thread.score)).toEqual([2, 1, 0]);
  });

  it("restricts the `trending` sort to the recent window", async () => {
    const stale = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    await seedThread("recent");
    await seedThread("stale", { createdAt: stale });
    await setThreadVote(member, "stale", { value: 1 });

    const { threads } = await listThreads({ sort: "trending" });

    expect(threads.map((thread) => thread.id)).toEqual(["recent"]);
  });

  it("keeps the `newest` sort keyset-paginated and rank-free", async () => {
    await seedThread("old", { createdAt: "2026-03-01T00:00:00.000Z" });
    await seedThread("new", { createdAt: "2026-03-05T00:00:00.000Z" });
    await setThreadVote(member, "old", { value: 1 });

    const { threads } = await listThreads();

    expect(threads.map((thread) => thread.id)).toEqual(["new", "old"]);
    expect(threads.find((thread) => thread.id === "old")?.score).toBe(1);
  });
});

describe("community recent comments", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("returns the newest visible replies on visible threads, newest first, truncated", async () => {
    await seedThread("t1");
    await seedThread("t2");
    await repository().createReply({
      id: "r1",
      threadId: "t1",
      authorId: "u-author",
      body: "oldest",
      createdAt: "2026-03-01T00:00:00.000Z",
      moderationState: "visible",
    });
    await repository().createReply({
      id: "r2",
      threadId: "t2",
      authorId: "u-other",
      body: "newest",
      createdAt: "2026-03-03T00:00:00.000Z",
      moderationState: "visible",
    });

    const entries = await listRecentReplies(5);

    expect(entries.map((entry) => entry.reply.id)).toEqual(["r2", "r1"]);
    expect(entries[0].thread.id).toBe("t2");

    expect((await listRecentReplies(1)).map((entry) => entry.reply.id)).toEqual(["r2"]);
  });

  it("omits hidden replies and replies on hidden threads", async () => {
    await seedThread("t1");
    await seedThread("hidden-thread", { moderationState: "hidden" });
    await repository().createReply({
      id: "visible-reply",
      threadId: "t1",
      authorId: "u-author",
      body: "kept",
      createdAt: "2026-03-01T00:00:00.000Z",
      moderationState: "visible",
    });
    await repository().createReply({
      id: "hidden-reply",
      threadId: "t1",
      authorId: "u-author",
      body: "hidden",
      createdAt: "2026-03-02T00:00:00.000Z",
      moderationState: "hidden",
    });
    await repository().createReply({
      id: "orphaned",
      threadId: "hidden-thread",
      authorId: "u-author",
      body: "on a hidden thread",
      createdAt: "2026-03-03T00:00:00.000Z",
      moderationState: "visible",
    });

    const entries = await listRecentReplies(5);

    expect(entries.map((entry) => entry.reply.id)).toEqual(["visible-reply"]);
  });

  it("returns an empty rail when nothing visible has been replied to", async () => {
    expect(await listRecentReplies(5)).toEqual([]);
  });
});

describe("community ranking repository", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("round-trips a vote and derives the score from the rows", async () => {
    await seedThread("t1");
    const now = new Date().toISOString();

    await repository().setThreadVote({
      threadId: "t1",
      voterId: "u-member",
      value: 1,
      createdAt: now,
      updatedAt: now,
    });
    await repository().setThreadVote({
      threadId: "t1",
      voterId: "u-other",
      value: -1,
      createdAt: now,
      updatedAt: now,
    });

    expect(await repository().getThreadScore("t1")).toBe(0);
    expect(await repository().listThreadVotesByVoter("u-member", ["t1"])).toHaveLength(1);
    expect(await repository().listThreadVotesByVoter("u-member", [])).toEqual([]);

    await repository().clearThreadVote("t1", "u-member");

    expect(await repository().getThreadScore("t1")).toBe(-1);
  });

  it("treats a vote-less thread as a zero score", async () => {
    await seedThread("t1");

    expect(await repository().getThreadScore("t1")).toBe(0);
    expect(await repository().getThreadScore("missing")).toBe(0);
  });

  it("uses the fake timer only for the trending cutoff, not the score arithmetic", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-03-10T00:00:00.000Z"));
      await seedThread("inside", { createdAt: "2026-03-09T00:00:00.000Z" });
      await seedThread("outside", { createdAt: "2026-03-01T00:00:00.000Z" });

      const { threads } = await listThreads({ sort: "trending" });

      expect(threads.map((thread) => thread.id)).toEqual(["inside"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
