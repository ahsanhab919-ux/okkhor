import { ScholarOsAnalyticsScreen } from "@/src/modules/experience/ui/scholar-os";

import { getLocale } from "../../../i18n";

import { analyticsLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Analytics workspace screen (`ADR-010` rollout step 5). The page is a server component that
 * resolves the screen's copy in the active locale and hands the client island plain strings, so the
 * catalog never crosses the boundary (`ADR-002`). The shell is supplied by the route group's layout.
 */
export default async function AnalyticsScreenPage() {
  const locale = await getLocale();

  return <ScholarOsAnalyticsScreen labels={analyticsLabels(locale)} />;
}
