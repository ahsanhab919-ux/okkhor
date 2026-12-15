"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";

import {
  ownerDeactivateStaff,
  ownerGrantScope,
  ownerInviteStaff,
  ownerRevokeScope,
} from "@/src/modules/identity/client/session-client";
import type { StaffDirectoryEntry } from "@/src/modules/identity/domain/auth-types";

import { HeroFrame } from "../consumer/primitives";

const INPUT_CLASSES =
  "w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 text-sm text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "px-5 py-2.5 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const PILL_CLASSES =
  "px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors disabled:opacity-50";

/** The localized copy the owner console island needs, resolved server-side (`ADR-002`). */
export type OwnerStaffScreenLabels = {
  eyebrow: string;
  heading: string;
  lead: string;
  freshTotp: string;
  freshTotpHint: string;
  inviteTitle: string;
  fieldEmail: string;
  fieldDisplayName: string;
  fieldTemporaryPassword: string;
  invite: string;
  inviting: string;
  invited: string;
  directoryTitle: string;
  columnAccount: string;
  columnScopes: string;
  columnActions: string;
  noStaff: string;
  scopeGranted: string;
  scopeRevoked: string;
  deactivate: string;
  deactivating: string;
  deactivated: string;
  waitForFreshCode: string;
  ownerBadge: string;
  adminBadge: string;
  pendingPassword: string;
  requestFailed: string;
};

/**
 * The owner's staff-management screen (spec §6.1, §6.4). It renders the server-resolved directory and
 * performs every mutation straight against Task 9's routes, then `router.refresh()`es so the page's
 * server read is the single source of truth — the island never keeps its own copy of the grants.
 *
 * One "current authenticator code" field serves the whole screen: every mutation must carry a
 * `freshTotp` (§6.4), and asking for it once per action would be unusable. The server re-checks it on
 * every call, so this is ergonomics, not a weakening — and because a TOTP step is single-use, the
 * field is cleared after each successful mutation (`assertOwnerSecondFactor` rejects a replay).
 */
