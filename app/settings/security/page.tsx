import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";

import { getLocale } from "../../i18n";
import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The `/settings/security` page, aligned to the Stitch "Security Settings" screen: the member's
 * active sessions and a change-password form, both backed by identity's session and password
 * surfaces (`security-settings-slice.md`). The sessions list is resolved server-side and passed to
 * the island as serializable props. Two-factor authentication and per-device labels are omitted
 * because the account model backs neither.
 */
export default async function SecuritySettingsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=/settings/security");
  }

  const locale = await getLocale();
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "settings.security.eyebrow")}</p>
          <h2>{t(locale, "settings.security.title")}</h2>
        </div>
        <p>{t(locale, "settings.security.lead")}</p>
      </div>

      <SettingsNav
        active="security"
        labels={{
          ariaLabel: t(locale, "settings.nav.ariaLabel"),
          account: t(locale, "settings.nav.account"),
          security: t(locale, "settings.nav.security"),
        }}
      />
      <SecurityWorkbench sessions={sessions} />
    </section>
  );
}
