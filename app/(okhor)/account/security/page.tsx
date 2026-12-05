import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Security · Okkhor" };

/** The Hub Security tab: password change and the signed-in session list. */
export default async function AccountSecurityPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fsecurity");
  }

  const locale = await getLocale();
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.security.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.security.lead")}
        </p>
      </header>

      <SecurityWorkbench sessions={sessions} />
    </section>
  );
}
