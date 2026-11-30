"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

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

/** One downloadable asset row (okhor-new `DownloadableAttachment`). */
type DownloadableAttachment = {
  id: string;
  filename: string;
  size: string;
  paid: boolean;
  priceLabel: string;
};

/** The two seed rows the prototype ships, unchanged. */
const INITIAL_ATTACHMENTS: DownloadableAttachment[] = [
  {
    id: "att-1",
    filename: "Main_Paper_Final.pdf",
    size: "6.4 MB",
    paid: true,
    priceLabel: "$25.00",
  },
  {
    id: "att-2",
    filename: "Simulation_Data_Set.csv",
    size: "18.2 MB",
    paid: false,
    priceLabel: "Free",
  },
];

/** The three archive-visibility choices, in the prototype's order (`VaultPermissionLevel`). */
const VISIBILITY_OPTIONS: readonly { value: ScholarOsCreatorStudioVisibility; icon: string }[] = [
  { value: "Public", icon: "public" },
  { value: "Subscriber", icon: "apartment" },
  { value: "Private", icon: "lock" },
];

/**
 * The preview card's cover. okhor-new pointed `SmartImage` at a Vite-local asset
 * (`IMAGES.quantum`) that does not exist in this repo, so the port requests an illustrative cover
 * from the IDE image endpoint instead, keeping the card's proportions and overlay.
 */
const PREVIEW_COVER_SRC = "/images/scholar-os-cover.jpg";

