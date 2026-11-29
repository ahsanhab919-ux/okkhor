import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getBatchDetail } from "@/src/modules/media/application/media-service";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";
import { mediaBatchStatusLabel } from "@/src/modules/media/ui/media-status-labels";

import { getCommunityViewer } from "../../../community-session";

export const dynamic = "force-dynamic";

type AdminUploadDetailPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * One ingestion batch — the workbench resumed for an existing batch. The mapping edits, the
 * per-asset retry, and the publish/discard decision all go through the same `media` use cases as a
 * fresh batch. The `admin` capability is enforced by the route's layout (`ADR-001`).
 */
export default async function AdminUploadDetailPage({ params }: AdminUploadDetailPageProps) {
  const { id } = await params;
  const viewer = await getCommunityViewer();

  if (!viewer) {
    notFound();
  }

  const detail = await getBatchDetail(viewer.actor, id).catch((error: unknown) => {
    if (error instanceof MediaError && error.code === "MEDIA_BATCH_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <div className="page-hero__tags">
            <span className="pill">{mediaBatchStatusLabel(detail.batch.status, "en")}</span>
            <span className="chip">{`Created ${detail.batch.createdAt.slice(0, 10)}`}</span>
          </div>
          <h1 className="page-hero__title">{detail.batch.label}</h1>
          <p className="page-hero__lead">
            Correct the mapping, confirm each upload, then publish the batch or discard it.
          </p>
        </div>
        <div className="page-hero__actions">
          <Link className="inline-link" href="/admin/upload">
            Back to ingestion
          </Link>
        </div>
      </header>

      <BulkUploadWorkbench assets={detail.assets} batch={detail.batch} locale="en" />
    </section>
  );
}
