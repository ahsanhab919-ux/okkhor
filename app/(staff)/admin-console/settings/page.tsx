import { redirect } from "next/navigation";
import { getWatchDiscoveryCatalog } from "@/src/modules/discovery/infrastructure/discovery-store";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import {
  AdminSettingsConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-ops-screens";
import {
  formatDisciplineLabel,
  normalizeDisciplineKey,
} from "@/src/modules/experience/ui/consumer/discipline-format";
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import { hasScope, isOwner } from "@/src/modules/identity/domain/staff-authorization";
import { getReadinessView } from "@/src/modules/operational-calendar/application/calendar-service";
import { getRuntimeStatus } from "@/src/modules/platform/domain/runtime-status";
import { readEdgeConfig } from "@/src/modules/platform/infrastructure/cloudflare-edge-config";
import { getWatchSpotlightDiscipline } from "@/src/modules/watch-progress/infrastructure/watch-editorial-store";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsoleSettingsPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "settings-admin")) {
    redirect("/admin-console");
  }

  const runtime = getRuntimeStatus();
  const [readiness, spotlightDiscipline, episodePage, discoveryCatalog, edgeConfig] = await Promise.all([
    getReadinessView({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims }),
    getWatchSpotlightDiscipline(),
    listPublishedEpisodes({ limit: 50 }).catch(() => ({ episodes: [] })),
    getWatchDiscoveryCatalog(),
    readEdgeConfig(),
  ]);

  const countsByKey = new Map<string, { label: string; count: number }>();
  for (const ep of episodePage.episodes) {
    const raw = ep.discipline?.trim();
    if (!raw) continue;
    const key = normalizeDisciplineKey(raw);
    const prev = countsByKey.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      countsByKey.set(key, { label: formatDisciplineLabel(raw), count: 1 });
    }
  }

  const spotlightOptions = [...countsByKey.entries()]
    .map(([key, info]) => ({ key, label: info.label, count: info.count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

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
      spotlightDiscipline={spotlightDiscipline}
      spotlightOptions={spotlightOptions}
      discoveryCatalog={discoveryCatalog}
      discoveryEpisodes={episodePage.episodes.map((ep) => ({
        id: ep.id,
        researchItemId: ep.researchItemId,
        title: ep.title,
        discipline: ep.discipline,
      }))}
      edgeConfig={edgeConfig}
      canToggleMaintenance={isOwner(viewer.claims)}
      canCreateCalendarEvents={hasScope(viewer.claims, "task-manager")}
    />
  );
}
