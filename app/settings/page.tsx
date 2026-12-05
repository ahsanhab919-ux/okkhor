import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { getPreferences } from "@/src/modules/settings/application/settings-service";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

import { getLocale } from "../i18n";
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

  const locale = await getLocale();
  const preferences = await getPreferences(viewer.actor);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "settings.account.eyebrow")}</p>
          <h2>{t(locale, "settings.account.title")}</h2>
        </div>
        <p>{t(locale, "settings.account.lead")}</p>
      </div>

      <SettingsNav
        active="account"
        labels={{
          ariaLabel: t(locale, "settings.nav.ariaLabel"),
          account: t(locale, "settings.nav.account"),
          security: t(locale, "settings.nav.security"),
        }}
      />
      <SettingsWorkbench
        initialDisplayName={viewer.user.displayName}
        initialEmail={viewer.user.email}
        initialPreferences={preferences}
        labels={{
          statusDefault: t(locale, "settings.workbench.statusDefault"),
          statusDiscarded: t(locale, "settings.workbench.statusDiscarded"),
          errorProfile: t(locale, "settings.workbench.errorProfile"),
          errorPreferences: t(locale, "settings.workbench.errorPreferences"),
          statusSaved: t(locale, "settings.workbench.statusSaved"),
          errorSave: t(locale, "settings.workbench.errorSave"),
          fullName: t(locale, "settings.workbench.fullName"),
          fullNamePlaceholder: t(locale, "settings.workbench.fullNamePlaceholder"),
          emailAddress: t(locale, "settings.workbench.emailAddress"),
          emailPlaceholder: t(locale, "settings.workbench.emailPlaceholder"),
          emailHint: t(locale, "settings.workbench.emailHint"),
          appearanceTitle: t(locale, "settings.workbench.appearanceTitle"),
          themeLabel: t(locale, "settings.workbench.themeLabel"),
          themeDark: t(locale, "settings.workbench.themeDark"),
          themeLight: t(locale, "settings.workbench.themeLight"),
          themeSystem: t(locale, "settings.workbench.themeSystem"),
          fontScaleLabel: t(locale, "settings.workbench.fontScaleLabel"),
          fontScaleCompact: t(locale, "settings.workbench.fontScaleCompact"),
          fontScaleSpacious: t(locale, "settings.workbench.fontScaleSpacious"),
          brandSoundLabel: t(locale, "settings.workbench.brandSoundLabel"),
          brandSoundDescription: t(locale, "settings.workbench.brandSoundDescription"),
          brandSoundHint: t(locale, "settings.workbench.brandSoundHint"),
          notificationsTitle: t(locale, "settings.workbench.notificationsTitle"),
          emailDispatchLabel: t(locale, "settings.workbench.emailDispatchLabel"),
          emailDispatchDescription: t(locale, "settings.workbench.emailDispatchDescription"),
          systemPushLabel: t(locale, "settings.workbench.systemPushLabel"),
          systemPushDescription: t(locale, "settings.workbench.systemPushDescription"),
          weeklyRoundupsLabel: t(locale, "settings.workbench.weeklyRoundupsLabel"),
          weeklyRoundupsDescription: t(locale, "settings.workbench.weeklyRoundupsDescription"),
          notifySecurityLabel: t(locale, "settings.workbench.notifySecurityLabel"),
          notifySecurityDescription: t(locale, "settings.workbench.notifySecurityDescription"),
          notifySecurityHint: t(locale, "settings.workbench.notifySecurityHint"),
          notifyMembershipLabel: t(locale, "settings.workbench.notifyMembershipLabel"),
          notifyMembershipDescription: t(locale, "settings.workbench.notifyMembershipDescription"),
          notifyContentLabel: t(locale, "settings.workbench.notifyContentLabel"),
          notifyContentDescription: t(locale, "settings.workbench.notifyContentDescription"),
          notifyCommunityLabel: t(locale, "settings.workbench.notifyCommunityLabel"),
          notifyCommunityDescription: t(locale, "settings.workbench.notifyCommunityDescription"),
          notifySessionsLabel: t(locale, "settings.workbench.notifySessionsLabel"),
          notifySessionsDescription: t(locale, "settings.workbench.notifySessionsDescription"),
          accessibilityTitle: t(locale, "settings.workbench.accessibilityTitle"),
          screenReaderLabel: t(locale, "settings.workbench.screenReaderLabel"),
          screenReaderDescription: t(locale, "settings.workbench.screenReaderDescription"),
          discard: t(locale, "settings.workbench.discard"),
          saving: t(locale, "settings.workbench.saving"),
          save: t(locale, "settings.workbench.save"),
        }}
      />
    </section>
  );
}
