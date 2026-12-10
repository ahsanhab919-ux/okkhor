"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

async function callLibrary(method: string, url: string, fallbackMessage: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

    throw new Error(payload?.error?.message || fallbackMessage);
  }
}

function errorMessageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/** The localized copy the save island renders, resolved server-side and passed in as plain strings. */
export type SaveItemButtonLabels = {
  signIn: string;
  save: string;
  saved: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: SaveItemButtonLabels = {
  signIn: "Sign in to save",
  save: "Save",
  saved: "Saved",
  error: "The request could not be completed.",
};

/** The localized copy the remove island renders, resolved server-side. */
export type RemoveSavedItemButtonLabels = {
  remove: string;
  removing: string;
  error: string;
};

type SaveItemButtonProps = {
  itemId: string;
  /** The localized copy, resolved server-side so the catalog stays off the client boundary. */
  labels?: SaveItemButtonLabels;
};

/**
 * The detail-page save island. On mount it asks `GET /api/library/items/[id]` whether the member has
 * already saved the item — a 401 shows the sign-in affordance instead. The toggle owns a single
 * boolean and one fetch, posting to `POST /api/library/items` or `DELETE /api/library/items/[id]`,
 * then refreshing the server-rendered page. The saved state lives in this hole rather than on the
 * cacheable page (`cacheable-public-surface.md` §7.3, ADR-012 2c).
 */
export function SaveItemButton({ itemId, labels = DEFAULT_LABELS }: SaveItemButtonProps) {
  const router = useRouter();
  const [viewer, setViewer] = useState<"loading" | "guest" | "member">("loading");
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch(`/api/library/items/${itemId}`, {
          credentials: "include",
          signal: controller.signal,
        });

        if (response.status === 401 || !response.ok) {
          setViewer("guest");
          return;
        }

        const body = (await response.json()) as { saved: boolean };
        setSaved(body.saved);
        setViewer("member");
      } catch {
        // Abort on unmount is expected; otherwise stay on the loading affordance.
      }
    })();

    return () => controller.abort();
  }, [itemId]);

  if (viewer === "loading") {
    return (
      <button className="button button--primary" disabled type="button">
        …
      </button>
    );
  }

  if (viewer === "guest") {
    return (
      <Link className="button button--ghost" href={`/auth?next=${encodeURIComponent(`/content/${itemId}`)}`}>
        {labels.signIn}
      </Link>
    );
  }

  async function toggle() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      if (saved) {
        await callLibrary("DELETE", `/api/library/items/${itemId}`, labels.error);
        setSaved(false);
      } else {
        await callLibrary("POST", "/api/library/items", labels.error, { itemId });
        setSaved(true);
      }

      router.refresh();
    } catch (error) {
      setErrorMessage(errorMessageOf(error, labels.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="library-save">
      <button className="button button--primary" disabled={pending} onClick={toggle} type="button">
        {saved ? labels.saved : labels.save}
      </button>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}

/** The library-page remove island. It deletes the save and refreshes the list. */
export function RemoveSavedItemButton({ itemId, labels }: { itemId: string; labels: RemoveSavedItemButtonLabels }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function remove() {
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage("");

    try {
      await callLibrary("DELETE", `/api/library/items/${itemId}`, labels.error);
      router.refresh();
    } catch (error) {
      setErrorMessage(errorMessageOf(error, labels.error));
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="library-remove">
      <button className="button button--ghost button--small" disabled={pending} onClick={remove} type="button">
        {pending ? labels.removing : labels.remove}
      </button>

      {errorMessage ? (
        <span className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </span>
      ) : null}
    </span>
  );
}
