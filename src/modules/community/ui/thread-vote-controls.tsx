"use client";

import React, { useState } from "react";

import type { ThreadVoteValue } from "@/src/modules/community/domain/community-types";
import { Icon } from "@/src/modules/experience/ui/icon";

/** The localized vote-control copy, resolved server-side and passed in as plain strings. */
export type ThreadVoteControlsLabels = {
  upvote: string;
  downvote: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: ThreadVoteControlsLabels = {
  upvote: "Up-vote",
  downvote: "Down-vote",
  error: "Your vote could not be recorded.",
};

type ThreadVoteControlsProps = {
  threadId: string;
  /** The thread's stored score, server-rendered so the first paint already shows a real number. */
  initialScore: number;
  /** The viewer's own vote on this thread, or `0` when they have not voted. */
  initialVote: ThreadVoteValue | 0;
  /** Whether the viewer may vote; a signed-out reader sees the score with the arrows disabled. */
  canVote: boolean;
  labels?: ThreadVoteControlsLabels;
};

type ApiVoteShape = {
  vote?: { score?: number; myVote?: ThreadVoteValue | 0 };
  error?: { message?: string };
};

/**
 * The member vote island. It posts the member's intended final state to
 * `/api/community/threads/[id]/vote` and applies the server's recomputed score, so the number on
 * screen always reflects what was persisted (`community-ranking-slice.md` §5, §9). Clicking the
 * arrow the member already holds clears their vote.
 */
export function ThreadVoteControls({
  threadId,
  initialScore,
  initialVote,
  canVote,
  labels = DEFAULT_LABELS,
}: ThreadVoteControlsProps) {
  const [score, setScore] = useState(initialScore);
  const [myVote, setMyVote] = useState<ThreadVoteValue | 0>(initialVote);
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function castVote(direction: ThreadVoteValue) {
    if (busy || !canVote) {
      return;
    }

    const value: ThreadVoteValue | 0 = myVote === direction ? 0 : direction;

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/community/threads/${threadId}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ value }),
      });

      const payload = (await response.json().catch(() => undefined)) as ApiVoteShape | undefined;

      if (!response.ok) {
        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      if (payload?.vote) {
        setScore(payload.vote.score ?? score);
        setMyVote(payload.vote.myVote ?? value);
      }
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="discussion-card__votes">
      <button
        aria-label={labels.upvote}
        aria-pressed={myVote === 1}
        className="discussion-card__vote-button"
        disabled={!canVote || busy}
        onClick={() => castVote(1)}
        type="button"
      >
        <Icon name="arrow-up" />
      </button>
      <strong>{score}</strong>
      <button
        aria-label={labels.downvote}
        aria-pressed={myVote === -1}
        className="discussion-card__vote-button"
        disabled={!canVote || busy}
        onClick={() => castVote(-1)}
        type="button"
      >
        <Icon name="arrow-down" />
      </button>
      {errorMessage ? (
        <span className="discussion-card__vote-error" role="status">
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
