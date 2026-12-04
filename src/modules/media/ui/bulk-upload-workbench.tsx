"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { Locale } from "@/src/modules/experience/i18n/locale";
import { MEDIA_ASSET_KINDS } from "@/src/modules/media/domain/media-types";
import type { MediaAsset, MediaAssetKind, MediaBatch, MediaUploadTicket } from "@/src/modules/media/domain/media-types";
import {
  mediaAssetKindLabel,
  mediaAssetStatusLabel,
  mediaBatchStatusLabel,
} from "@/src/modules/media/ui/media-status-labels";

/** The resolved copy the ingestion workbench renders. Built by the server page. */
export type BulkUploadWorkbenchLabels = {
  noticeNoStorage: string;
  failedFiles: string;
  errorCreateBatch: string;
  errorMapping: string;
  errorUpdateBatch: string;
  errorUploadUrl: string;
  noticeNoStorageFile: string;
  errorUploadFile: string;
  errorVerifyFile: string;
  selectTitle: string;
  selectLead: string;
  fieldFiles: string;
  browse: string;
  noFiles: string;
  creatingBatch: string;
  createBatch: string;
  mappingTitle: string;
  mappingLead: string;
  colFileName: string;
  colKind: string;
  colTags: string;
  colSize: string;
  colStatus: string;
  colAction: string;
  kindFor: string;
  tagsFor: string;
  tagsPlaceholder: string;
  uploadFile: string;
  progressTitle: string;
  batchMeta: string;
  meterVerified: string;
  meterSession: string;
  decisionTitle: string;
  decisionPublishable: string;
  decisionNotReady: string;
  cancel: string;
  confirmDiscard: string;
  discardBatch: string;
  reviewPublish: string;
};

/** The English fallback, so the workbench still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: BulkUploadWorkbenchLabels = {
  noticeNoStorage:
    "Object storage is not configured in this environment, so the files cannot be stored. The batch is recorded and can be discarded, or configure R2 and try again.",
  failedFiles: "These files could not be stored: {files}.",
  errorCreateBatch: "The batch could not be created.",
  errorMapping: "The asset mapping could not be saved.",
  errorUpdateBatch: "The batch could not be updated.",
  errorUploadUrl: "A new upload URL could not be issued.",
  noticeNoStorageFile: "Object storage is not configured, so the file cannot be stored.",
  errorUploadFile: "{filename} could not be uploaded.",
  errorVerifyFile: "{filename} could not be verified.",
  selectTitle: "Select files",
  selectLead:
    "Add the resources to ingest. The declared name, type, and size are recorded; the bytes go straight to object storage, never through the application.",
  fieldFiles: "Files",
  browse: "Browse files",
  noFiles: "No files selected yet.",
  creatingBatch: "Creating batch...",
  createBatch: "Create batch ({count})",
  mappingTitle: "Metadata Mapping",
  mappingLead:
    "Correct an asset's kind or tags. The mapping is saved as you change it, while the batch is a draft.",
  colFileName: "File Name",
  colKind: "Kind",
  colTags: "Tags",
  colSize: "Size",
  colStatus: "Status",
  colAction: "Action",
  kindFor: "Kind for {filename}",
  tagsFor: "Tags for {filename}",
  tagsPlaceholder: "comma, separated",
  uploadFile: "Upload file",
  progressTitle: "Active Progress",
  batchMeta: "{status} · created {date}",
  meterVerified: "Verified",
  meterSession: "Session",
  decisionTitle: "Batch decision",
  decisionPublishable: "Every file is verified. Publish the batch, or discard it.",
  decisionNotReady: "Every file must finish uploading before the batch can be published.",
  cancel: "Cancel",
  confirmDiscard: "Confirm discard",
  discardBatch: "Discard batch",
  reviewPublish: "Review and Publish",
};

type BulkUploadWorkbenchProps = {
  batch?: MediaBatch;
  assets?: MediaAsset[];
  labels?: BulkUploadWorkbenchLabels;
  locale?: Locale;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

type CreateBatchResponse = {
  batch: MediaBatch;
  assets: MediaAsset[];
  uploads: MediaUploadTicket[];
};

type AssetResponse = {
  asset: MediaAsset;
};

type BatchResponse = {
  batch: MediaBatch;
};

/** True when a presigned URL can actually be PUT to from the browser (a real object store). */
function isStorableUpload(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

  return body?.error?.message || fallback;
}

