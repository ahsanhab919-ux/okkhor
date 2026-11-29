import { redirect } from "next/navigation";
import React from "react";

import { getPreferences } from "@/src/modules/settings/application/settings-service";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

import { getSettingsViewer } from "../settings-session";

export const dynamic = "force-dynamic";

/**
 * The `/settings` page, aligned to the Stitch "Member Settings" screen: the Account, Appearance,
 * Notifications, and Accessibility sections over one Save/Discard workbench, with the shared
 * settings sub-nav. The Stitch sub-nav's Billing entry and "Upgrade to Pro" card have no backing
 * here — there is no payments provider — so they are omitted rather than faked; the Security entry
 * is real and leads to `/settings/security` (`settings-slice.md` §4, `security-settings-slice.md`).
 */
export default async function SettingsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=/settings");
  }

  const preferences = await getPreferences(viewer.actor);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">Account</p>
          <h2>Account</h2>
        </div>
        <p>
          Personalize your profile and manage how you access the archive. Your data remains encrypted and
          sovereign.
        </p>
      </div>

      <SettingsNav active="account" />
      <SettingsWorkbench
        initialDisplayName={viewer.user.displayName}
        initialEmail={viewer.user.email}
        initialPreferences={preferences}
      />
    </section>
  );
}
