import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import {
  ScholarOsCreatorStudioScreen,
} from "@/src/modules/experience/ui/scholar-os/creator-studio-screen";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { creatorStudioLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Creator Studio workspace screen (`ADR-010` rollout step 5). The page is a server component
 * that resolves the screen's copy in the active locale and hands the client island plain strings,
 * so the catalog never crosses the boundary (`ADR-002`). The shell is supplied by the route group's
 * layout, which has already guaranteed a signed-in member by the time this page renders.
 */
export default async function CreatorStudioScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  return (
    <ScholarOsCreatorStudioScreen
      labels={creatorStudioLabels(locale)}
      viewerName={viewer?.user.displayName ?? ""}
    />
  );
}
