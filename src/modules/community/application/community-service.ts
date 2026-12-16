import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import {
  canManageCommunity,
  canModerateCommunity,
} from "@/src/modules/community/domain/community-authorization";
import { CommunityError } from "@/src/modules/community/domain/community-errors";
import {
  decodeThreadCursor,
  encodeThreadCursor,
} from "@/src/modules/community/domain/community-pagination";
import {
  createReplySchema,
  createReportSchema,
  createThreadSchema,
  moderateReplySchema,
  moderateThreadSchema,
  resolveReportSchema,
  threadSaveSchema,
  threadVoteSchema,
} from "@/src/modules/community/domain/community-schemas";
import type {
  CategoryCount,
  CommunityActor,
  CommunityReport,
  CommunityReply,
  CommunityThread,
  CommunityThreadDetail,
  CommunityThreadSummary,
  CreateReplyInput,
  CreateReportInput,
  CreateThreadInput,
  ModerateReplyInput,
  ModerateThreadInput,
  ModerationAction,
  RecentReply,
  ReportQueueEntry,
  ReportStatus,
  ResolveReportInput,
  ThreadSaveInput,
  ThreadSaveResult,
  ThreadSort,
  ThreadVoteInput,
  ThreadVoteResult,
  ThreadVoteValue,
} from "@/src/modules/community/domain/community-types";
import { getCommunityRepository } from "@/src/modules/community/infrastructure/community-repository";

export const DEFAULT_COMMUNITY_PAGE_SIZE = 20;
export const MAX_COMMUNITY_PAGE_SIZE = 50;

function parseCommunitySchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Community request failed validation.";
      throw new CommunityError(detail, "COMMUNITY_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function normalizeLimit(limit?: number) {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_COMMUNITY_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_COMMUNITY_PAGE_SIZE);
}

export type ListThreadsInput = {
  limit?: number;
  cursor?: string;
  /** The hub's ordering. `newest` is paginated; `top` and `trending` return a bounded leaderboard. */
  sort?: ThreadSort;
};

/**
 * The HTTP-facing page shape: the cursor is an opaque string here, not the domain
 * `CommunityCursor`. Encoding and decoding happen only at this boundary.
 */
export type ThreadPage = {
  threads: CommunityThreadSummary[];
  nextCursor?: string;
};

export async function listThreads(input: ListThreadsInput = {}): Promise<ThreadPage> {
  const result = await getCommunityRepository().listThreads({
    limit: normalizeLimit(input.limit),
    cursor: input.cursor ? decodeThreadCursor(input.cursor) : undefined,
    sort: input.sort,
  });

  return {
    threads: result.threads,
    nextCursor: result.nextCursor ? encodeThreadCursor(result.nextCursor) : undefined,
  };
}

export type ListThreadsByAuthorInput = {
  limit?: number;
};

/**
 * The author's threads, newest first, capped — the profile public read. Called by the composition
 * root, which owns the identity join; the module never resolves a name.
 */
export async function listThreadsByAuthor(
  authorId: string,
  input: ListThreadsByAuthorInput = {},
): Promise<CommunityThreadSummary[]> {
  return getCommunityRepository().listThreadsByAuthor(authorId, { limit: normalizeLimit(input.limit) });
}

/**
 * Every distinct category across visible threads with its visible-thread count, ordered by count
 * then category — the members-only browse index read. Called by the composition root.
 */
export async function listDistinctCategories(): Promise<CategoryCount[]> {
  return getCommunityRepository().listDistinctCategories();
}

export type ListThreadsByCategoryInput = {
  limit?: number;
  cursor?: string;
};

/**
 * The visible threads in `category` exactly, newest first, keyset-paginated — the
 * members-only threads-by-category read. Called by the composition root.
 */
export async function listThreadsByCategory(
  category: string,
  input: ListThreadsByCategoryInput = {},
): Promise<ThreadPage> {
  const result = await getCommunityRepository().listThreadsByCategory(category, {
    limit: normalizeLimit(input.limit),
    cursor: input.cursor ? decodeThreadCursor(input.cursor) : undefined,
  });

  return {
    threads: result.threads,
    nextCursor: result.nextCursor ? encodeThreadCursor(result.nextCursor) : undefined,
  };
}

export async function createThread(actor: CommunityActor, input: CreateThreadInput): Promise<CommunityThread> {
  const parsed = parseCommunitySchema(createThreadSchema, input);
  const now = new Date().toISOString();
  const thread: CommunityThread = {
    id: randomUUID(),
    authorId: actor.id,
    title: parsed.title,
    body: parsed.body,
    category: parsed.category,
    createdAt: now,
    updatedAt: now,
    moderationState: "visible",
    locked: false,
  };

  await getCommunityRepository().createThread(thread);

  return thread;
}

