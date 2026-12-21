import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  getSessionFromAccessToken,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";
import type { StaffDirectoryEntry } from "@/src/modules/identity/domain/auth-types";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { STAFF_SCOPES } from "@/src/modules/identity/domain/staff-scopes";
import {
  OwnerStaffScreen,
  type OwnerAuditLogEntry,
  type OwnerStaffScreenLabels,
} from "@/src/modules/experience/ui/owner/owner-staff-screen";
import { t } from "@/src/modules/experience/i18n";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import { getLocale } from "../../i18n-cookie";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staff | Okkhor",
};

/**
 * The owner's staff directory (spec §6.4). The page resolves the principal from the owner cookie and
 * reads the directory server-side, so the island never handles a cookie; every mutation it makes goes
 * back through Task 9's `/api/owner/staff` routes.
 */
export default async function OwnerStaffPage() {
  const accessToken = (await cookies()).get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    redirect("/auth/owner?next=%2Fowner");
  }

  const session = await getSessionFromAccessToken(accessToken).catch(() => undefined);

  if (!session || session.user.staffTier !== "owner") {
    redirect("/auth/owner");
  }

  const [staff, locale] = await Promise.all([listStaffDirectory(session.claims), getLocale()]);
  const directory: StaffDirectoryEntry[] = staff;

  let auditLogs: OwnerAuditLogEntry[] = [];
  if (process.env.DATABASE_URL?.trim()) {
    try {
      const pool = getSharedPostgresPool();
      const res = await pool.query<{
        id: string;
        user_id: string | null;
        event: string;
        ip: string | null;
        metadata: Record<string, unknown> | null;
        created_at: Date;
      }>(
        `SELECT id, user_id, event, ip, metadata, created_at FROM auth_admin_audit ORDER BY created_at DESC LIMIT 50`,
      );
      auditLogs = res.rows.map((row) => ({
        id: row.id,
        userId: row.user_id ?? "system",
        event: row.event,
        ip: row.ip ?? "",
        summary: row.metadata ? JSON.stringify(row.metadata).slice(0, 140) : "",
        createdAt: row.created_at.toISOString(),
      }));
    } catch {
      auditLogs = [];
    }
  }

  const labels: OwnerStaffScreenLabels = {
    eyebrow: t(locale, "identity.ownerConsole.eyebrow"),
    heading: t(locale, "identity.ownerConsole.heading"),
    lead: t(locale, "identity.ownerConsole.lead"),
    freshTotp: t(locale, "identity.ownerConsole.freshTotp"),
    freshTotpHint: t(locale, "identity.ownerConsole.freshTotpHint"),
    inviteTitle: t(locale, "identity.ownerConsole.inviteTitle"),
    fieldEmail: t(locale, "identity.ownerConsole.fieldEmail"),
    fieldDisplayName: t(locale, "identity.ownerConsole.fieldDisplayName"),
    fieldTemporaryPassword: t(locale, "identity.ownerConsole.fieldTemporaryPassword"),
    invite: t(locale, "identity.ownerConsole.invite"),
    inviting: t(locale, "identity.ownerConsole.inviting"),
    invited: t(locale, "identity.ownerConsole.invited"),
    directoryTitle: t(locale, "identity.ownerConsole.directoryTitle"),
    columnAccount: t(locale, "identity.ownerConsole.columnAccount"),
    columnScopes: t(locale, "identity.ownerConsole.columnScopes"),
    columnActions: t(locale, "identity.ownerConsole.columnActions"),
    noStaff: t(locale, "identity.ownerConsole.noStaff"),
    scopeGranted: t(locale, "identity.ownerConsole.scopeGranted"),
    scopeRevoked: t(locale, "identity.ownerConsole.scopeRevoked"),
    deactivate: t(locale, "identity.ownerConsole.deactivate"),
    deactivating: t(locale, "identity.ownerConsole.deactivating"),
    deactivated: t(locale, "identity.ownerConsole.deactivated"),
    waitForFreshCode: t(locale, "identity.ownerConsole.waitForFreshCode"),
    ownerBadge: t(locale, "identity.ownerConsole.ownerBadge"),
    adminBadge: t(locale, "identity.ownerConsole.adminBadge"),
    pendingPassword: t(locale, "identity.ownerConsole.pendingPassword"),
    requestFailed: t(locale, "identity.ownerConsole.requestFailed"),
  };

  return <OwnerStaffScreen auditLogs={auditLogs} labels={labels} scopes={[...STAFF_SCOPES]} staff={directory} />;
}
