"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import { MEDIA_ASSET_KINDS } from "@/src/modules/media/domain/media-types";
import type { MediaAsset, MediaAssetKind, MediaBatch, MediaUploadTicket } from "@/src/modules/media/domain/media-types";
import {
  MEDIA_ASSET_KIND_LABELS,
  MEDIA_ASSET_STATUS_LABELS,
  MEDIA_BATCH_STATUS_LABELS,
} from "@/src/modules/media/ui/media-status-labels";

type BulkUploadWorkbenchProps = {
  batch?: MediaBatch;
  assets?: MediaAsset[];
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
 */
export function BulkUploadWorkbench({ batch: initialBatch, assets: initialAssets }: BulkUploadWorkbenchProps) {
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
      setNotice(
        "Object storage is not configured in this environment, so the files cannot be stored. The batch is recorded and can be discarded, or configure R2 and try again.",
      );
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
        const put = await fetch(ticket.uploadUrl, { method: "PUT", body: file });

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
      setErrorMessage(`These files could not be stored: ${failures.join(", ")}.`);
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
        setErrorMessage(await readError(response, "The batch could not be created."));
        return;
      }

      const created = (await response.json()) as CreateBatchResponse;
      setBatch(created.batch);
      setAssets(created.assets);
      await uploadAll(selectedFiles, created);
    } catch {
      setErrorMessage("The batch could not be created.");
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
        setErrorMessage(await readError(response, "The asset mapping could not be saved."));
        return;
      }

      const body = (await response.json()) as AssetResponse;
      setAssets((current) => current.map((asset) => (asset.id === body.asset.id ? body.asset : asset)));
    } catch {
      setErrorMessage("The asset mapping could not be saved.");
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
        setErrorMessage(await readError(response, "The batch could not be updated."));
        return;
      }

      const body = (await response.json()) as BatchResponse;
      setBatch(body.batch);
      setConfirmingDiscard(false);
      router.refresh();
    } catch {
      setErrorMessage("The batch could not be updated.");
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
          setErrorMessage(await readError(response, "A new upload URL could not be issued."));
          return;
        }

        const body = (await response.json()) as { upload: MediaUploadTicket };

        if (!isStorableUpload(body.upload.uploadUrl)) {
          setNotice("Object storage is not configured, so the file cannot be stored.");
          return;
        }

        const put = await fetch(body.upload.uploadUrl, { method: "PUT", body: file });

        if (!put.ok) {
          setErrorMessage(`${asset.filename} could not be uploaded.`);
          return;
        }

        const complete = await fetch(`/api/media/assets/${asset.id}/complete`, {
          method: "POST",
          credentials: "include",
        });

        if (!complete.ok) {
          setErrorMessage(await readError(complete, `${asset.filename} could not be verified.`));
          return;
        }

        const completeBody = (await complete.json()) as AssetResponse;
        setAssets((current) => current.map((entry) => (entry.id === completeBody.asset.id ? completeBody.asset : entry)));
        router.refresh();
      } catch {
        setErrorMessage(`${asset.filename} could not be uploaded.`);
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
              <h2>Select files</h2>
              <p>
                Add the resources to ingest. The declared name, type, and size are recorded; the bytes go
                straight to object storage, never through the application.
              </p>
            </div>
          </div>

          <label className="field field--full">
            <span>Files</span>
            <span className="upload-button">
              Browse files
              <input
                hidden
                multiple
                onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))}
                type="file"
              />
            </span>
          </label>

          {selectedFiles.length === 0 ? (
            <p>No files selected yet.</p>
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
              {busy ? "Creating batch..." : `Create batch (${selectedFiles.length})`}
            </button>
          </div>
        </form>
      ) : (
        <div className="review-console">
          <div className="console-stack">
            <section className="form-panel">
              <div className="form-panel__header">
                <div>
                  <h2>Metadata Mapping</h2>
                  <p>
                    Correct an asset&apos;s kind or tags. The mapping is saved as you change it, while the
                    batch is a draft.
                  </p>
                </div>
              </div>

              <div className="roster-scroll">
                <table className="roster-table">
                  <thead>
                    <tr>
                      <th scope="col">File Name</th>
                      <th scope="col">Kind</th>
                      <th scope="col">Tags</th>
                      <th scope="col">Size</th>
                      <th scope="col">Status</th>
                      <th scope="col">Action</th>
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
                            aria-label={`Kind for ${asset.filename}`}
                            disabled={!editable}
                            onChange={(event) => void saveMapping(asset.id, { kind: event.target.value as MediaAssetKind })}
                            value={asset.kind}
                          >
                            {MEDIA_ASSET_KINDS.map((kind) => (
                              <option key={kind} value={kind}>
                                {MEDIA_ASSET_KIND_LABELS[kind]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            aria-label={`Tags for ${asset.filename}`}
                            defaultValue={asset.tags.join(", ")}
                            disabled={!editable}
                            onBlur={(event) => handleTagsCommit(asset, event.target.value)}
                            placeholder="comma, separated"
                          />
                        </td>
                        <td className="roster-table__muted">{formatBytes(asset.sizeBytes)}</td>
                        <td>
                          <span className={asset.status === "uploaded" ? "chip chip--accent" : "chip"}>
                            {MEDIA_ASSET_STATUS_LABELS[asset.status]}
                          </span>
                        </td>
                        <td>
                          {editable && asset.status !== "uploaded" ? (
                            <label className="inline-link">
                              Upload file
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
                  <h2>Active Progress</h2>
                  <p>
                    {MEDIA_BATCH_STATUS_LABELS[batch.status]} · created {batch.createdAt.slice(0, 10)}
                  </p>
                </div>
              </div>

              <ul className="meter-list">
                <li className="meter-row">
                  <span className="meter-row__label">Verified</span>
                  <span className="meter-row__bar">
                    <span style={{ width: `${assets.length === 0 ? 0 : (uploadedCount / assets.length) * 100}%` }} />
                  </span>
                  <span className="meter-row__value">
                    {uploadedCount}/{assets.length}
                  </span>
                </li>
                {progress.total > 0 ? (
                  <li className="meter-row">
                    <span className="meter-row__label">Session</span>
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
                    <h2>Batch decision</h2>
                    <p>
                      {publishable
                        ? "Every file is verified. Publish the batch, or discard it."
                        : "Every file must finish uploading before the batch can be published."}
                    </p>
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
                      Cancel
                    </button>
                    <button
                      className="button button--primary button--large"
                      disabled={busy}
                      onClick={() => void decide("discarded")}
                      type="button"
                    >
                      Confirm discard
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
                      Discard batch
                    </button>
                    <button
                      className="button button--primary button--large"
                      disabled={busy || !publishable}
                      onClick={() => void decide("published")}
                      type="button"
                    >
                      Review and Publish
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