/**
 * The member-facing thread read. A hidden thread is reported as not found, so a moderated thread
 * is indistinguishable from an unknown one (`community-moderation-slice.md` §7).
 */
export async function getThread(id: string): Promise<CommunityThreadDetail> {
  const repository = getCommunityRepository();
  const thread = await repository.getThreadById(id);

  if (!thread || thread.moderationState === "hidden") {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  const replies = await repository.listRepliesByThreadId(id);

  return { thread, replies };
}

export async function createReply(
  actor: CommunityActor,
  threadId: string,
  input: CreateReplyInput,
): Promise<CommunityReply> {
  const parsed = parseCommunitySchema(createReplySchema, input);
  const repository = getCommunityRepository();
  const thread = await repository.getThreadById(threadId);

  if (!thread || thread.moderationState === "hidden") {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  if (thread.locked) {
    throw new CommunityError(
      "This thread is locked and cannot accept new replies.",
      "COMMUNITY_THREAD_LOCKED",
      409,
    );
  }

  const reply: CommunityReply = {
    id: randomUUID(),
    threadId,
    authorId: actor.id,
    body: parsed.body,
    createdAt: new Date().toISOString(),
    moderationState: "visible",
  };

  await repository.createReply(reply, {
    type: "community.reply_posted",
    payload: { threadId, replyId: reply.id, actorId: actor.id },
    dedupeKey: `reply_posted:${reply.id}`,
  });

  return reply;
}

export type ListModerationQueueInput = {
  limit?: number;
};

function assertCanManageCommunity(actor: CommunityActor) {
  if (!canManageCommunity(actor.claims)) {
    throw new CommunityError(
      "Only a community manager can read the moderation queue.",
      "COMMUNITY_FORBIDDEN",
      403,
    );
  }
}

function assertCanModerateCommunity(actor: CommunityActor) {
  if (!canModerateCommunity(actor.claims)) {
    throw new CommunityError(
      "Only a moderator can change community content.",
      "COMMUNITY_FORBIDDEN",
      403,
    );
  }
}

/** The moderator queue: newest threads, hidden ones included. A community manager only. */
export async function listModerationQueue(
  actor: CommunityActor,
  input: ListModerationQueueInput = {},
): Promise<CommunityThreadSummary[]> {
  assertCanManageCommunity(actor);

  const { threads } = await getCommunityRepository().listThreads({
    limit: normalizeLimit(input.limit),
    includeHidden: true,
  });

  return threads;
}

/** A thread with all of its replies, hidden ones included. A community manager only. */
export async function getModerationThread(actor: CommunityActor, id: string): Promise<CommunityThreadDetail> {
  assertCanManageCommunity(actor);

  const repository = getCommunityRepository();
  const thread = await repository.getThreadById(id);

  if (!thread) {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  const replies = await repository.listRepliesByThreadId(id, { includeHidden: true });

  return { thread, replies };
}

function nextThreadState(thread: CommunityThread, action: ModerationAction) {
  switch (action) {
    case "hide":
      return { moderationState: "hidden" as const, locked: thread.locked };
    case "restore":
      return { moderationState: "visible" as const, locked: thread.locked };
    case "lock":
      return { moderationState: thread.moderationState, locked: true };
    case "unlock":
      return { moderationState: thread.moderationState, locked: false };
  }
}

/** Hides, restores, locks, or unlocks a thread. A moderator only. */
export async function moderateThread(
  actor: CommunityActor,
  threadId: string,
  input: ModerateThreadInput,
): Promise<CommunityThread> {
  assertCanModerateCommunity(actor);

  const parsed = parseCommunitySchema(moderateThreadSchema, input);
  const repository = getCommunityRepository();
  const existing = await repository.getThreadById(threadId);

  if (!existing) {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  const updated: CommunityThread = {
    ...existing,
    ...nextThreadState(existing, parsed.action),
    moderatedBy: actor.id,
    moderatedAt: new Date().toISOString(),
    moderationNote: parsed.note || undefined,
  };

  await repository.updateThreadModeration(
    updated,
    parsed.action === "hide"
      ? {
          type: "community.thread_hidden",
          payload: { threadId, actorId: actor.id },
          dedupeKey: `content_hidden:${threadId}`,
        }
      : undefined,
  );

  return updated;
}

/** Hides or restores a reply. A moderator only. */
export async function moderateReply(
  actor: CommunityActor,
  replyId: string,
  input: ModerateReplyInput,
): Promise<CommunityReply> {
  assertCanModerateCommunity(actor);

  const parsed = parseCommunitySchema(moderateReplySchema, input);
  const repository = getCommunityRepository();
  const existing = await repository.getReplyById(replyId);

  if (!existing) {
    throw new CommunityError("Reply was not found.", "COMMUNITY_REPLY_NOT_FOUND", 404);
  }

  const updated: CommunityReply = {
    ...existing,
    moderationState: parsed.action === "hide" ? "hidden" : "visible",
    moderatedBy: actor.id,
    moderatedAt: new Date().toISOString(),
    moderationNote: parsed.note || undefined,
  };

  await repository.updateReplyModeration(
    updated,
    parsed.action === "hide"
      ? {
          type: "community.reply_hidden",
          payload: { replyId, actorId: actor.id },
          dedupeKey: `content_hidden:${replyId}`,
        }
      : undefined,
  );

  return updated;
}

/**
 * Confirms a report target is a real, visible item. An unknown **or hidden** target is reported as
 * not found, the same answer a member read gives, so the report path cannot disclose moderated
 * content (`member-reporting-slice.md` §7).
 */
async function assertReportTargetVisible(targetType: CreateReportInput["targetType"], targetId: string) {
  const repository = getCommunityRepository();
  const target =
    targetType === "thread"
      ? await repository.getThreadById(targetId)
      : await repository.getReplyById(targetId);

  if (!target || target.moderationState === "hidden") {
    throw new CommunityError(
      "The reported item was not found.",
      "COMMUNITY_REPORT_TARGET_NOT_FOUND",
      404,
    );
  }
}

/**
 * A member reports a thread or reply. Reporting is role-free, like posting, and idempotent: a repeat
 * report for the same item returns the caller's existing report and creates no row
 * (`member-reporting-slice.md` §5, §13 decision 4).
 */
export async function createReport(
  actor: CommunityActor,
  input: CreateReportInput,
): Promise<CommunityReport> {
  const parsed = parseCommunitySchema(createReportSchema, input);

  await assertReportTargetVisible(parsed.targetType, parsed.targetId);

  const report: CommunityReport = {
    id: randomUUID(),
    reporterId: actor.id,
    targetType: parsed.targetType,
    targetId: parsed.targetId,
    reason: parsed.reason,
    detail: parsed.detail || undefined,
    status: "open",
    createdAt: new Date().toISOString(),
  };

  return getCommunityRepository().createReport(report);
}

export type ListModerationReportsInput = {
  status?: ReportStatus;
  limit?: number;
};

/**
 * The report queue: open reports by default, newest first, each with the content it points at so the
 * administrator can see what was reported. A moderator only.
 */
export async function listModerationReports(
  actor: CommunityActor,
  input: ListModerationReportsInput = {},
): Promise<ReportQueueEntry[]> {
  assertCanModerateCommunity(actor);

  const repository = getCommunityRepository();
  const reports = await repository.listReports({
    status: input.status ?? "open",
    limit: normalizeLimit(input.limit),
  });

  const entries: ReportQueueEntry[] = [];

  for (const report of reports) {
    if (report.targetType === "thread") {
      const thread = await repository.getThreadById(report.targetId);

      if (thread) {
        entries.push({ report, thread });
      }

      continue;
    }

    const reply = await repository.getReplyById(report.targetId);

    if (!reply) {
      continue;
    }

    const thread = await repository.getThreadById(reply.threadId);

    if (thread) {
      entries.push({ report, thread, reply });
    }
  }

  return entries;
}

/**
 * Closes a report as resolved or dismissed, recording the triage audit trail. Closing a report does
 * not change the reported content's visibility — hiding is a separate moderation action
 * (`member-reporting-slice.md` §13 decision 2). A `resolved`/`dismissed` report is terminal: a
 * second decision is rejected with `COMMUNITY_VALIDATION_FAILED` (400) rather than silently
 * overwriting the first triage. A moderator only.
 */
export async function resolveReport(
  actor: CommunityActor,
  reportId: string,
  input: ResolveReportInput,
): Promise<CommunityReport> {
  assertCanModerateCommunity(actor);

  const parsed = parseCommunitySchema(resolveReportSchema, input);
  const repository = getCommunityRepository();
  const existing = await repository.getReportById(reportId);

  if (!existing) {
    throw new CommunityError("Report was not found.", "COMMUNITY_REPORT_NOT_FOUND", 404);
  }

  if (existing.status !== "open") {
    throw new CommunityError(
      "This report was already closed and can no longer be decided.",
      "COMMUNITY_VALIDATION_FAILED",
      400,
    );
  }

  const isResolve = parsed.action === "resolve";

  const updated: CommunityReport = {
    ...existing,
    status: isResolve ? "resolved" : "dismissed",
    resolvedBy: actor.id,
    resolvedAt: new Date().toISOString(),
    resolutionNote: parsed.note || undefined,
  };

  await repository.updateReport(updated, {
    type: isResolve ? "community.report_resolved" : "community.report_dismissed",
    payload: { reportId, actorId: actor.id },
    dedupeKey: `${isResolve ? "report_resolved" : "report_dismissed"}:${reportId}`,
  });

  return updated;
}

export const DEFAULT_RECENT_COMMENTS = 5;

/**
 * The hub's activity rail: the newest visible replies across visible threads, newest first, each
 * paired with its thread so the rail can link back. Hidden replies and replies on hidden threads
 * are omitted (`community-ranking-slice.md` §5).
 */
export async function listRecentReplies(limit: number = DEFAULT_RECENT_COMMENTS): Promise<RecentReply[]> {
  return getCommunityRepository().listRecentReplies(normalizeLimit(limit));
}

/**
 * The acting member's own votes across `threadIds`, keyed by thread id — the hub seeds each card's
 * arrow state from this so it never issues one query per card (`community-ranking-slice.md` §9).
 */
export async function listViewerThreadVotes(
  actor: CommunityActor,
  threadIds: string[],
): Promise<Record<string, ThreadVoteValue>> {
  if (threadIds.length === 0) {
    return {};
  }

  const votes = await getCommunityRepository().listThreadVotesByVoter(actor.id, threadIds);

  return Object.fromEntries(votes.map((vote) => [vote.threadId, vote.value]));
}

/**
 * Records, changes, or clears the member's vote on a thread, then returns the thread's recomputed
 * score and the member's resulting vote. Role-free, like posting; idempotent, because the caller
 * sends the intended final state rather than a delta (`community-ranking-slice.md` §5).
 */
export async function setThreadVote(
  actor: CommunityActor,
  threadId: string,
  input: ThreadVoteInput,
): Promise<ThreadVoteResult> {
  const parsed = parseCommunitySchema(threadVoteSchema, input);
  const repository = getCommunityRepository();
  const thread = await repository.getThreadById(threadId);

  if (!thread || thread.moderationState === "hidden") {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  if (parsed.value === 0) {
    await repository.clearThreadVote(threadId, actor.id);
  } else {
    const now = new Date().toISOString();
    const [existing] = await repository.listThreadVotesByVoter(actor.id, [threadId]);

    await repository.setThreadVote({
      threadId,
      voterId: actor.id,
      value: parsed.value,
      // A changed mind keeps the original vote instant so the row's `createdAt` stays meaningful.
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
  }

  return {
    threadId,
    score: await repository.getThreadScore(threadId),
    myVote: parsed.value,
  };
}

/**
 * The acting member's own saves across `threadIds`, keyed by thread id — the hub seeds each card's
 * saved state from this in one query, mirroring `listViewerThreadVotes`
 * (`thread-saves-slice.md` §5).
 */
export async function listViewerThreadSaves(
  actor: CommunityActor,
  threadIds: string[],
): Promise<Record<string, boolean>> {
  if (threadIds.length === 0) {
    return {};
  }

  const saves = await getCommunityRepository().listThreadSavesByUser(actor.id, threadIds);

  return Object.fromEntries(saves.map((save) => [save.threadId, true]));
}

/**
 * Saves or unsaves the member's thread bookmark, then returns the caller's resulting state.
 * Role-free, like posting; idempotent, because the caller sends the intended final state rather than
 * a toggle (`thread-saves-slice.md` §5, §6.1).
 */
export async function setThreadSave(
  actor: CommunityActor,
  threadId: string,
  input: ThreadSaveInput,
): Promise<ThreadSaveResult> {
  const parsed = parseCommunitySchema(threadSaveSchema, input);
  const repository = getCommunityRepository();
  const thread = await repository.getThreadById(threadId);

  if (!thread || thread.moderationState === "hidden") {
    throw new CommunityError("Thread was not found.", "COMMUNITY_THREAD_NOT_FOUND", 404);
  }

  if (parsed.saved) {
    await repository.setThreadSave({
      threadId,
      userId: actor.id,
      savedAt: new Date().toISOString(),
    });
  } else {
    await repository.clearThreadSave(threadId, actor.id);
  }

  return { threadId, saved: parsed.saved };
}

export type ListSavedThreadsInput = {
  limit?: number;
};

/**
 * The member's saved threads, newest-saved first and visible-only — the `?saved=1` hub read. Called
 * at the composition root, scoped to the caller (`thread-saves-slice.md` §5, §6.2).
 */
export async function listSavedThreads(
  actor: CommunityActor,
  input: ListSavedThreadsInput = {},
): Promise<CommunityThreadSummary[]> {
  return getCommunityRepository().listThreadsSavedByUser(actor.id, { limit: normalizeLimit(input.limit) });
}
