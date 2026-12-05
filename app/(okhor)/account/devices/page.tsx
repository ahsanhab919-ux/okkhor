import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { AccountDevicesScreen, type AccountDevicesLabels } from "@/src/modules/experience/ui/consumer";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Devices · Okkhor" };

/** The Hub Devices tab: the interim signed-in session list with per-session sign-out. */
export default async function AccountDevicesPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fdevices");
  }

  const locale = await getLocale();
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  const labels: AccountDevicesLabels = {
    activeSessions: t(locale, "account.devices.activeSessions"),
    started: t(locale, "account.devices.started"),
    expires: t(locale, "account.devices.expires"),
    lastSeen: t(locale, "account.devices.lastSeen"),
    thisDevice: t(locale, "account.devices.thisDevice"),
    signOut: t(locale, "account.devices.signOut"),
    signedOut: t(locale, "account.devices.signedOut"),
    signOutFailed: t(locale, "account.devices.signOutFailed"),
    empty: t(locale, "account.devices.empty"),
  };

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.devices.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.devices.lead")}
        </p>
      </header>

      <AccountDevicesScreen sessions={sessions} labels={labels} />
    </section>
  );
}
