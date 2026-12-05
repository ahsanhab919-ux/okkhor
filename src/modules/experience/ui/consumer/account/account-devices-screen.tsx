"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ActiveSessionSummary } from "@/src/modules/identity/domain/auth-types";

import type { AccountDevicesLabels } from "./account-labels";

function formatDay(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * The interim `/account/devices` island. It lists the member's active sessions (each adorned with its
 * start, expiry, and last-seen day, the one in use marked "This device") with per-session sign-out,
 * which calls `DELETE /api/auth/sessions/[id]` and then refreshes the server page.
 */
export function AccountDevicesScreen({
  sessions,
  labels,
}: {
  sessions: ActiveSessionSummary[];
  labels: AccountDevicesLabels;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  async function revoke(sessionId: string) {
    setBusyId(sessionId);

    try {
      const response = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.signedOut });
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        message: error instanceof Error ? error.message : labels.signOutFailed,
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`text-sm ${status.tone === "success" ? "text-primary" : "text-tertiary"}`}
        >
          {status.message}
        </p>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">{labels.activeSessions}</h2>

        {sessions.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{labels.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant/20">
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <strong className="block text-sm text-on-surface">
                    {labels.started.replace("{date}", formatDay(session.createdAt))}
                    {session.isCurrent ? ` · ${labels.thisDevice}` : ""}
                  </strong>
                  <span className="text-xs text-on-surface-variant">
                    {labels.expires.replace("{date}", formatDay(session.expiresAt))}
                    {session.lastSeenAt
                      ? ` · ${labels.lastSeen.replace("{date}", formatDay(session.lastSeenAt))}`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void revoke(session.id)}
                  disabled={busyId !== null}
                  className="shrink-0 px-3 py-1.5 rounded-xl border border-outline-variant/30 text-xs font-bold text-on-surface-variant hover:text-on-surface disabled:opacity-60"
                >
                  {labels.signOut}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
