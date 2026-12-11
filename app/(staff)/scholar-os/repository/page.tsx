import { listContentItems } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { canAuthorEdit } from "@/src/modules/content/domain/content-state";
import {
  ScholarOsRepositoryScreen,
  type ScholarOsMediaBatchRow,
  type ScholarOsRepositoryItem,
} from "@/src/modules/experience/ui/scholar-os";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { listBatches } from "@/src/modules/media/application/media-service";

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

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const isAdmin = viewer.user.roles.includes("admin");
  const scopedItems = await listContentItems({ id: viewer.user.id, roles: viewer.user.roles });

  const initialItems: ScholarOsRepositoryItem[] = scopedItems.map((item) => ({
    id: item.id,
    title: item.title,
    status: item.status,
    tags: item.tags,
    hasBanglaSummary: Boolean(item.summaryBn.trim()),
    updatedAt: item.updatedAt,
    canEdit: canAuthorEdit(item.status),
  }));

  let mediaBatches: ScholarOsMediaBatchRow[] = [];

  if (viewer && isAdmin) {
    const batches = await listBatches({ id: viewer.user.id, roles: viewer.user.roles });
    mediaBatches = batches.map((batch) => ({
      id: batch.id,
      label: batch.label,
      status: batch.status,
      assetCount: batch.assetCount,
      uploadedCount: batch.uploadedCount,
      updatedAt: batch.updatedAt,
    }));
  }

  return (
    <ScholarOsRepositoryScreen
      initialItems={initialItems}
      isAdmin={isAdmin}
      labels={repositoryLabels(locale)}
      mediaBatches={mediaBatches}
    />
  );
}
