"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useScholarOsChrome } from "./scholar-os-chrome";
import type { ScholarOsCreatorStudioLabels, ScholarOsCreatorStudioVisibility } from "./types";

/**
 * The okhor-new `ContentCreatorStudioScreen`, ported to the Scholar OS shell. The class strings and
 * mock content are kept verbatim so the screen renders identically; what changes is the plumbing:
 *
 * - copy arrives as plain-string props resolved server-side at the composition root (`ADR-002`),
 *   rather than being read from the prototype's in-file literals;
 * - the shell is supplied by `app/(okhor)/scholar-os/layout.tsx`, so the screen renders its body only
 *   (the okhor-new screen wrapped itself in `<ScholarOsShell … />` with per-screen sidebar overrides
 *   that already match the ported shell's global identity, so nothing is lost by dropping them);
 * - `AppContext.navigate('repository')` becomes a `next/navigation` push onto the existing
 *   `/scholar-os/repository` route, and `AppContext.showToast` becomes the shell's chrome context;
 * - `publishCreatorResearch` (a prototype in-memory action) is deferred — see
 *   `docs/architecture/scholar-os-creator-studio-slice.md` §4.1 — so publishing validates the title
 *   and routes to the repository without persisting yet.
 */

/** Archive visibility choices supported by `POST /api/content/items` (`submitted` vs `draft`). */
const VISIBILITY_OPTIONS: readonly { value: ScholarOsCreatorStudioVisibility; icon: string }[] = [
  { value: "Public", icon: "public" },
  { value: "Private", icon: "lock" },
];

const PREVIEW_COVER_SRC = "/images/scholar-os-cover.webp";

/** True when a presigned URL can actually be PUT to from the browser (a real object store). */
function isStorableUpload(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function formatFileSize(bytes: number): string {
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

/**
 * Uploads one source file through the author-scoped media pipeline: create a batch, PUT the bytes
 * straight to object storage through the presigned URL (never through the app, `ADR-003`), then
 * confirm the object landed. Returns the verified asset id, or the reason it could not be stored.
 */
async function uploadNativeSource(
  file: File,
): Promise<{ ok: true; assetId: string } | { ok: false; reason: "storage" | "upload" }> {
  const created = await fetch("/api/media/batches", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      files: [
        {
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        },
      ],
    }),
  });

  if (!created.ok) {
    return { ok: false, reason: "upload" };
  }

  const body = (await created.json()) as {
    assets?: { id: string }[];
    uploads?: { uploadUrl: string; contentDisposition: string }[];
  };
  const asset = body.assets?.[0];
  const ticket = body.uploads?.[0];

  if (!asset || !ticket) {
    return { ok: false, reason: "upload" };
  }

  if (!isStorableUpload(ticket.uploadUrl)) {
    return { ok: false, reason: "storage" };
  }

  const put = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: {
      "content-type": file.type || "application/octet-stream",
      "content-disposition": ticket.contentDisposition,
    },
    body: file,
  });

  if (!put.ok) {
    return { ok: false, reason: "upload" };
  }

  const complete = await fetch(`/api/media/assets/${asset.id}/complete`, {
    method: "POST",
    credentials: "include",
  });

  if (!complete.ok) {
    return { ok: false, reason: "upload" };
  }

  return { ok: true, assetId: asset.id };
}

