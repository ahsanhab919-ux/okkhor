import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { listMemberProfiles } from "@/src/modules/identity/application/member-profiles-service";
import {
  ACTIVE_PROFILE_COOKIE,
  ProfileSwitcher,
} from "@/src/modules/identity/ui/profile-switcher";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = { title: "Who's watching? · Okkhor" };

export default async function ProfilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fprofiles");
  }

  const [locale, query, cookieStore, membership] = await Promise.all([
    getLocaleFromParams(params),
    searchParams,
    cookies(),
    getMembershipState(viewer.user.id),
  ]);

  const { profiles, maxProfiles } = await listMemberProfiles(
    viewer.user.id,
    viewer.user.displayName,
    membership.tier,
  );
  const initialActiveProfileId = cookieStore.get(ACTIVE_PROFILE_COOKIE)?.value;

  return (
    <ConsumerShellServer locale={locale}>
      <ProfileSwitcher
        profiles={profiles}
        maxProfiles={maxProfiles}
        initialActiveProfileId={initialActiveProfileId}
        locale={locale}
        nextPath={query.next}
      />
    </ConsumerShellServer>
  );
}