/**
 * The ingestion workbench — the honest reading of the Stitch "Bulk Upload & Ingestion" screen. It
 * creates a media batch with `POST /api/media/batches`, uploads each file straight to object
 * storage through its presigned `PUT` (the bytes never pass through the app, `ADR-003`), confirms
 * each upload with `POST /api/media/assets/[id]/complete`, lets the operator correct the mapping,
 * then publishes or discards the batch. Every figure is counted from the real batch record.
 *
 * The presign endpoint and the object store are the platform's own; when object storage is not
 * configured (the memory driver), the presigned URL is not a real URL, so the workbench records
 * the batch but cannot store the bytes and says so rather than pretending.
 *
 * `labels` is optional: the `/admin` consumer resolves the catalog server-side, but the workbench
 * keeps an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function BulkUploadWorkbench({
  batch: initialBatch,
  assets: initialAssets,
  labels = DEFAULT_LABELS,
  locale = "en",
}: BulkUploadWorkbenchProps) {
  const router = useRouter();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [batch, setBatch] = useState<MediaBatch | undefined>(initialBatch);
  const [assets, setAssets] = useState<MediaAsset[]>(initialAssets ?? []);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const uploadedCount = assets.filter((asset) => asset.status === "uploaded").length;
  const editable = batch?.status === "draft";
  const publishable = editable === true && assets.length > 0 && assets.every((asset) => asset.status === "uploaded");

  async function uploadAll(files: File[], created: CreateBatchResponse) {
    const plan = created.assets.map((asset, index) => ({ asset, file: files[index], ticket: created.uploads[index] }));

    if (!created.uploads.every((ticket) => isStorableUpload(ticket.uploadUrl))) {
      setNotice(labels.noticeNoStorage);
      setProgress({ done: 0, total: created.assets.length });
      return;
    }

    const failures: string[] = [];
    const next = [...created.assets];
    setProgress({ done: 0, total: created.assets.length });

    for (const { asset, file, ticket } of plan) {
      if (!file) {
        continue;
      }

      try {
        const put = await fetch(ticket.uploadUrl, {
          method: "PUT",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "content-disposition": ticket.contentDisposition,
          },
          body: file,
        });

        if (!put.ok) {
          failures.push(asset.filename);
          continue;
        }

        const complete = await fetch(`/api/media/assets/${asset.id}/complete`, {
          method: "POST",
          credentials: "include",
        });

        if (!complete.ok) {
          failures.push(asset.filename);
          continue;
        }

        const body = (await complete.json()) as AssetResponse;
        next[next.findIndex((entry) => entry.id === asset.id)] = body.asset;
        setAssets([...next]);
      } catch {
        failures.push(asset.filename);
      } finally {
        setProgress((current) => ({ done: current.done + 1, total: current.total }));
      }
    }

    if (failures.length > 0) {
      setErrorMessage(labels.failedFiles.replace("{files}", failures.join(", ")));
    }

    router.refresh();
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || selectedFiles.length === 0) {
      return;
    }

    setBusy(true);
    setErrorMessage("");
    setNotice("");

    try {
      const response = await fetch("/api/media/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          files: selectedFiles.map((file) => ({
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
          })),
        }),
      });

      if (!response.ok) {
        setErrorMessage(await readError(response, labels.errorCreateBatch));
        return;
      }

      const created = (await response.json()) as CreateBatchResponse;
      setBatch(created.batch);
      setAssets(created.assets);
      await uploadAll(selectedFiles, created);
    } catch {
      setErrorMessage(labels.errorCreateBatch);
    } finally {
      setBusy(false);
    }
  }

  async function saveMapping(assetId: string, payload: { kind?: MediaAssetKind; tags?: string[] }) {
    setErrorMessage("");

    try {
      const response = await fetch(`/api/media/assets/${assetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        setErrorMessage(await readError(response, labels.errorMapping));
        return;
      }

      const body = (await response.json()) as AssetResponse;
      setAssets((current) => current.map((asset) => (asset.id === body.asset.id ? body.asset : asset)));
    } catch {
      setErrorMessage(labels.errorMapping);
    }
  }

  function handleTagsCommit(asset: MediaAsset, value: string) {
    const tags = value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (tags.join(",") === asset.tags.join(",")) {
      return;
    }

    void saveMapping(asset.id, { tags });
  }

  async function decide(status: "published" | "discarded") {
    if (!batch) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/media/batches/${batch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status, updatedAt: batch.updatedAt }),
      });

      if (!response.ok) {
        setErrorMessage(await readError(response, labels.errorUpdateBatch));
        return;
      }

      const body = (await response.json()) as BatchResponse;
      setBatch(body.batch);
      setConfirmingDiscard(false);
      router.refresh();
    } catch {
      setErrorMessage(labels.errorUpdateBatch);
    } finally {
      setBusy(false);
    }
  }

  function handleRetry(asset: MediaAsset, file?: File) {
    if (!file) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    void (async () => {
      try {
        const response = await fetch(`/api/media/assets/${asset.id}/upload-url`, {
          method: "POST",
          credentials: "include",
        });

        if (!response.ok) {
          setErrorMessage(await readError(response, labels.errorUploadUrl));
          return;
        }

        const body = (await response.json()) as { upload: MediaUploadTicket };

        if (!isStorableUpload(body.upload.uploadUrl)) {
          setNotice(labels.noticeNoStorageFile);
          return;
        }

        const put = await fetch(body.upload.uploadUrl, {
          method: "PUT",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "content-disposition": body.upload.contentDisposition,
          },
          body: file,
        });

        if (!put.ok) {
          setErrorMessage(labels.errorUploadFile.replace("{filename}", asset.filename));
          return;
        }

        const complete = await fetch(`/api/media/assets/${asset.id}/complete`, {
          method: "POST",
          credentials: "include",
        });

        if (!complete.ok) {
          setErrorMessage(await readError(complete, labels.errorVerifyFile.replace("{filename}", asset.filename)));
          return;
        }

        const completeBody = (await complete.json()) as AssetResponse;
        setAssets((current) => current.map((entry) => (entry.id === completeBody.asset.id ? completeBody.asset : entry)));
        router.refresh();
      } catch {
        setErrorMessage(labels.errorUploadFile.replace("{filename}", asset.filename));
      } finally {
        setBusy(false);
      }
    })();
  }

  return (
    <>
      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {notice ? <p className="session-banner">{notice}</p> : null}

      {!batch ? (
        <form className="item-editor form-panel" onSubmit={handleCreate}>
          <div className="form-panel__header">
            <div>
              <h2>{labels.selectTitle}</h2>
              <p>{labels.selectLead}</p>
            </div>
          </div>

          <label className="field field--full">
            <span>{labels.fieldFiles}</span>
            <span className="upload-button">
              {labels.browse}
              <input
                hidden
                multiple
                onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))}
                type="file"
              />
            </span>
          </label>

          {selectedFiles.length === 0 ? (
            <p>{labels.noFiles}</p>
          ) : (
            <ul className="meter-list">
              {selectedFiles.map((file, index) => (
                <li key={`${file.name}-${index}`} className="meter-row">
                  <span className="meter-row__label">{file.name}</span>
                  <span className="meter-row__bar" />
                  <span className="meter-row__value">{formatBytes(file.size)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="verification-actions">
            <button
              className="button button--primary button--large"
              disabled={busy || selectedFiles.length === 0}
              type="submit"
            >
              {busy ? labels.creatingBatch : labels.createBatch.replace("{count}", String(selectedFiles.length))}
            </button>
          </div>
        </form>
      ) : (
        <div className="review-console">
          <div className="console-stack">
            <section className="form-panel">
              <div className="form-panel__header">
                <div>
                  <h2>{labels.mappingTitle}</h2>
                  <p>{labels.mappingLead}</p>
                </div>
              </div>

              <div className="roster-scroll">
                <table className="roster-table">
                  <thead>
                    <tr>
                      <th scope="col">{labels.colFileName}</th>
                      <th scope="col">{labels.colKind}</th>
                      <th scope="col">{labels.colTags}</th>
                      <th scope="col">{labels.colSize}</th>
                      <th scope="col">{labels.colStatus}</th>
                      <th scope="col">{labels.colAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((asset) => (
                      <tr key={asset.id}>
                        <td>
                          <span className="roster-table__name">{asset.filename}</span>
                        </td>
                        <td>
                          <select
                            aria-label={labels.kindFor.replace("{filename}", asset.filename)}
                            disabled={!editable}
                            onChange={(event) => void saveMapping(asset.id, { kind: event.target.value as MediaAssetKind })}
                            value={asset.kind}
                          >
                            {MEDIA_ASSET_KINDS.map((kind) => (
                              <option key={kind} value={kind}>
                                {mediaAssetKindLabel(kind, locale)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            aria-label={labels.tagsFor.replace("{filename}", asset.filename)}
                            defaultValue={asset.tags.join(", ")}
                            disabled={!editable}
                            onBlur={(event) => handleTagsCommit(asset, event.target.value)}
                            placeholder={labels.tagsPlaceholder}
                          />
                        </td>
                        <td className="roster-table__muted">{formatBytes(asset.sizeBytes)}</td>
                        <td>
                          <span className={asset.status === "uploaded" ? "chip chip--accent" : "chip"}>
                            {mediaAssetStatusLabel(asset.status, locale)}
                          </span>
                        </td>
                        <td>
                          {editable && asset.status !== "uploaded" ? (
                            <label className="inline-link">
                              {labels.uploadFile}
                              <input
                                hidden
                                onChange={(event) => handleRetry(asset, event.target.files?.[0])}
                                type="file"
                              />
                            </label>
                          ) : (
                            <span className="roster-table__muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <aside className="review-console__rail">
            <section className="form-panel">
              <div className="form-panel__header">
                <div>
                  <h2>{labels.progressTitle}</h2>
                  <p>
                    {labels.batchMeta
                      .replace("{status}", mediaBatchStatusLabel(batch.status, locale))
                      .replace("{date}", batch.createdAt.slice(0, 10))}
                  </p>
                </div>
              </div>

              <ul className="meter-list">
                <li className="meter-row">
                  <span className="meter-row__label">{labels.meterVerified}</span>
                  <span className="meter-row__bar">
                    <span style={{ width: `${assets.length === 0 ? 0 : (uploadedCount / assets.length) * 100}%` }} />
                  </span>
                  <span className="meter-row__value">
                    {uploadedCount}/{assets.length}
                  </span>
                </li>
                {progress.total > 0 ? (
                  <li className="meter-row">
                    <span className="meter-row__label">{labels.meterSession}</span>
                    <span className="meter-row__bar">
                      <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                    </span>
                    <span className="meter-row__value">
                      {progress.done}/{progress.total}
                    </span>
                  </li>
                ) : null}
              </ul>
            </section>

            {editable ? (
              <section className="form-panel">
                <div className="form-panel__header">
                  <div>
                    <h2>{labels.decisionTitle}</h2>
                    <p>{publishable ? labels.decisionPublishable : labels.decisionNotReady}</p>
                  </div>
                </div>

                {confirmingDiscard ? (
                  <div className="verification-actions">
                    <button
                      className="button button--ghost button--large"
                      disabled={busy}
                      onClick={() => setConfirmingDiscard(false)}
                      type="button"
                    >
                      {labels.cancel}
                    </button>
                    <button
                      className="button button--primary button--large"
                      disabled={busy}
                      onClick={() => void decide("discarded")}
                      type="button"
                    >
                      {labels.confirmDiscard}
                    </button>
                  </div>
                ) : (
                  <div className="verification-actions">
                    <button
                      className="button button--ghost button--large"
                      disabled={busy}
                      onClick={() => setConfirmingDiscard(true)}
                      type="button"
                    >
                      {labels.discardBatch}
                    </button>
                    <button
                      className="button button--primary button--large"
                      disabled={busy || !publishable}
                      onClick={() => void decide("published")}
                      type="button"
                    >
                      {labels.reviewPublish}
                    </button>
                  </div>
                )}
              </section>
            ) : null}
          </aside>
        </div>
      )}
    </>
  );
}
