import { redirect } from "next/navigation";
import {
  AdminUsersConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-users-screen";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope, isOwner } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleUsersPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console%2Fusers");
  }

  const ownerAccess = isOwner(viewer.claims);
  if (!ownerAccess && !hasScope(viewer.claims, "membership-admin")) {
    redirect("/admin-console");
  }

  const members = await listMembers({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  const membershipByUser = new Map<string, { tier: string; active: boolean; endsAt?: string }>();
  const suspendedIds = new Set<string>();
  if (process.env.DATABASE_URL?.trim()) {
    try {
      const pool = getSharedPostgresPool();
      const [mRes, sRes] = await Promise.all([
        pool.query<{ user_id: string; tier: string | null; access_ends_at: Date | null; revoked_at: Date | null }>(
          `SELECT user_id, tier, access_ends_at, revoked_at FROM memberships`,
        ),
        pool.query<{ id: string }>(`SELECT id FROM auth_users WHERE deactivated_at IS NOT NULL AND account_kind = 'member'`),
      ]);
      const nowMs = Date.now();
      for (const row of mRes.rows) {
        const endsAt = row.access_ends_at ? row.access_ends_at.toISOString() : undefined;
        const active = !row.revoked_at && Boolean(row.access_ends_at && row.access_ends_at.getTime() > nowMs);
        membershipByUser.set(row.user_id, { tier: row.tier ?? "free", active, endsAt });
      }
      for (const row of sRes.rows) {
        suspendedIds.add(row.id);
      }
    } catch {
      // fallback without membership enrichment
    }
  }

  return (
    <AdminUsersConsoleScreen
      canSuspend={ownerAccess}
      initialUsers={members.map((member) => {
        const sub = membershipByUser.get(member.id);
        return {
          id: member.id,
          displayName: member.displayName,
          roles: [...member.roles],
          createdAt: member.createdAt,
          lastLoginAt: member.lastLoginAt,
          planTier: sub?.active ? sub.tier : "free",
          planEndsAt: sub?.active ? sub.endsAt : undefined,
          suspended: suspendedIds.has(member.id),
        };
      })}
    />
  );
}
