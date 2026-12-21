"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { fetchWithStaffSession } from "@/src/modules/identity/client/session-client";

import { HeroFrame } from "../consumer/primitives";
import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type AdminUserRow = {
  id: string;
  displayName: string;
  roles: string[];
  createdAt: string;
  lastLoginAt?: string;
  planTier?: string;
  planEndsAt?: string;
  suspended?: boolean;
};

export function AdminUsersConsoleScreen({
  initialUsers,
  canSuspend = false,
}: {
  initialUsers: AdminUserRow[];
  canSuspend?: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "learner" | "scholar">("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [compTarget, setCompTarget] = useState<AdminUserRow | null>(null);
  const [compTier, setCompTier] = useState<"mobile" | "standard" | "premium">("standard");
  const [compDays, setCompDays] = useState("30");
  const [compReason, setCompReason] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter !== "ALL" && !user.roles.includes(roleFilter)) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        user.displayName.toLowerCase().includes(q) ||
        user.id.toLowerCase().includes(q) ||
        user.roles.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [users, searchQuery, roleFilter]);

  async function grantRole(userId: string, role: "scholar") {
    setBusyId(userId);
    try {
      const response = await fetchWithStaffSession(
        `/api/admin/users/${encodeURIComponent(userId)}/roles`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );

      if (!response.ok) {
        showToast("Could not update role right now.", "warning");
        return;
      }

      const payload = (await response.json()) as { user?: { roles: string[] } };
      setUsers((prev) =>
        prev.map((row) =>
          row.id === userId
            ? { ...row, roles: payload.user?.roles ?? Array.from(new Set([...row.roles, role])) }
            : row,
        ),
      );
      showToast(`Granted "${role}" role successfully.`, "success");
    } catch {
      showToast("Network error while updating role.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  async function revokeRole(userId: string, role: "scholar") {
    setBusyId(userId);
    try {
      const response = await fetchWithStaffSession(
        `/api/admin/users/${encodeURIComponent(userId)}/roles`,
        {
          method: "DELETE",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );
      if (!response.ok) {
        showToast("Could not revoke role right now.", "warning");
        return;
      }
      const payload = (await response.json()) as { user?: { roles: string[] } };
      setUsers((prev) =>
        prev.map((row) =>
          row.id === userId
            ? { ...row, roles: payload.user?.roles ?? row.roles.filter((r) => r !== role) }
            : row,
        ),
      );
      showToast(`Revoked "${role}" role.`, "success");
    } catch {
      showToast("Network error while revoking role.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  async function runSupportAction(
    userId: string,
    payload:
      | { action: "revoke_sessions" }
      | { action: "grant_membership"; tier: "mobile" | "standard" | "premium"; durationDays: number; reason: string }
      | { action: "suspend"; reason: string }
      | { action: "restore" },
  ) {
    setBusyId(userId);
    try {
      const response = await fetchWithStaffSession(
        `/api/admin/users/${encodeURIComponent(userId)}/support`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const json = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!response.ok) {
        showToast(json.error?.message ?? "Support action failed.", "warning");
        return;
      }
      if (payload.action === "grant_membership") {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, planTier: payload.tier } : u)),
        );
        setCompTarget(null);
        setCompReason("");
        showToast(`Granted ${payload.tier} plan for ${payload.durationDays} days.`, "success");
      } else if (payload.action === "revoke_sessions") {
        showToast("Revoked active sessions and cleared registered devices.", "success");
      } else if (payload.action === "suspend") {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, suspended: true } : u)));
        showToast("Member account suspended and sessions revoked.", "success");
      } else if (payload.action === "restore") {
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, suspended: false } : u)));
        showToast("Member account restored.", "success");
      }
    } catch {
      showToast("Network error during support action.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Identity Roster"
        title="User Management"
        lead="Inspect registered accounts (projected without phone/email PII) and grant scholar privileges."
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search member display name or role…"
          className="flex-1 bg-surface-container border border-outline-variant/25 rounded-xl px-4 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />
        <select
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value as "ALL" | "learner" | "scholar")}
          aria-label="Filter by role"
          className="bg-surface-container border border-outline-variant/25 text-on-surface text-xs font-semibold rounded-xl px-3.5 py-2.5"
        >
          <option value="ALL">All Roles ({users.length})</option>
          <option value="learner">Learners</option>
          <option value="scholar">Scholars</option>
        </select>
      </div>

      <section className="rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-on-surface-variant bg-surface-container-low/50">
                <th className="py-3 px-4 font-bold">Member</th>
                <th className="py-3 px-4 font-bold">Roles &amp; Plan</th>
                <th className="py-3 px-4 font-bold hidden sm:table-cell">Joined</th>
                <th className="py-3 px-4 font-bold text-right">Support Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {filtered.map((user) => (
                <tr key={user.id} className="hover:bg-surface-container-high/40">
                  <td className="py-3.5 px-4">
                    <Link
                      href={`/u/${user.id}`}
                      className="font-semibold text-on-surface hover:text-primary"
                    >
                      {user.displayName}
                    </Link>
                    <div className="text-[11px] text-on-surface-variant">{user.id.slice(0, 8)}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <span
                          key={role}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/15 text-primary"
                        >
                          {role}
                        </span>
                      ))}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-tertiary/15 text-tertiary">
                        {user.planTier ?? "free"}
                      </span>
                      {user.suspended && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-error/15 text-error">
                          suspended
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-on-surface-variant hidden sm:table-cell">
                    {user.createdAt.slice(0, 10)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => setCompTarget(user)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        Grant Plan
                      </button>
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => void runSupportAction(user.id, { action: "revoke_sessions" })}
                        className="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface text-xs font-bold border border-outline-variant/30 hover:bg-surface-container-highest disabled:opacity-50"
                      >
                        Revoke Sessions
                      </button>
                      {user.roles.includes("scholar") ? (
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => void revokeRole(user.id, "scholar")}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 disabled:opacity-50"
                        >
                          Revoke Scholar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => void grantRole(user.id, "scholar")}
                          className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 disabled:opacity-50"
                        >
                          Grant Scholar
                        </button>
                      )}
                      {canSuspend &&
                        (user.suspended ? (
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => void runSupportAction(user.id, { action: "restore" })}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold disabled:opacity-50"
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => {
                              const reason = window.prompt("Reason for suspending this member:");
                              if (reason && reason.trim().length >= 2) {
                                void runSupportAction(user.id, { action: "suspend", reason: reason.trim() });
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-error/15 text-error text-xs font-bold hover:bg-error/25 disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {compTarget && (
        <div className="mt-5 p-5 rounded-2xl bg-surface-container border border-primary/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-headline font-bold text-sm text-on-surface">
              Grant / Extend Membership — {compTarget.displayName}
            </h3>
            <button
              type="button"
              onClick={() => setCompTarget(null)}
              className="text-xs font-bold text-on-surface-variant hover:text-on-surface"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={compTier}
              onChange={(e) => setCompTier(e.target.value as "mobile" | "standard" | "premium")}
              aria-label="Membership plan tier"
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            >
              <option value="mobile">Mobile (৳149)</option>
              <option value="standard">Standard (৳299)</option>
              <option value="premium">Premium (৳549)</option>
            </select>
            <input
              type="number"
              min={1}
              max={365}
              value={compDays}
              onChange={(e) => setCompDays(e.target.value)}
              placeholder="Duration (days)"
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              value={compReason}
              onChange={(e) => setCompReason(e.target.value)}
              placeholder="Reason (e.g. bKash support / beta)"
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
          </div>
          <button
            type="button"
            disabled={busyId === compTarget.id || compReason.trim().length < 2}
            onClick={() =>
              void runSupportAction(compTarget.id, {
                action: "grant_membership",
                tier: compTier,
                durationDays: Math.max(1, Math.min(365, Number.parseInt(compDays, 10) || 30)),
                reason: compReason.trim(),
              })
            }
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
          >
            Confirm Grant
          </button>
        </div>
      )}
    </>
  );
}
