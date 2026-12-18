import { listContentItems } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { canAuthorEdit } from "@/src/modules/content/domain/content-state";
import {
  ScholarOsRepositoryScreen,
} from "@/src/modules/experience/ui/scholar-os/repository-screen";
import type { ScholarOsRepositoryItem } from "@/src/modules/experience/ui/scholar-os/types";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { repositoryLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Research Vault / Repository screen (`ADR-010`). Resolves the scholar's own manuscripts (or
 * all manuscripts + R2 media ingestion batches for administrators) server-side.
 */
export default async function RepositoryScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  // A staff principal never reaches this page (the gate above), so the media register is not the
  // scholar's to see: media ingestion is a console surface (`media-manager`, spec §6.1).
  const scopedItems = await listContentItems({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  const initialItems: ScholarOsRepositoryItem[] = scopedItems.map((item) => ({
    id: item.id,
    title: item.title,
    status: item.status,
    tags: item.tags,
    hasBanglaSummary: Boolean(item.summaryBn.trim()),
    updatedAt: item.updatedAt,
    canEdit: canAuthorEdit(item.status),
  }));

  return (
    <ScholarOsRepositoryScreen initialItems={initialItems} labels={repositoryLabels(locale)} />
  );
}