export function OwnerStaffScreen({
  staff,
  scopes,
  labels,
}: {
  staff: StaffDirectoryEntry[];
  scopes: string[];
  labels: OwnerStaffScreenLabels;
}) {
  const router = useRouter();
  const [freshTotp, setFreshTotp] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [tone, setTone] = useState<"neutral" | "success" | "error">("neutral");
  const [message, setMessage] = useState("");

  const ready = freshTotp.trim().length === 6;

  async function mutate(key: string, run: () => Promise<void>, done: string) {
    setBusy(key);
    setTone("neutral");
    setMessage("");

    try {
      await run();
      // A TOTP step can only be spent once, so a code that just authorized a mutation cannot
      // authorize the next one — keep it out of the field so the server is not handed a replay.
      setFreshTotp("");
      setTone("success");
      setMessage(done);
      router.refresh();
    } catch (error) {
      setTone("error");
      setMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(null);
    }
  }

  async function handleInvite() {
    await mutate(
      "invite",
      async () => {
        await ownerInviteStaff({
          email: email.trim(),
          displayName: displayName.trim(),
          temporaryPassword,
          freshTotp: freshTotp.trim(),
        });
        setEmail("");
        setDisplayName("");
        setTemporaryPassword("");
      },
      labels.invited,
    );
  }

  const toneClass =
    tone === "error" ? "text-error" : tone === "success" ? "text-primary" : "text-on-surface-variant";

  return (
    <div className="space-y-10 max-w-5xl">
      <HeroFrame
        className="mb-6"
        eyebrow={labels.eyebrow}
        title={labels.heading}
        lead={labels.lead}
      />

      <div className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-5 space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-fresh-totp">
          {labels.freshTotp}
        </label>
        <input
          autoComplete="one-time-code"
          className={`${INPUT_CLASSES} max-w-xs font-mono tracking-widest`}
          id="owner-fresh-totp"
          inputMode="numeric"
          maxLength={6}
          name="owner-fresh-totp"
          onChange={(event) => setFreshTotp(event.target.value.replace(/\D/g, ""))}
          value={freshTotp}
        />
        <p className="text-[11px] text-on-surface-variant">{labels.freshTotpHint}</p>
      </div>

      <form
        className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-5 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleInvite();
        }}
      >
        <h2 className="font-headline font-bold text-lg text-on-surface">{labels.inviteTitle}</h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="owner-invite-email"
              name="owner-invite-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-name">
              {labels.fieldDisplayName}
            </label>
            <input
              className={INPUT_CLASSES}
              id="owner-invite-name"
              name="owner-invite-name"
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-password">
              {labels.fieldTemporaryPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="owner-invite-password"
              name="owner-invite-password"
              onChange={(event) => setTemporaryPassword(event.target.value)}
              required
              type="password"
              value={temporaryPassword}
            />
          </div>
        </div>

        <button className={PRIMARY_BUTTON_CLASSES} disabled={!ready || busy !== null} type="submit">
          {busy === "invite" ? labels.inviting : labels.invite}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-headline font-bold text-lg text-on-surface">{labels.directoryTitle}</h2>

        {staff.length === 0 ? (
          <p className="text-xs text-on-surface-variant">{labels.noStaff}</p>
        ) : (
          <ul className="divide-y divide-outline-variant/25 rounded-2xl border border-outline-variant/35 bg-surface-container-low">
            {staff.map((entry) => (
              <li className="flex flex-wrap items-center gap-3 p-4" key={entry.id}>
                <div className="min-w-[12rem] flex-1">
                  <p className="text-sm font-bold text-on-surface">{entry.displayName}</p>
                  <p className="text-[11px] text-on-surface-variant">{entry.email}</p>
                </div>

                <span className="px-2.5 py-1 rounded-lg bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                  {entry.staffTier === "owner" ? labels.ownerBadge : labels.adminBadge}
                </span>

                {entry.mustChangePassword ? (
                  <span className="text-[11px] text-on-surface-variant">{labels.pendingPassword}</span>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  {scopes.map((scope) => {
                    const granted = entry.scopes.includes(scope);
                    const key = `${entry.id}:${scope}`;

                    return (
                      <button
                        className={`${PILL_CLASSES} ${
                          granted
                            ? "bg-primary/15 border-primary/40 text-primary"
                            : "bg-surface-container-high border-outline-variant/35 text-on-surface-variant"
                        }`}
                        disabled={!ready || entry.staffTier === "owner" || busy !== null}
                        key={scope}
                        onClick={() =>
                          void mutate(
                            key,
                            () =>
                              granted
                                ? ownerRevokeScope({
                                    userId: entry.id,
                                    scope,
                                    freshTotp: freshTotp.trim(),
                                  })
                                : ownerGrantScope({
                                    userId: entry.id,
                                    scope,
                                    freshTotp: freshTotp.trim(),
                                  }),
                            granted ? labels.scopeRevoked : labels.scopeGranted,
                          )
                        }
                        type="button"
                      >
                        {scope}
                      </button>
                    );
                  })}
                </div>

                <button
                  className={`${PILL_CLASSES} bg-surface-container-high border-outline-variant/35 text-error hover:bg-surface-container-highest`}
                  disabled={!ready || entry.staffTier === "owner" || !entry.active || busy !== null}
                  onClick={() =>
                    void mutate(
                      entry.id,
                      () =>
                        ownerDeactivateStaff({ userId: entry.id, freshTotp: freshTotp.trim() }),
                      labels.deactivated,
                    )
                  }
                  type="button"
                >
                  {busy === entry.id ? labels.deactivating : labels.deactivate}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!ready ? <p className="text-[11px] text-on-surface-variant">{labels.waitForFreshCode}</p> : null}

      {message ? (
        <p className={`text-xs ${toneClass}`} role={tone === "error" ? "alert" : "status"}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
