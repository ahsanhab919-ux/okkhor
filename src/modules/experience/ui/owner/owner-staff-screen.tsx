"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ownerDeactivateStaff,
  ownerInviteStaff,
  ownerReplaceScopes,
  SessionClientError,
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
function pickRandomChar(charset: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return charset[buf[0]! % charset.length]!;
}

function generateTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;

  const chars = [
    pickRandomChar(upper),
    pickRandomChar(lower),
    pickRandomChar(digits),
    pickRandomChar(symbols),
  ];

  for (let i = chars.length; i < 16; i += 1) {
    chars.push(pickRandomChar(all));
  }

  const shuffleBytes = new Uint32Array(chars.length);
  crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffleBytes[i]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }

  return chars.join("");
}

export type OwnerAuditLogEntry = {
  id: string;
  userId: string;
  event: string;
  ip: string;
  summary: string;
  createdAt: string;
};

export function OwnerStaffScreen({
  staff,
  scopes,
  labels,
  auditLogs = [],
}: {
  staff: StaffDirectoryEntry[];
  scopes: string[];
  labels: OwnerStaffScreenLabels;
  auditLogs?: OwnerAuditLogEntry[];
}) {
  const router = useRouter();
  const [directory, setDirectory] = useState<StaffDirectoryEntry[]>(staff);
  const [freshTotp, setFreshTotp] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [inviteScopes, setInviteScopes] = useState<string[]>([]);
  const [stagedScopesByUser, setStagedScopesByUser] = useState<Record<string, string[]>>({});
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tone, setTone] = useState<"neutral" | "success" | "error">("neutral");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setDirectory(staff);
  }, [staff]);

  const ready = freshTotp.trim().length === 6;

  function toggleInviteScope(scope: string) {
    setInviteScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    );
  }

  function toggleStagedScope(entry: StaffDirectoryEntry, scope: string) {
    const current = stagedScopesByUser[entry.id] ?? entry.scopes;
    const next = current.includes(scope)
      ? current.filter((item) => item !== scope)
      : [...current, scope];
    const sameAsServer =
      next.length === entry.scopes.length && next.every((item) => entry.scopes.includes(item));

    setStagedScopesByUser((prev) => {
      if (sameAsServer) {
        const copy = { ...prev };
        delete copy[entry.id];
        return copy;
      }
      return { ...prev, [entry.id]: next };
    });
  }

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
      if (error instanceof SessionClientError && error.status === 401) {
        router.replace("/auth/owner?next=%2Fowner");
        return;
      }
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
        const selectedScopes = [...inviteScopes];
        const created = await ownerInviteStaff({
          email: email.trim(),
          displayName: displayName.trim(),
          temporaryPassword,
          freshTotp: freshTotp.trim(),
          scopes: selectedScopes.length > 0 ? selectedScopes : undefined,
        });
        if (created && typeof created.id === "string") {
          setDirectory((prev) =>
            prev.some((row) => row.id === created.id)
              ? prev
              : [
                  ...prev,
                  {
                    id: created.id,
                    email: created.email,
                    displayName: created.displayName,
                    staffTier: created.staffTier ?? "admin",
                    scopes: Array.isArray(created.scopes) ? created.scopes : selectedScopes,
                    active: true,
                    mustChangePassword: created.mustChangePassword ?? true,
                  },
                ],
          );
        }
        setEmail("");
        setDisplayName("");
        setTemporaryPassword("");
        setInviteScopes([]);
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
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-password">
                {labels.fieldTemporaryPassword}
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemporaryPassword(generateTemporaryPassword());
                  setShowTempPassword(true);
                }}
                className="text-[11px] font-bold text-primary hover:underline"
              >
                Generate
              </button>
            </div>
            <div className="relative">
              <input
                autoComplete="new-password"
                className={`${INPUT_CLASSES} pr-16`}
                id="owner-invite-password"
                name="owner-invite-password"
                onChange={(event) => setTemporaryPassword(event.target.value)}
                required
                type={showTempPassword ? "text" : "password"}
                value={temporaryPassword}
              />
              <button
                type="button"
                aria-label={showTempPassword ? "Hide password" : "Show password"}
                onClick={() => setShowTempPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-on-surface-variant hover:text-on-surface"
              >
                {showTempPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-on-surface-variant">
            Initial scopes (optional — assigned in one step)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {scopes.map((scope) => {
              const selected = inviteScopes.includes(scope);
              return (
                <button
                  key={`invite-scope-${scope}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleInviteScope(scope)}
                  className={`${PILL_CLASSES} ${
                    selected
                      ? "bg-primary/15 border-primary/50 text-primary"
                      : "bg-surface-container-high border-outline-variant/35 text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {scope}
                </button>
              );
            })}
          </div>
        </div>

        <button className={PRIMARY_BUTTON_CLASSES} disabled={!ready || busy !== null} type="submit">
          {busy === "invite" ? labels.inviting : labels.invite}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-headline font-bold text-lg text-on-surface">{labels.directoryTitle}</h2>

        {directory.length === 0 ? (
          <p className="text-xs text-on-surface-variant">{labels.noStaff}</p>
        ) : (
          <ul className="divide-y divide-outline-variant/25 rounded-2xl border border-outline-variant/35 bg-surface-container-low">
            {directory.map((entry) => (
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

                <div className="flex flex-wrap items-center gap-1.5">
                  {scopes.map((scope) => {
                    const effectiveScopes = stagedScopesByUser[entry.id] ?? entry.scopes;
                    const granted = effectiveScopes.includes(scope);
                    const serverGranted = entry.scopes.includes(scope);
                    const dirty = granted !== serverGranted;

                    return (
                      <button
                        aria-pressed={granted}
                        className={`${PILL_CLASSES} ${
                          granted
                            ? "bg-primary/15 border-primary/40 text-primary"
                            : "bg-surface-container-high border-outline-variant/35 text-on-surface-variant"
                        } ${dirty ? "ring-2 ring-tertiary/60" : ""}`}
                        disabled={entry.staffTier === "owner" || !entry.active || busy !== null}
                        key={scope}
                        onClick={() => toggleStagedScope(entry, scope)}
                        type="button"
                      >
                        {scope}
                      </button>
                    );
                  })}
                  {entry.active && stagedScopesByUser[entry.id] ? (
                    <div className="inline-flex items-center gap-1.5 pl-1">
                      <button
                        type="button"
                        disabled={!ready || busy !== null}
                        onClick={() =>
                          void mutate(
                            `${entry.id}:save-scopes`,
                            async () => {
                              const targetScopes = stagedScopesByUser[entry.id] ?? entry.scopes;
                              const savedScopes = await ownerReplaceScopes({
                                userId: entry.id,
                                scopes: targetScopes,
                                freshTotp: freshTotp.trim(),
                              });
                              const resolvedScopes = Array.isArray(savedScopes)
                                ? savedScopes
                                : targetScopes;
                              setDirectory((prev) =>
                                prev.map((row) =>
                                  row.id === entry.id ? { ...row, scopes: resolvedScopes } : row,
                                ),
                              );
                              setStagedScopesByUser((prev) => {
                                const copy = { ...prev };
                                delete copy[entry.id];
                                return copy;
                              });
                            },
                            labels.scopeGranted,
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-primary text-on-primary text-[11px] font-bold hover:opacity-95 disabled:opacity-50"
                      >
                        {busy === `${entry.id}:save-scopes` ? "Saving…" : "Save scopes"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          setStagedScopesByUser((prev) => {
                            const copy = { ...prev };
                            delete copy[entry.id];
                            return copy;
                          })
                        }
                        className="px-2 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:text-on-surface"
                      >
                        Reset
                      </button>
                    </div>
                  ) : null}
                </div>

                {confirmDeactivateId === entry.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      className={`${PILL_CLASSES} bg-error text-on-error border-error`}
                      disabled={!ready || busy !== null}
                      onClick={() => {
                        void mutate(
                          entry.id,
                          async () => {
                            try {
                              await ownerDeactivateStaff({
                                userId: entry.id,
                                freshTotp: freshTotp.trim(),
                              });
                              setDirectory((prev) =>
                                prev.map((row) =>
                                  row.id === entry.id ? { ...row, active: false, scopes: [] } : row,
                                ),
                              );
                              setStagedScopesByUser((prev) => {
                                if (!(entry.id in prev)) return prev;
                                const copy = { ...prev };
                                delete copy[entry.id];
                                return copy;
                              });
                            } finally {
                              setConfirmDeactivateId(null);
                            }
                          },
                          labels.deactivated,
                        );
                      }}
                      type="button"
                    >
                      {busy === entry.id ? labels.deactivating : "Confirm deactivate"}
                    </button>
                    <button
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:text-on-surface"
                      disabled={busy !== null}
                      onClick={() => setConfirmDeactivateId(null)}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    {entry.staffTier !== "owner" && entry.active ? (
                      <button
                        className={`${PILL_CLASSES} bg-surface-container-high border-outline-variant/35 text-on-surface hover:bg-surface-container-highest`}
                        disabled={!ready || busy !== null}
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Reset authenticator (TOTP) for ${entry.displayName}? They will re-enroll on next sign-in.`,
                            )
                          ) {
                            return;
                          }
                          void mutate(
                            `${entry.id}:totp`,
                            async () => {
                              const res = await fetch(
                                `/api/owner/staff/${encodeURIComponent(entry.id)}/reset-totp`,
                                {
                                  method: "POST",
                                  credentials: "include",
                                  headers: { "content-type": "application/json" },
                                  body: JSON.stringify({ freshTotp: freshTotp.trim() }),
                                },
                              );
                              if (!res.ok) {
                                const j = (await res.json().catch(() => ({}))) as {
                                  error?: { message?: string };
                                };
                                throw new Error(j.error?.message ?? "Could not reset authenticator.");
                              }
                            },
                            "Authenticator reset. Staff member will pair a new device on next sign-in.",
                          );
                        }}
                        type="button"
                      >
                        {busy === `${entry.id}:totp` ? "Resetting..." : "Reset TOTP"}
                      </button>
                    ) : null}
                    <button
                      className={`${PILL_CLASSES} bg-surface-container-high border-outline-variant/35 text-error hover:bg-surface-container-highest`}
                      disabled={!ready || entry.staffTier === "owner" || !entry.active || busy !== null}
                      onClick={() => setConfirmDeactivateId(entry.id)}
                      type="button"
                    >
                      {busy === entry.id ? labels.deactivating : labels.deactivate}
                    </button>
                  </div>
                )}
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

      <section className="rounded-2xl bg-surface-container border border-outline-variant/20 p-5 space-y-3">
        <div>
          <h2 className="font-headline font-bold text-base text-on-surface">
            Recent Admin &amp; Owner Audit Trail
          </h2>
          <p className="text-xs text-on-surface-variant">
            Append-only log from <code className="font-mono">auth_admin_audit</code> (latest 50 events).
          </p>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-on-surface-variant">No audit events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-outline-variant/15 text-[10px] uppercase text-on-surface-variant">
                  <th className="py-2 pr-3 font-bold">Time (UTC)</th>
                  <th className="py-2 pr-3 font-bold">Event</th>
                  <th className="py-2 pr-3 font-bold">Actor</th>
                  <th className="py-2 font-bold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="py-2 pr-3 font-bold text-on-surface whitespace-nowrap">
                      {log.event}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                      {log.userId.slice(0, 8)}
                    </td>
                    <td className="py-2 font-mono text-[11px] text-on-surface-variant break-all">
                      {log.summary || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
