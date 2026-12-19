import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
import { hasScope, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { getBatchDetail } from "@/src/modules/media/application/media-service";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";
import { mediaBatchStatusLabel } from "@/src/modules/media/ui/media-status-labels";

import { getStaffViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleUploadDetailPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * The viewer and the batch read are shared by the page and `generateMetadata` in one request;
 * React's `cache` dedupes both lookups so the page still performs one session read and one batch
 * read.
 */
const loadViewer = cache(getStaffViewer);
const loadBatchDetail = cache(getBatchDetail);

export async function generateMetadata({
  params,
}: AdminConsoleUploadDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer || !hasScope(viewer.claims, "media-manager")) {
    return { title: "Admin Console · Okkhor" };
  }

  try {
    const detail = await loadBatchDetail(
      { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
      id,
    );
    return { title: `${detail.batch.label} · Admin Console` };
  } catch {
    return { title: "Admin Console · Okkhor" };
  }
}

/**
 * The console's ingestion-batch detail (`/admin-console/upload/[id]`), the surviving-console port of
 * the retired `/admin/upload/[id]`. It resumes the `BulkUploadWorkbench` for an existing batch,
 * inside the `okhor-new` Admin Console shell.
 */
export default async function AdminConsoleUploadDetailPage({
  params,
}: AdminConsoleUploadDetailPageProps) {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer) {
    redirect(`/auth/admin?next=${encodeURIComponent(`/admin-console/upload/${id}`)}`);
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  if (!hasScope(viewer.claims, "media-manager")) {
    redirect("/admin-console");
  }

  const detail = await loadBatchDetail(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    id,
  ).catch(
    (error: unknown) => {
      if (error instanceof MediaError && error.code === "MEDIA_BATCH_NOT_FOUND") {
        notFound();
      }

      throw error;
    },
  );

  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow={mediaBatchStatusLabel(detail.batch.status, "en")}
        title={detail.batch.label}
        lead="Correct the mapping, confirm each upload, then publish the batch or discard it."
        actions={
          <>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container border border-outline-variant/25 text-on-surface-variant text-[11px] font-semibold">
              {`Created ${detail.batch.createdAt.slice(0, 10)}`}
            </span>
            <SecondaryAction href="/admin-console/upload">Back to ingestion</SecondaryAction>
          </>
        }
      />

      <BulkUploadWorkbench assets={detail.assets} batch={detail.batch} locale="en" />
    </>
  );
}