export function ScholarOsCreatorStudioScreen({
  labels,
  viewerName,
}: {
  labels: ScholarOsCreatorStudioLabels;
  viewerName: string;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();

  const [mediaSource, setMediaSource] = useState<"native" | "youtube">("youtube");
  const [youtubeUrl, setYoutubeUrl] = useState<string>("");
  const [nativeFile, setNativeFile] = useState<File | null>(null);

  const [englishTitle, setEnglishTitle] = useState<string>("");
  const [banglaSummary, setBanglaSummary] = useState<string>("");
  const [abstractText, setAbstractText] = useState<string>("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState<string>("");
  const [addingTag, setAddingTag] = useState<boolean>(false);

  const [visibility, setVisibility] = useState<ScholarOsCreatorStudioVisibility>("Public");
  const [publishing, setPublishing] = useState<boolean>(false);

  const fillTemplate = (template: string, values: Record<string, string | number>) =>
    template.replace(/\{(\w+)\}/g, (match, key: string) =>
      key in values ? String(values[key]) : match,
    );

  const handleAddTag = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = tagInput.trim();

    if (!trimmed) {
      return;
    }

    if (!tags.includes(trimmed)) {
      setTags((prev) => [...prev, trimmed]);
    }

    setTagInput("");
    setAddingTag(false);
  };

  const handleRemoveTag = (tag: string) => {
    setTags((prev) => prev.filter((item) => item !== tag));
  };

  const handleDiscard = () => {
    setEnglishTitle("");
    setBanglaSummary("");
    setAbstractText("");
    setYoutubeUrl("");
    setNativeFile(null);
    setTags([]);
    showToast(labels.toast.discarded, "info");
    router.push("/scholar-os/repository");
  };

  const handleNativeFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;

    setNativeFile(file);
    // Allow re-selecting the same file after a removal.
    event.target.value = "";
  };

  const handlePublish = async () => {
    const trimmedTitle = englishTitle.trim();

    if (!trimmedTitle) {
      showToast(labels.toast.missingTitle, "warning");
      return;
    }

    const trimmedAbstract = abstractText.trim() || trimmedTitle;
    const trimmedBanglaSummary = banglaSummary.trim();
    const trimmedSourceUrl = mediaSource === "youtube" ? youtubeUrl.trim() : "";
    const nativeToUpload = mediaSource === "native" ? nativeFile : null;

    setPublishing(true);

    try {
      let attachedAssetId: string | undefined;

      if (nativeToUpload) {
        const uploaded = await uploadNativeSource(nativeToUpload);

        if (!uploaded.ok) {
          showToast(
            uploaded.reason === "storage"
              ? labels.toast.storageUnavailable
              : fillTemplate(labels.toast.uploadFailedTemplate, { name: nativeToUpload.name }),
            "warning",
          );
          return;
        }

        attachedAssetId = uploaded.assetId;
      }

      const response = await fetch("/api/content/items", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          abstract: trimmedAbstract,
          ...(trimmedBanglaSummary ? { summaryBn: trimmedBanglaSummary } : {}),
          tags,
          ...(trimmedSourceUrl ? { sourceUrl: trimmedSourceUrl } : {}),
          ...(attachedAssetId
            ? { paperPdfAssetId: attachedAssetId, paperPdfRedistributionAllowed: true }
            : {}),
          status: visibility === "Private" ? "draft" : "submitted",
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        showToast(payload.error?.message || labels.toast.publishFailed, "warning");
        return;
      }

      showToast(fillTemplate(labels.toast.publishedTemplate, { title: trimmedTitle }), "success");
      router.push("/scholar-os/repository");
    } catch {
      showToast(labels.toast.publishFailed, "warning");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
              <span className="material-symbols-outlined text-sm">lock</span>
              {labels.secureVault}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              {labels.encryption}
            </span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{labels.lead}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleDiscard}
            disabled={publishing}
            className="px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface-variant hover:text-on-surface disabled:opacity-50 transition-colors"
          >
            {labels.discard}
          </button>
          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={publishing}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-lg shadow-primary/20 hover:opacity-95 active:scale-[0.98] disabled:opacity-60 transition-all flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">publish</span>
            <span>{publishing ? labels.publishing : labels.publish}</span>
          </button>
        </div>
      </div>

      {/* 12-Col Studio Bento Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 8 Columns */}
        <div className="xl:col-span-8 flex flex-col gap-6">
          {/* Core Media Asset */}
          <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-headline font-bold text-base text-on-surface">
                  {labels.media.title}
                </h2>
                <p className="text-xs text-on-surface-variant">{labels.media.lead}</p>
              </div>
              <div className="inline-flex p-1 rounded-xl bg-surface-container-high border border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setMediaSource("native")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    mediaSource === "native"
                      ? "bg-primary text-on-primary-container"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {labels.media.native}
                </button>
                <button
                  type="button"
                  onClick={() => setMediaSource("youtube")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    mediaSource === "youtube"
                      ? "bg-primary text-on-primary-container"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {labels.media.youtube}
                </button>
              </div>
            </div>

            {mediaSource === "native" ? (
              <div>
                <label className="block border-2 border-dashed border-outline-variant/35 rounded-2xl p-6 sm:p-8 text-center bg-surface-container-lowest/40 cursor-pointer hover:border-primary/50 transition-colors">
                  <input
                    type="file"
                    className="hidden"
                    onChange={handleNativeFileChange}
                    accept="video/*,application/pdf,.doc,.docx,.csv,.zip,image/*"
                  />
                  <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary mx-auto mb-3 flex items-center justify-center">
                    <span className="material-symbols-outlined text-2xl">upload_file</span>
                  </div>
                  <div className="font-headline font-bold text-sm text-on-surface">
                    {labels.media.dropTitle}
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1 max-w-md mx-auto leading-relaxed">
                    {labels.media.dropHint}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-on-primary-container text-xs font-bold">
                    <span className="material-symbols-outlined text-sm">folder_open</span>
                    {nativeFile ? labels.media.changeFile : labels.media.chooseFile}
                  </span>
                </label>

                {nativeFile ? (
                  <div className="mt-3 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-lg">draft</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface truncate">
                          {nativeFile.name}
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          {formatFileSize(nativeFile.size)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNativeFile(null)}
                      aria-label={fillTemplate(labels.assets.removeFileTemplate, {
                        name: nativeFile.name,
                      })}
                      className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  {labels.media.youtubeLabel}
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined text-lg text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2">
                    link
                  </span>
                  <input
                    type="url"
                    value={youtubeUrl}
                    onChange={(event) => setYoutubeUrl(event.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full pl-11 pr-4 py-3 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Bilingual Research Metadata */}
          <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-base text-on-surface">
                {labels.metadata.title}
              </h2>
              <span className="text-[11px] font-bold text-primary uppercase tracking-wider">
                {labels.metadata.badge}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                {labels.metadata.englishTitle}
              </label>
              <input
                type="text"
                value={englishTitle}
                onChange={(event) => setEnglishTitle(event.target.value)}
                placeholder="Enter research paper or lecture title..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                {labels.metadata.abstract}
              </label>
              <textarea
                rows={4}
                value={abstractText}
                onChange={(event) => setAbstractText(event.target.value)}
                placeholder="Summarize core findings, citations, and dataset methodology..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-bold text-on-surface-variant font-bangla">
                  বাংলা সারসংক্ষেপ (Bangla Summary — optional)
                </label>
                <span className="text-[11px] text-on-surface-variant">
                  Leave blank to auto-generate on submit
                </span>
              </div>
              <textarea
                rows={3}
                value={banglaSummary}
                onChange={(event) => setBanglaSummary(event.target.value)}
                placeholder="ঐচ্ছিক — বাংলা সারসংক্ষেপ লিখুন অথবা খালি রেখে দিলে স্বয়ংক্রিয়ভাবে তৈরি হবে..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm font-bangla text-on-surface placeholder:text-outline focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-2">
                {labels.metadata.tags}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-primary/15 text-primary text-xs font-semibold border border-primary/25"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={fillTemplate(labels.metadata.removeTagTemplate, { tag })}
                      className="hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-sm leading-none">close</span>
                    </button>
                  </span>
                ))}

                {addingTag ? (
                  <form onSubmit={handleAddTag} className="inline-flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={tagInput}
                      onChange={(event) => setTagInput(event.target.value)}
                      placeholder="Tag name..."
                      className="w-32 px-2.5 py-1 rounded-lg bg-surface-container-high border border-primary text-xs text-on-surface focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-primary text-on-primary-container text-xs font-bold"
                    >
                      {labels.metadata.addTagConfirm}
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingTag(true)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-container-high border border-dashed border-outline-variant/40 text-xs font-semibold text-on-surface-variant hover:text-primary hover:border-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-sm">add</span>
                    <span>{labels.metadata.addTag}</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Media & Supplementary Files Guidance */}
          <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-headline font-bold text-base text-on-surface">
                  {labels.assets.title}
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  Upload a source PDF, video, or dataset directly — the bytes go straight to
                  encrypted Cloudflare R2 storage and attach to this item when you submit. A public
                  stream URL above publishes a playable reference immediately.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-surface-container-high text-[11px] font-bold text-on-surface-variant shrink-0">
                R2 Pipeline
              </span>
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Visibility, Distribution Policy, Live Preview */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {/* Distribution & Open Access Policy */}
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-base text-on-surface">
                {labels.pricing.title}
              </h2>
              <span className="material-symbols-outlined text-tertiary">monetization_on</span>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {labels.preview.openAccess}
              </div>
              <p className="text-xs text-on-surface-variant mt-1">
                Archive submissions publish as Open Access monographs. Institutional licensing and
                royalty settlements are tracked in the BDT Revenue &amp; Wallet ledger.
              </p>
            </div>
          </section>

          {/* Visibility & Access */}
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-3">
            <h2 className="font-headline font-bold text-base text-on-surface">
              {labels.visibility.title}
            </h2>
            {VISIBILITY_OPTIONS.map((opt) => {
              const active = visibility === opt.value;
              const copy = labels.visibility.options[opt.value];

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setVisibility(opt.value)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                    active
                      ? "bg-primary/10 border-primary/50"
                      : "bg-surface-container-high/50 border-outline-variant/20 hover:border-outline-variant/40"
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-lg mt-0.5 ${
                      active ? "text-primary" : "text-on-surface-variant"
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-on-surface">{copy.title}</div>
                    <div className="text-[11px] text-on-surface-variant mt-0.5">{copy.desc}</div>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 ${
                      active ? "border-primary bg-primary" : "border-outline-variant"
                    }`}
                  />
                </button>
              );
            })}
          </section>

          {/* Live Repository Preview Card */}
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                {labels.preview.title}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/15 text-primary uppercase">
                {labels.visibility.labels[visibility]}
              </span>
            </div>
            <div className="rounded-xl overflow-hidden border border-outline-variant/20 bg-surface-container-lowest">
              <div className="relative h-32">
                <Image
                  src={PREVIEW_COVER_SRC}
                  alt="Research Preview Cover"
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 460px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-black/60 text-white backdrop-blur-sm">
                    {mediaSource === "native"
                      ? labels.preview.nativeBadge
                      : labels.preview.streamBadge}
                  </span>
                  <span className="text-xs font-extrabold text-amber-300">
                    {labels.preview.openAccess}
                  </span>
                </div>
              </div>
              <div className="p-3.5">
                <div className="font-headline font-bold text-sm text-on-surface line-clamp-2">
                  {englishTitle.trim() || labels.preview.untitled}
                </div>
                {banglaSummary.trim() && (
                  <div className="font-bangla text-xs text-primary mt-1 line-clamp-2">
                    {banglaSummary}
                  </div>
                )}
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-outline-variant/15 text-[11px] text-on-surface-variant">
                  <span>{viewerName}</span>
                  <span>
                    {youtubeUrl.trim() ? "Linked Stream" : "Manuscript Only"}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
