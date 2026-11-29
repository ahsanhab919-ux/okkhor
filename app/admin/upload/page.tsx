import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { listBatches } from "@/src/modules/media/application/media-service";
import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";
import { mediaBatchStatusLabel } from "@/src/modules/media/ui/media-status-labels";

import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bulk Upload & Ingestion | Okkhor",
  description: "Upload multiple resources and map their metadata before publishing the batch.",
};

/**
 * The `/admin/upload` workbench — the honest reading of the Stitch "Bulk Upload & Ingestion"
 * screen. The Stitch screen's drag-and-drop intake, progress panel, metadata mapping table, and
 * publish/discard footer are all real here: the workbench (`BulkUploadWorkbench`) creates a media
 * batch, uploads the declared files straight to object storage through presigned URLs, verifies
 * them, and publishes or discards the batch through the `media` module (`ADR-001`, `ADR-003`).
 * The register below lists every batch and its counts, all read from the record.
 */
export default async function AdminUploadPage() {
  const viewer = await getCommunityViewer();
  const batches = viewer ? await listBatches(viewer.actor) : [];

  const drafts = batches.filter((batch) => batch.status === "draft");
  const published = batches.filter((batch) => batch.status === "published");
  const fileCount = batches.reduce((total, batch) => total + batch.assetCount, 0);
  const verifiedCount = batches.reduce((total, batch) => total + batch.uploadedCount, 0);

  const figures = [
    { label: "Batches", value: batches.length },
    { label: "Draft", value: drafts.length },
    { label: "Published", value: published.length },
    { label: "Files", value: fileCount },
    { label: "Verified", value: verifiedCount },
  ];

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <p className="eyebrow eyebrow--blue">Administration</p>
          <h1 className="page-hero__title">Bulk Upload &amp; Ingestion</h1>
          <p className="page-hero__lead">
            Upload multiple resources and map their metadata before publishing the batch. Each file is
            recorded, stored through a presigned upload, and verified in object storage before the batch
            can be published.
          </p>
        </div>
        <div className="page-hero__actions">
          <Link className="inline-link" href="/admin/content">
            Content register
          </Link>
          <Link className="inline-link" href="/admin">
            Console
          </Link>
          <span className="page-hero__count">
            <strong>{batches.length}</strong>
            <span>Batches</span>
          </span>
        </div>
      </header>

      <div className="stats-grid">
        {figures.map((figure) => (
          <div key={figure.label} className="stat-card">
            <strong>{figure.value}</strong>
            <span>{figure.label}</span>
          </div>
        ))}
      </div>

      <BulkUploadWorkbench locale="en" />

      <section className="topic-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow--blue">Register</p>
            <h2>Ingestion batches</h2>
          </div>
          <p>{batches.length} batches · {verifiedCount} of {fileCount} files verified</p>
        </div>

        {batches.length === 0 ? (
          <p>No ingestion batches have been created yet.</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Label</th>
                  <th scope="col">Status</th>
                  <th scope="col">Assets</th>
                  <th scope="col">Verified</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td>
                      <Link className="inline-link" href={`/admin/upload/${batch.id}`}>
                        {batch.label}
                      </Link>
                    </td>
                    <td>
                      <span className={batch.status === "published" ? "chip chip--accent" : "chip"}>
                        {mediaBatchStatusLabel(batch.status, "en")}
                      </span>
                    </td>
                    <td className="roster-table__muted">{batch.assetCount}</td>
                    <td className="roster-table__muted">
                      {batch.uploadedCount}/{batch.assetCount}
                    </td>
                    <td className="roster-table__muted">{batch.createdAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
