import { redirect } from "next/navigation";
import { AdminSettingsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import { getReadinessView } from "@/src/modules/operational-calendar/application/calendar-service";
import { getRuntimeStatus } from "@/src/modules/platform/domain/runtime-status";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleSettingsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const runtime = getRuntimeStatus();
  const readiness = await getReadinessView({ id: viewer.user.id, roles: viewer.user.roles });

  return (
    <AdminSettingsConsoleScreen
      accessTokenMinutes={Math.round(ACCESS_TOKEN_MAX_AGE_SECONDS / 60)}
      architecture={runtime.architecture}
      defaultLocale={runtime.defaultLocale}
      readinessEvents={readiness.map(({ event }) => ({
        id: event.id,
        title: event.name,
        region: event.region,
        impact: event.expectedImpact,
        windowStart: event.windowStart,
      }))}
      refreshTokenDays={Math.round(REFRESH_TOKEN_MAX_AGE_SECONDS / (60 * 60 * 24))}
      runtimeName={runtime.name}
    />
  );
}
