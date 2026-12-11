"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type AdminUserRow = {
  id: string;
  displayName: string;
  roles: string[];
  createdAt: string;
  lastLoginAt?: string;
};

export function AdminUsersConsoleScreen({
  initialUsers,
  canManageAdmins,
}: {
  initialUsers: AdminUserRow[];
  /** True when the viewing account holds `super_admin`; gates the staff/owner role controls. */
  canManageAdmins: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<
    "ALL" | "learner" | "scholar" | "admin" | "super_admin"
  >("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);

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

  async function grantRole(userId: string, role: "scholar" | "admin" | "super_admin") {
    setBusyId(userId);
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/roles`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role }),
      });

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

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          Identity Roster
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          User Management
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Inspect registered accounts (projected without phone/email PII) and grant scholar or
          administrator privileges.
        </p>
      </div>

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
          onChange={(event) =>
            setRoleFilter(
              event.target.value as "ALL" | "learner" | "scholar" | "admin" | "super_admin",
            )
          }
          aria-label="Filter by role"
          className="bg-surface-container border border-outline-variant/25 text-on-surface text-xs font-semibold rounded-xl px-3.5 py-2.5"
        >
          <option value="ALL">All Roles ({users.length})</option>
          <option value="learner">Learners</option>
          <option value="scholar">Scholars</option>
          <option value="admin">Admins</option>
          <option value="super_admin">Super Admins</option>
        </select>
      </div>

      <section className="rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-on-surface-variant bg-surface-container-low/50">
                <th className="py-3 px-4 font-bold">Member</th>
                <th className="py-3 px-4 font-bold">Roles</th>
                <th className="py-3 px-4 font-bold hidden sm:table-cell">Joined</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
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
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            role === "super_admin"
                              ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                              : role === "admin"
                                ? "bg-tertiary/15 text-tertiary"
                                : "bg-primary/15 text-primary"
                          }`}
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-on-surface-variant hidden sm:table-cell">
                    {user.createdAt.slice(0, 10)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {!user.roles.includes("scholar") && (
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => void grantRole(user.id, "scholar")}
                          className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 disabled:opacity-50"
                        >
                          Grant Scholar
                        </button>
                      )}
                      {canManageAdmins && !user.roles.includes("admin") && (
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => void grantRole(user.id, "admin")}
                          className="px-2.5 py-1 rounded-lg bg-tertiary/15 text-tertiary text-xs font-bold hover:bg-tertiary/25 disabled:opacity-50"
                        >
                          Grant Admin
                        </button>
                      )}
                      {canManageAdmins &&
                        user.roles.includes("admin") &&
                        !user.roles.includes("super_admin") && (
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => void grantRole(user.id, "super_admin")}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold hover:bg-amber-500/30 disabled:opacity-50"
                          >
                            Grant Super Admin
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
