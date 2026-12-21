"use client";

import { useEffect, useState } from "react";

interface ReferenceAssetItem {
  id: string;
  title: string;
  fileName: string;
  r2ObjectKey: string;
  mimeType: string;
  accessLevel: string;
  downloadCount: number;
}

export function EpisodeMediaExtrasPanel({
  episodes,
}: {
  episodes: { id: string; title: string }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState(episodes[0]?.id ?? "");
  const [previewClipUrl, setPreviewClipUrl] = useState("");
  const [assets, setAssets] = useState<ReferenceAssetItem[]>([]);
  const [assetTitle, setAssetTitle] = useState("");
  const [assetFileName, setAssetFileName] = useState("");
  const [assetKey, setAssetKey] = useState("");
  const [assetAccess, setAssetAccess] = useState<"free" | "members_only">("members_only");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!expanded || !selectedId) return;
    let cancelled = false;
    setStatus(null);
    fetch(`/api/admin/episodes/${encodeURIComponent(selectedId)}/media-extras`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { previewClipUrl?: string; referenceAssets?: ReferenceAssetItem[] } | null) => {
        if (cancelled || !data) return;
        setPreviewClipUrl(data.previewClipUrl ?? "");
        setAssets(data.referenceAssets ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [expanded, selectedId]);

  async function savePreviewClip() {
    if (!selectedId) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/admin/episodes/${encodeURIComponent(selectedId)}/media-extras`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ previewClipUrl: previewClipUrl.trim() || null }),
      });
      setStatus(res.ok ? "Preview clip URL saved." : "Could not save preview clip URL.");
    } finally {
      setBusy(false);
    }
  }

  async function addAsset() {
    if (!selectedId || !assetTitle.trim() || !assetFileName.trim() || !assetKey.trim()) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/admin/episodes/${encodeURIComponent(selectedId)}/media-extras`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addReferenceAsset: {
            title: assetTitle.trim(),
            fileName: assetFileName.trim(),
            r2ObjectKey: assetKey.trim(),
            accessLevel: assetAccess,
          },
        }),
      });
      if (res.ok) {
        setAssetTitle("");
        setAssetFileName("");
        setAssetKey("");
        const refreshed = await fetch(
          `/api/admin/episodes/${encodeURIComponent(selectedId)}/media-extras`,
          { credentials: "include" },
        ).then((r) => (r.ok ? r.json() : null));
        if (refreshed?.referenceAssets) setAssets(refreshed.referenceAssets);
        setStatus("Reference asset attached.");
      } else {
        setStatus("Could not attach reference asset.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeAsset(assetId: string) {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/episodes/${encodeURIComponent(selectedId)}/media-extras?assetId=${encodeURIComponent(assetId)}`,
        { method: "DELETE", credentials: "include" },
      );
      if (res.ok) {
        setAssets((prev) => prev.filter((a) => a.id !== assetId));
        setStatus("Reference asset removed.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (episodes.length === 0) return null;

  return (
    <section className="mt-8 p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline font-bold text-base text-on-surface">
            Preview Clips &amp; Downloadable Reference Assets
          </h2>
          <p className="text-xs text-on-surface-variant">
            Attach a 15–20s Cloudflare Stream hover/swipe preview clip and downloadable R2 reference PDFs/datasets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded-xl bg-surface-container-high border border-outline-variant/30 px-3.5 py-2 text-xs font-bold text-on-surface hover:bg-surface-container-highest"
        >
          {expanded ? "Hide Media Extras" : `Manage Media Extras (${episodes.length})`}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Select episode for media extras"
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface max-w-md w-full"
          >
            {episodes.map((ep) => (
              <option key={ep.id} value={ep.id}>
                {ep.title}
              </option>
            ))}
          </select>

          <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          value={previewClipUrl}
          onChange={(e) => setPreviewClipUrl(e.target.value)}
          placeholder="Cloudflare Stream / R2 15–20s preview clip URL"
          className="flex-1 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void savePreviewClip()}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
        >
          Save Preview Clip
        </button>
      </div>

      <div className="pt-3 border-t border-outline-variant/15 space-y-3">
        <div className="text-xs font-bold text-on-surface">
          Attached Reference Assets ({assets.length})
        </div>
        {assets.length > 0 && (
          <div className="space-y-1.5">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-low border border-outline-variant/15 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-on-surface">{asset.title}</span>{" "}
                  <span className="text-on-surface-variant font-mono text-[11px]">
                    ({asset.fileName} · {asset.accessLevel})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeAsset(asset.id)}
                  className="text-error font-bold text-[11px] hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input
            type="text"
            placeholder="Asset Title (e.g. Paper Summary PDF)"
            value={assetTitle}
            onChange={(e) => setAssetTitle(e.target.value)}
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <input
            type="text"
            placeholder="File Name (e.g. notes.pdf)"
            value={assetFileName}
            onChange={(e) => setAssetFileName(e.target.value)}
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <input
            type="text"
            placeholder="R2 Key (assets/<epId>/<file>)"
            value={assetKey}
            onChange={(e) => setAssetKey(e.target.value)}
            className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
          />
          <div className="flex gap-2">
            <select
              value={assetAccess}
              onChange={(e) => setAssetAccess(e.target.value as "free" | "members_only")}
              aria-label="Asset access level"
              className="flex-1 rounded-xl border border-outline-variant/35 bg-surface-container-low px-2.5 py-2 text-xs text-on-surface"
            >
              <option value="members_only">Members</option>
              <option value="free">Free</option>
            </select>
            <button
              type="button"
              disabled={busy || !assetTitle.trim() || !assetFileName.trim() || !assetKey.trim()}
              onClick={() => void addAsset()}
              className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
            >
              Attach
            </button>
          </div>
        </div>
      </div>

      {status && (
        <p className="text-xs font-medium text-primary" role="status">
          {status}
        </p>
      )}
        </div>
      )}
    </section>
  );
}
