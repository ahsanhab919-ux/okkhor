"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

/** The localized save-control copy, resolved server-side and passed in as plain strings. */
export type ThreadSaveControlsLabels = {
  save: string;
  saved: string;
  signIn: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: ThreadSaveControlsLabels = {
  save: "Save",
  saved: "Saved",
  signIn: "Sign in to save",
  error: "Your save could not be recorded.",
};

type ThreadSaveControlsProps = {
  threadId: string;
  /** The viewer's own saved state for this thread, `false` when they have not saved it. */
  initialSaved: boolean;
  /** Whether the viewer may save; a signed-out reader gets a sign-in affordance instead. */
  canSave: boolean;
  /** On the `?saved=1` view, refresh the server-rendered list so an unsaved card drops out. */
  refreshOnChange: boolean;
  labels?: ThreadSaveControlsLabels;
};

type ApiSaveShape = {
  save?: { threadId?: string; saved?: boolean };
  error?: { message?: string };
};

/**
 * The member save island. It owns the thread's saved state as one boolean, posts the member's
 * intended final state to `/api/community/threads/[id]/save`, and applies the server's returned
 * `saved` in place, so the control always reflects what was persisted
 * (`thread-saves-slice.md` §5, §8). On the saved view it also refreshes the server-rendered list, so
 * unsaving a thread drops its card out.
 */
export function ThreadSaveControls({
  threadId,
  initialSaved,
  canSave,
  refreshOnChange,
  labels = DEFAULT_LABELS,
}: ThreadSaveControlsProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (!canSave) {
    return (
      <div className="discussion-card__save">
        <Link
          className="discussion-card__save-button"
          href={`/auth?next=${encodeURIComponent("/community")}`}
        >
          {labels.signIn}
        </Link>
      </div>
    );
  }

  async function toggleSave() {
    if (busy) {
      return;
    }

    const next = !saved;

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/community/threads/${threadId}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ saved: next }),
      });

      const payload = (await response.json().catch(() => undefined)) as ApiSaveShape | undefined;

      if (!response.ok) {
        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      setSaved(payload?.save?.saved ?? next);

      if (refreshOnChange) {
        router.refresh();
      }
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="discussion-card__save">
      <button
        aria-label={saved ? labels.saved : labels.save}
        aria-pressed={saved}
        className="discussion-card__save-button"
        disabled={busy}
        onClick={toggleSave}
        type="button"
      >
        {saved ? labels.saved : labels.save}
      </button>
      {errorMessage ? (
        <span className="discussion-card__save-error" role="status">
          {errorMessage}
        </span>
      ) : null}
    </div>
  );
}
