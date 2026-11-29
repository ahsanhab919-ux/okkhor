import { redirect } from "next/navigation";
import React from "react";

import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";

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

  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">Security</p>
          <h2>Security</h2>
        </div>
        <p>
          Manage the devices signed in to your account and rotate your password. Changing your password
          signs out every other session.
        </p>
      </div>

      <SettingsNav active="security" />
      <SecurityWorkbench sessions={sessions} />
    </section>
  );
}
