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
  type OwnerStaffScreenLabels,
} from "@/src/modules/experience/ui/owner/owner-staff-screen";
import { t } from "@/src/modules/experience/i18n";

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

  return <OwnerStaffScreen labels={labels} scopes={[...STAFF_SCOPES]} staff={directory} />;
}
