import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getBatchDetail } from "@/src/modules/media/application/media-service";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";
import { mediaBatchStatusLabel } from "@/src/modules/media/ui/media-status-labels";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleUploadDetailPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * The viewer and the batch read are shared by the page and `generateMetadata` in one request;
 * React's `cache` dedupes both lookups so the page still performs one session read and one batch
 * read.
 */
const loadViewer = cache(getSettingsViewer);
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

  if (!viewer || !hasScope(viewer.claims, "media-manager")) {
    redirect("/auth");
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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
              {mediaBatchStatusLabel(detail.batch.status, "en")}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container border border-outline-variant/25 text-on-surface-variant text-[11px] font-semibold">
              {`Created ${detail.batch.createdAt.slice(0, 10)}`}
            </span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1.5">
            {detail.batch.label}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Correct the mapping, confirm each upload, then publish the batch or discard it.
          </p>
        </div>
        <Link
          href="/admin-console/upload"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Back to ingestion
        </Link>
      </div>

      <BulkUploadWorkbench assets={detail.assets} batch={detail.batch} locale="en" />
    </>
  );
}
