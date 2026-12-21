import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import {
  ScholarOsPermissionsScreen,
} from "@/src/modules/experience/ui/scholar-os/permissions-screen";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { getMyApplication } from "@/src/modules/verification/application/verification-service";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { permissionsLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Permissions & Security screen (`ADR-010`). Resolves the viewer's real granted roles, active
 * device session count, and scholar verification application status server-side.
 */
export default async function PermissionsScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  let activeSessionCount = 0;
  let verificationStatus: string | undefined;

  if (viewer) {
    const [sessions, application] = await Promise.all([
      listActiveSessions({ id: viewer.user.id }, ""),
      getMyApplication({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims }),
    ]);

    activeSessionCount = sessions.length;
    verificationStatus = application?.status;
  }

  return (
    <ScholarOsPermissionsScreen
      activeSessionCount={activeSessionCount}
      labels={permissionsLabels(locale)}
      roles={viewer?.user.roles ?? []}
      verificationStatus={verificationStatus}
    />
  );
}
