"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { RsvpStatus, SessionStatus } from "@/src/modules/sessions/domain/session-types";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

async function setRsvpRequest(sessionId: string, status: RsvpStatus, fallbackMessage: string) {
  const response = await fetch(`/api/sessions/${sessionId}/rsvp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ status }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

    throw new Error(payload?.error?.message || fallbackMessage);
  }
}

function errorMessageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** The localized copy the RSVP island renders, resolved server-side and passed in as plain strings. */
export type SessionActionsLabels = {
  cancelled: string;
  going: string;
  notGoing: string;
  error: string;
};

type SessionActionsProps = {
  sessionId: string;
  status: SessionStatus;
  initialRsvp?: RsvpStatus;
  /** The localized copy, resolved server-side so the catalog stays off the client boundary. */
  labels: SessionActionsLabels;
};

/**
 * The detail-page RSVP island. It owns one `RsvpStatus` and one POST, then refreshes the
 * server-rendered page. A cancelled session accepts no RSVP, so it shows a status note instead
 * (`journal-club-sessions-slice.md` §8; `server-vs-client-components.md` §5).
 */
export function SessionActions({ sessionId, status, initialRsvp, labels }: SessionActionsProps) {
  const router = useRouter();
  const [rsvp, setRsvp] = useState<RsvpStatus | undefined>(initialRsvp);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (status === "cancelled") {
    return (
      <p className="session-banner" role="status">
        {labels.cancelled}
      </p>
    );
  }

  async function choose(next: RsvpStatus) {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      await setRsvpRequest(sessionId, next, labels.error);
      setRsvp(next);
      router.refresh();
    } catch (error) {
      setErrorMessage(errorMessageOf(error, labels.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="library-save">
      <button
        aria-pressed={rsvp === "going"}
        className="button button--primary"
        disabled={pending}
        onClick={() => choose("going")}
        type="button"
      >
        {labels.going}
      </button>
      <button
        aria-pressed={rsvp === "not_going"}
        className="button button--ghost"
        disabled={pending}
        onClick={() => choose("not_going")}
        type="button"
      >
        {labels.notGoing}
      </button>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
