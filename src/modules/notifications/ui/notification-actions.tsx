"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

async function callNotifications(url: string, fallbackMessage: string) {
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

    throw new Error(payload?.error?.message || fallbackMessage);
  }
}

function errorMessageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** Tells the workspace shell to re-read the unread badge after a successful write. */
function signalInboxChanged() {
  window.dispatchEvent(new Event("okkhor:inbox-changed"));
}

/** The localized copy the per-item mark-read island renders, resolved server-side. */
export type MarkReadButtonLabels = {
  markRead: string;
  marking: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_MARK_READ_LABELS: MarkReadButtonLabels = {
  markRead: "Mark read",
  marking: "Marking...",
  error: "The request could not be completed.",
};

/** The localized copy the mark-all-read island renders, resolved server-side. */
export type MarkAllReadButtonLabels = {
  markAllRead: string;
  marking: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_MARK_ALL_READ_LABELS: MarkAllReadButtonLabels = {
  markAllRead: "Mark all read",
  marking: "Marking...",
  error: "The request could not be completed.",
};

/** Per-item mark-read island: one POST to `POST /api/notifications/[id]/read`, then a refresh. */
export function MarkReadButton({
  notificationId,
  labels = DEFAULT_MARK_READ_LABELS,
}: {
  notificationId: string;
  /** The localized copy, resolved server-side so the catalog stays off the client boundary. */
  labels?: MarkReadButtonLabels;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function markRead() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      await callNotifications(`/api/notifications/${notificationId}/read`, labels.error);
      signalInboxChanged();
      router.refresh();
    } catch (error) {
      setErrorMessage(errorMessageOf(error, labels.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="notification-read">
      <button className="button button--ghost button--small" disabled={pending} onClick={markRead} type="button">
        {pending ? labels.marking : labels.markRead}
      </button>

      {errorMessage ? (
        <span className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </span>
      ) : null}
    </span>
  );
}

/** The inbox-wide mark-all-read island: one POST to `POST /api/notifications/read-all`. */
export function MarkAllReadButton({ labels = DEFAULT_MARK_ALL_READ_LABELS }: { labels?: MarkAllReadButtonLabels }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function markAll() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      await callNotifications("/api/notifications/read-all", labels.error);
      signalInboxChanged();
      router.refresh();
    } catch (error) {
      setErrorMessage(errorMessageOf(error, labels.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="notification-actions">
      <button className="button button--primary button--small" disabled={pending} onClick={markAll} type="button">
        {pending ? labels.marking : labels.markAllRead}
      </button>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
