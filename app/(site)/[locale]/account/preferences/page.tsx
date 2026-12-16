import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { getPreferences } from "@/src/modules/settings/application/settings-service";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Preferences · Okkhor" };

/** The Hub Preferences tab: appearance, accessibility, notifications, and language. */
export default async function AccountPreferencesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fpreferences");
  }

  const locale = await getLocaleFromParams(params);
  const preferences = await getPreferences(viewer.actor);

  return (
    <div className="max-w-3xl space-y-6">
      <HeroFrame
        eyebrow={t(locale, "layout.settings.eyebrow")}
        lead={t(locale, "account.page.preferences.lead")}
        title={t(locale, "account.page.preferences.title")}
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
          notificationsEmailTitle: t(locale, "settings.workbench.notificationsEmailTitle"),
          notificationsPushTitle: t(locale, "settings.workbench.notificationsPushTitle"),
          notificationsAccountTitle: t(locale, "settings.workbench.notificationsAccountTitle"),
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
          unsubscribeAll: t(locale, "settings.workbench.unsubscribeAll"),
          unsubscribeAllTitle: t(locale, "settings.workbench.unsubscribeAllTitle"),
          unsubscribeAllBody: t(locale, "settings.workbench.unsubscribeAllBody"),
          unsubscribeAllConfirm: t(locale, "settings.workbench.unsubscribeAllConfirm"),
          unsubscribeAllCancel: t(locale, "settings.workbench.unsubscribeAllCancel"),
          accessibilityTitle: t(locale, "settings.workbench.accessibilityTitle"),
          screenReaderLabel: t(locale, "settings.workbench.screenReaderLabel"),
          screenReaderDescription: t(locale, "settings.workbench.screenReaderDescription"),
          discard: t(locale, "settings.workbench.discard"),
          saving: t(locale, "settings.workbench.saving"),
          save: t(locale, "settings.workbench.save"),
        }}
      />
    </div>
  );
}
