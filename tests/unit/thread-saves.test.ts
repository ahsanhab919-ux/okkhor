import { vi } from "vitest";

import {
  listSavedThreads,
  listViewerThreadSaves,
  setThreadSave,
} from "@/src/modules/community/application/community-service";
import { threadSaveSchema } from "@/src/modules/community/domain/community-schemas";
import type {
  CommunityActor,
  CommunityThread,
  ThreadSaveInput,
} from "@/src/modules/community/domain/community-types";
import {
  getCommunityStore,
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

describe("community thread save domain rules", () => {
  it("accepts true and false, and rejects anything else", () => {
    expect(threadSaveSchema.parse({ saved: true }).saved).toBe(true);
    expect(threadSaveSchema.parse({ saved: false }).saved).toBe(false);
    expect(() => threadSaveSchema.parse({ saved: "yes" })).toThrow();
    expect(() => threadSaveSchema.parse({ saved: 1 })).toThrow();
    expect(() => threadSaveSchema.parse({})).toThrow();
  });
});

describe("community thread save service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("saves, re-saves idempotently, and unsaves, returning the caller's resulting state", async () => {
    await seedThread("t1");

    expect(await setThreadSave(member, "t1", { saved: true })).toEqual({ threadId: "t1", saved: true });
    expect(await setThreadSave(member, "t1", { saved: true })).toEqual({ threadId: "t1", saved: true });
    expect(getCommunityStore().threadSaves.size).toBe(1);

    expect(await setThreadSave(member, "t1", { saved: false })).toEqual({
      threadId: "t1",
      saved: false,
    });
    expect(getCommunityStore().threadSaves.size).toBe(0);
  });

  it("preserves the original savedAt on a re-save", async () => {
    await seedThread("t1");

    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      await setThreadSave(member, "t1", { saved: true });
      vi.setSystemTime(new Date("2026-02-01T00:00:00.000Z"));
      await setThreadSave(member, "t1", { saved: true });

      const [save] = await repository().listThreadSavesByUser("u-member", ["t1"]);

      expect(save.savedAt).toBe("2026-01-01T00:00:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns 404 for an unknown thread and for a hidden thread", async () => {
    await seedThread("t1", { moderationState: "hidden" });

    await expect(setThreadSave(member, "missing", { saved: true })).rejects.toMatchObject({
      code: "COMMUNITY_THREAD_NOT_FOUND",
      status: 404,
    });
    await expect(setThreadSave(member, "t1", { saved: true })).rejects.toMatchObject({
      code: "COMMUNITY_THREAD_NOT_FOUND",
      status: 404,
    });
  });

  it("rejects a non-boolean saved value with 400", async () => {
    await seedThread("t1");

    await expect(
      setThreadSave(member, "t1", { saved: "yes" } as unknown as ThreadSaveInput),
    ).rejects.toMatchObject({ code: "COMMUNITY_VALIDATION_FAILED", status: 400 });
  });

  it("seeds the viewer's saves keyed by thread id", async () => {
    await seedThread("t1");
    await seedThread("t2");
    await setThreadSave(member, "t1", { saved: true });
    await setThreadSave(other, "t2", { saved: true });

    const saves = await listViewerThreadSaves(member, ["t1", "t2"]);

    expect(saves).toEqual({ t1: true });
    expect(await listViewerThreadSaves(member, [])).toEqual({});
  });
});

describe("community saved-threads read", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("lists the caller's saved threads newest-saved-first and truncates to the limit", async () => {
    await seedThread("a");
    await seedThread("b");
    await seedThread("c");

    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      await setThreadSave(member, "b", { saved: true });
      await setThreadSave(member, "a", { saved: true });
      vi.setSystemTime(new Date("2026-01-02T00:00:00.000Z"));
      await setThreadSave(member, "c", { saved: true });

      const saved = await listSavedThreads(member);

      expect(saved.map((thread) => thread.id)).toEqual(["c", "b", "a"]);
      expect((await listSavedThreads(member, { limit: 2 })).map((thread) => thread.id)).toEqual([
        "c",
        "b",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is visible-only, omitting a thread a moderator hid after the save", async () => {
    const kept = await seedThread("kept");
    const hidden = await seedThread("hidden");
    await setThreadSave(member, kept.id, { saved: true });
    await setThreadSave(member, hidden.id, { saved: true });

    // A moderator hides the thread after it was saved.
    await repository().updateThreadModeration({ ...hidden, moderationState: "hidden" });

    expect((await listSavedThreads(member)).map((thread) => thread.id)).toEqual(["kept"]);
  });

  it("scopes the saved list to the caller", async () => {
    await seedThread("t1");
    await setThreadSave(member, "t1", { saved: true });

    expect(await listSavedThreads(other)).toEqual([]);
  });
});

describe("community thread saves memory repository", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("round-trips a save and derives the saved set", async () => {
    await seedThread("t1");

    await repository().setThreadSave({
      threadId: "t1",
      userId: "u-member",
      savedAt: "2026-01-01T00:00:00.000Z",
    });
    // A re-save on the same pair is a no-op that keeps the original `savedAt`.
    await repository().setThreadSave({
      threadId: "t1",
      userId: "u-member",
      savedAt: "2026-02-01T00:00:00.000Z",
    });

    expect(await repository().listThreadSavesByUser("u-member", ["t1"])).toEqual([
      { threadId: "t1", userId: "u-member", savedAt: "2026-01-01T00:00:00.000Z" },
    ]);
    expect(await repository().listThreadSavesByUser("u-member", [])).toEqual([]);

    const saved = await repository().listThreadsSavedByUser("u-member", { limit: 10 });

    expect(saved.map((thread) => thread.id)).toEqual(["t1"]);
    expect(saved[0].score).toBe(0);

    await repository().clearThreadSave("t1", "u-member");

    expect(await repository().listThreadsSavedByUser("u-member", { limit: 10 })).toEqual([]);
  });
});