export function ScholarOsCreatorStudioScreen({
  labels,
  viewerName,
}: {
  labels: ScholarOsCreatorStudioLabels;
  viewerName: string;
}) {
  const router = useRouter();
  const { showToast } = useScholarOsChrome();

  const [mediaSource, setMediaSource] = useState<"native" | "youtube">("native");
  const [selectedFileName, setSelectedFileName] = useState<string>(
    "Quantum_Entanglement_Lecture_4K.mp4",
  );
  const [youtubeUrl, setYoutubeUrl] = useState<string>("");

  const [englishTitle, setEnglishTitle] = useState<string>(
    "Quantum Phonetics & Historical Bengali Script Reconstruction",
  );
  const [banglaTitle, setBanglaTitle] = useState<string>(
    "কোয়ান্টাম ধ্বনিতত্ত্ব ও প্রাচীন বাংলা লিপির পুনর্গঠন",
  );
  const [abstractText, setAbstractText] = useState<string>(
    "A multidisciplinary monograph combining multispectral palm-leaf imaging with neural acoustic models to reconstruct early medieval Eastern Nagari vowel shifts.",
  );
  const [tags, setTags] = useState<string[]>(["Quantum Computing", "Linguistics", "Peer Reviewed"]);
  const [tagInput, setTagInput] = useState<string>("");
  const [addingTag, setAddingTag] = useState<boolean>(false);

  const [attachments, setAttachments] = useState<DownloadableAttachment[]>(INITIAL_ATTACHMENTS);
  const [addingAttachment, setAddingAttachment] = useState<boolean>(false);
  const [newAttachmentName, setNewAttachmentName] = useState<string>("");
  const [newAttachmentPaid, setNewAttachmentPaid] = useState<boolean>(false);

  const [paidDownloads, setPaidDownloads] = useState<boolean>(true);
  const [priceUsd, setPriceUsd] = useState<number>(25);
  const [visibility, setVisibility] = useState<ScholarOsCreatorStudioVisibility>("Public");
  const [publishing, setPublishing] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const estimatedCreatorNet = paidDownloads ? (priceUsd * 0.85).toFixed(2) : "0.00";

  const fillTemplate = (template: string, values: Record<string, string | number>) =>
    template.replace(/\{(\w+)\}/g, (match, key: string) =>
      key in values ? String(values[key]) : match,
    );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (file) {
      setSelectedFileName(file.name);
      showToast(fillTemplate(labels.toast.fileAttachedTemplate, { name: file.name }), "info");
    }
  };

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

  const handleAddAttachment = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newAttachmentName.trim();

    if (!trimmed) {
      return;
    }

    setAttachments((prev) => [
      ...prev,
      {
        id: `att-${Date.now()}`,
        filename: trimmed,
        size: "4.1 MB",
        paid: newAttachmentPaid,
        priceLabel: newAttachmentPaid ? `$${priceUsd.toFixed(2)}` : labels.assets.free,
      },
    ]);
    setNewAttachmentName("");
    setNewAttachmentPaid(false);
    setAddingAttachment(false);
    showToast(fillTemplate(labels.toast.attachmentAddedTemplate, { name: trimmed }), "success");
  };

  const handleDiscard = () => {
    setEnglishTitle("");
    setBanglaTitle("");
    setAbstractText("");
    showToast(labels.toast.discarded, "info");
    router.push("/scholar-os/repository");
  };

  const handlePublish = async () => {
    const trimmedTitle = englishTitle.trim();

    if (!trimmedTitle) {
      showToast(labels.toast.missingTitle, "warning");
      return;
    }

    const trimmedAbstract = abstractText.trim() || trimmedTitle;
    const trimmedBangla = banglaTitle.trim();
    const trimmedSourceUrl = mediaSource === "youtube" ? youtubeUrl.trim() : "";

    setPublishing(true);

    try {
      const response = await fetch("/api/content/items", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          abstract: trimmedAbstract,
          ...(trimmedBangla ? { summaryBn: trimmedBangla } : {}),
          tags,
          ...(trimmedSourceUrl ? { sourceUrl: trimmedSourceUrl } : {}),
          status: visibility === "Private" ? "draft" : "submitted",
        }),
      });

      if (!response.ok) {
        showToast(labels.toast.publishFailed, "warning");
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
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 text-[11px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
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
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-outline-variant/35 hover:border-primary/60 rounded-2xl p-6 sm:p-8 text-center cursor-pointer bg-surface-container-lowest/40 transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,audio/*,.pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary mx-auto mb-3 flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl">cloud_upload</span>
                </div>
                <div className="font-headline font-bold text-sm text-on-surface">
                  {labels.media.dropTitle}
                </div>
                <p className="text-xs text-on-surface-variant mt-1">{labels.media.dropHint}</p>
                {selectedFileName && (
                  <div className="inline-flex items-center gap-2 mt-4 px-3.5 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold">
                    <span className="material-symbols-outlined text-base">check_circle</span>
                    <span>{selectedFileName}</span>
                  </div>
                )}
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                <label className="block text-xs font-bold text-on-surface-variant mb-1.5 font-bangla">
                  {labels.metadata.banglaTitle}
                </label>
                <input
                  type="text"
                  value={banglaTitle}
                  onChange={(event) => setBanglaTitle(event.target.value)}
                  placeholder="বাংলা শিরোনাম লিখুন..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm font-bangla text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                />
              </div>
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

          {/* Downloadable Research Assets */}
          <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-headline font-bold text-base text-on-surface">
                  {labels.assets.title}
                </h2>
                <p className="text-xs text-on-surface-variant">{labels.assets.lead}</p>
              </div>
              <button
                type="button"
                onClick={() => setAddingAttachment((value) => !value)}
                className="px-3 py-1.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-primary hover:bg-primary/10 transition-colors flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-base">attach_file</span>
                <span>{labels.assets.addFile}</span>
              </button>
            </div>

            {addingAttachment && (
              <form
                onSubmit={handleAddAttachment}
                className="mb-4 p-3.5 rounded-xl bg-surface-container-high/80 border border-primary/25 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <input
                  type="text"
                  value={newAttachmentName}
                  onChange={(event) => setNewAttachmentName(event.target.value)}
                  placeholder="e.g., Appendix_B_Codebook.zip"
                  className="flex-1 px-3 py-2 rounded-lg bg-surface border border-outline-variant/25 text-xs text-on-surface focus:outline-none focus:border-primary"
                />
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface-variant px-2">
                  <input
                    type="checkbox"
                    checked={newAttachmentPaid}
                    onChange={(event) => setNewAttachmentPaid(event.target.checked)}
                    className="accent-primary"
                  />
                  {labels.assets.paidBundleItem}
                </label>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-primary text-on-primary-container text-xs font-bold"
                >
                  {labels.assets.attach}
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-container-high/60 border border-outline-variant/15"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-lg">
                        {att.filename.endsWith(".csv") ? "table_chart" : "picture_as_pdf"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-on-surface truncate">
                        {att.filename}
                      </div>
                      <div className="text-[11px] text-on-surface-variant">{att.size}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                        att.paid
                          ? "bg-tertiary/15 text-tertiary"
                          : "bg-emerald-500/15 text-emerald-400"
                      }`}
                    >
                      {att.paid
                        ? fillTemplate(labels.assets.paidLabelTemplate, { price: att.priceLabel })
                        : labels.assets.free}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      aria-label={fillTemplate(labels.assets.removeFileTemplate, {
                        name: att.filename,
                      })}
                      className="p-1 text-on-surface-variant hover:text-error"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Monetization, Visibility, Live Preview */}
        <div className="xl:col-span-4 flex flex-col gap-6">
          {/* Pricing & Monetization */}
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-base text-on-surface">
                {labels.pricing.title}
              </h2>
              <span className="material-symbols-outlined text-tertiary">monetization_on</span>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-high/60 border border-outline-variant/15">
              <div>
                <div className="text-sm font-bold text-on-surface">{labels.pricing.allowPaid}</div>
                <div className="text-[11px] text-on-surface-variant">{labels.pricing.hint}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={paidDownloads}
                onClick={() => setPaidDownloads((value) => !value)}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  paidDownloads ? "bg-primary" : "bg-outline-variant/50"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-surface shadow transition-transform ${
                    paidDownloads ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {paidDownloads && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                    {labels.pricing.priceLabel}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-on-surface-variant">
                      $
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      value={priceUsd}
                      onChange={(event) =>
                        setPriceUsd(Math.max(1, Number(event.target.value) || 0))
                      }
                      className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-sm font-bold text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      {labels.pricing.creatorNet}
                    </div>
                    <div className="text-xs text-on-surface-variant">{labels.pricing.perLicense}</div>
                  </div>
                  <div className="font-headline text-xl font-extrabold text-emerald-400">
                    ${estimatedCreatorNet}
                  </div>
                </div>
              </div>
            )}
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={PREVIEW_COVER_SRC}
                  alt="Research Preview Cover"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-black/60 text-white backdrop-blur-sm">
                    {mediaSource === "native"
                      ? labels.preview.nativeBadge
                      : labels.preview.streamBadge}
                  </span>
                  <span className="text-xs font-extrabold text-amber-300">
                    {paidDownloads ? `$${priceUsd.toFixed(2)}` : labels.preview.openAccess}
                  </span>
                </div>
              </div>
              <div className="p-3.5">
                <div className="font-headline font-bold text-sm text-on-surface line-clamp-2">
                  {englishTitle.trim() || labels.preview.untitled}
                </div>
                {banglaTitle.trim() && (
                  <div className="font-bangla text-xs text-primary mt-1 line-clamp-1">
                    {banglaTitle}
                  </div>
                )}
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-outline-variant/15 text-[11px] text-on-surface-variant">
                  <span>{viewerName}</span>
                  <span>
                    {fillTemplate(labels.preview.filesCountTemplate, {
                      count: attachments.length,
                    })}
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
