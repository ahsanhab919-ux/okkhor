"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

import { canAuthorEdit } from "@/src/modules/content/domain/content-state";
import type { AuthoringStatus, ResearchItem } from "@/src/modules/content/domain/content-types";
import { contentStatusLabel } from "@/src/modules/content/ui/content-status-labels";
import type { Locale } from "@/src/modules/platform/domain/locale";

type ItemEditorFormProps = {
  item?: ResearchItem;
  /** The resolved copy, built by the server parent so the catalog stays off the client boundary. */
  labels: ItemEditorFormLabels;
  /** The active locale for the rendered domain status label; defaults to English. */
  locale?: Locale;
};

/** The resolved copy the authoring island renders. */
export type ItemEditorFormLabels = {
  error: string;
  lockedTitle: string;
  lockedLead: string;
  reviewNote: string;
  backToStudio: string;
  headingEdit: string;
  headingNew: string;
  lead: string;
  fieldTitle: string;
  sourceLanguage: string;
  status: string;
  optionDraft: string;
  optionSubmitted: string;
  tags: string;
  sourceUrl: string;
  abstract: string;
  summaryBn: string;
  saving: string;
  saveChanges: string;
  create: string;
  previewTitle: string;
  previewLead: string;
  continueToStudio: string;
  paperDoi?: string;
  paperAuthors?: string;
  paperVenue?: string;
  paperYear?: string;
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: string;
  notesEn?: string;
  notesBn?: string;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

type AuthoringResponse = {
  item?: ResearchItem;
  summary?: {
    summaryEn?: string;
    summaryBn?: string;
  };
};

/** The authoring select only offers the two statuses an author may set; publishing is an admin decision. */
function initialAuthoringStatus(item?: ResearchItem): AuthoringStatus {
  return item?.status === "submitted" ? "submitted" : "draft";
}

/**
 * The authoring form island. It creates a draft with `POST /api/content/items`, or saves an edit
 * (including the draft → submitted transition) with `PATCH /api/content/items/[id]`. The stored
 * `updatedAt` is sent back so the server can reject a stale write with `409`.
 *
 * An author can only save a draft or submit the item for review — publishing is an administrator
 * decision. The Bangla summary is optional to save: when it is left blank it is omitted from the
 * payload, and submitting generates and persists it server-side. A successful submit returns a
 * transient English summary, which is shown here as a read-only preview (it is never stored).
 */
export function ItemEditorForm({ item, labels, locale = "en" }: ItemEditorFormProps) {
  const router = useRouter();
  const [title, setTitle] = useState(item?.title ?? "");
  const [abstract, setAbstract] = useState(item?.abstract ?? "");
  const [summaryBn, setSummaryBn] = useState(item?.summaryBn ?? "");
  const [sourceLanguage, setSourceLanguage] = useState(item?.sourceLanguage ?? "en");
  const [tags, setTags] = useState((item?.tags ?? []).join(", "));
  const [sourceUrl, setSourceUrl] = useState(item?.sourceUrl ?? "");
  const [paperDoi, setPaperDoi] = useState(item?.paperDoi ?? "");
  const [paperAuthors, setPaperAuthors] = useState((item?.paperAuthors ?? []).join(", "));
  const [paperVenue, setPaperVenue] = useState(item?.paperVenue ?? "");
  const [paperYear, setPaperYear] = useState(item?.paperYear ? String(item.paperYear) : "");
  const [paperPdfAssetId, setPaperPdfAssetId] = useState(item?.paperPdfAssetId ?? "");
  const [redistributionAllowed, setRedistributionAllowed] = useState(item?.paperPdfRedistributionAllowed ?? false);
  const [notesEn, setNotesEn] = useState(item?.notesEn ?? "");
  const [notesBn, setNotesBn] = useState(item?.notesBn ?? "");
  const [status, setStatus] = useState<AuthoringStatus>(initialAuthoringStatus(item));
  const [errorMessage, setErrorMessage] = useState("");
  const [aiSummaryEn, setAiSummaryEn] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function goToStudio() {
    router.push("/studio");
    router.refresh();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setErrorMessage("");

    const trimmedSummary = summaryBn.trim();
    const payload = {
      title,
      abstract,
      sourceLanguage,
      tags: tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      sourceUrl: sourceUrl.trim() || undefined,
      status,
      // A blank Bangla summary is omitted: it is optional to save and generated on submit.
      ...(trimmedSummary ? { summaryBn: trimmedSummary } : {}),
      ...(paperDoi.trim() ? { paperDoi: paperDoi.trim() } : {}),
      ...(paperAuthors.split(",").map((author) => author.trim()).filter(Boolean).length > 0
        ? { paperAuthors: paperAuthors.split(",").map((author) => author.trim()).filter(Boolean) }
        : {}),
      ...(paperVenue.trim() ? { paperVenue: paperVenue.trim() } : {}),
      ...(Number.isFinite(Number.parseInt(paperYear, 10)) ? { paperYear: Number.parseInt(paperYear, 10) } : {}),
      ...(paperPdfAssetId.trim() ? { paperPdfAssetId: paperPdfAssetId.trim() } : {}),
      ...(redistributionAllowed ? { paperPdfRedistributionAllowed: true } : {}),
      ...(notesEn.trim() ? { notesEn: notesEn.trim() } : {}),
      ...(notesBn.trim() ? { notesBn: notesBn.trim() } : {}),
      ...(item ? { updatedAt: item.updatedAt } : {}),
    };

    try {
      const response = await fetch(item ? `/api/content/items/${item.id}` : "/api/content/items", {
        method: item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(body?.error?.message || labels.error);
        return;
      }

      const body = (await response.json().catch(() => undefined)) as AuthoringResponse | undefined;
      const previewEn = body?.summary?.summaryEn;

      if (previewEn) {
        // Hold navigation so the transient English preview is visible before leaving the editor.
        setAiSummaryEn(previewEn);
        return;
      }

      goToStudio();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full bg-surface-container border border-outline-variant/30 rounded-xl px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary";
  const labelClass = "block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5";
  const panelClass = "rounded-2xl bg-surface-container border border-outline-variant/25 p-6 sm:p-8 space-y-5";
  const gridClass = "grid gap-4 sm:grid-cols-2";
  const primaryButtonClass =
    "px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 disabled:opacity-60";
  const ghostButtonClass =
    "inline-flex px-4 py-2.5 rounded-xl border border-outline-variant/35 text-xs font-bold text-on-surface-variant hover:border-outline";

  if (aiSummaryEn) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className={panelClass}>
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 font-headline text-base font-bold text-on-surface">
              <span className="material-symbols-outlined text-primary text-xl" aria-hidden="true">
                auto_awesome
              </span>
              {labels.previewTitle}
            </h2>
            <p className="text-xs text-on-surface-variant">{labels.previewLead}</p>
          </div>

          <p className="text-sm text-on-surface leading-relaxed" lang="en">
            {aiSummaryEn}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button className={primaryButtonClass} onClick={goToStudio} type="button">
              {labels.continueToStudio}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // An item that is submitted, in review, or published is frozen to the author until it is sent
  // back with changes requested.
  if (item && !canAuthorEdit(item.status)) {
    return (
      <div className={`max-w-2xl mx-auto ${panelClass}`}>
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-headline text-base font-bold text-on-surface">
            <span className="material-symbols-outlined text-tertiary text-xl" aria-hidden="true">
              shield
            </span>
            {labels.lockedTitle}
          </h2>
          <p className="text-xs text-on-surface-variant">
            {labels.lockedLead.replace("{status}", contentStatusLabel(item.status, locale).toLowerCase())}
          </p>
        </div>

        {item.reviewNote ? (
          <p className="rounded-xl bg-surface-container-high border border-outline-variant/25 px-4 py-2.5 text-xs text-on-surface-variant">
            {labels.reviewNote.replace("{note}", item.reviewNote)}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link className={ghostButtonClass} href="/studio">
            {labels.backToStudio}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className={`max-w-2xl mx-auto ${panelClass}`} onSubmit={handleSubmit}>
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-headline text-base font-bold text-on-surface">
          <span className="material-symbols-outlined text-primary text-xl" aria-hidden="true">
            menu_book
          </span>
          {item ? labels.headingEdit : labels.headingNew}
        </h2>
        <p className="text-xs text-on-surface-variant">{labels.lead}</p>
      </div>

      {errorMessage ? (
        <p className="rounded-xl bg-error/10 border border-error/30 px-4 py-2.5 text-xs text-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className={gridClass}>
        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.fieldTitle}</span>
          <input
            className={inputClass}
            name="title"
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.sourceLanguage}</span>
          <input
            className={inputClass}
            name="sourceLanguage"
            onChange={(event) => setSourceLanguage(event.target.value)}
            value={sourceLanguage}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.status}</span>
          <select
            className={inputClass}
            name="status"
            onChange={(event) => setStatus(event.target.value as AuthoringStatus)}
            value={status}
          >
            <option value="draft">{labels.optionDraft}</option>
            <option value="submitted">{labels.optionSubmitted}</option>
          </select>
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.tags}</span>
          <input className={inputClass} name="tags" onChange={(event) => setTags(event.target.value)} value={tags} />
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.sourceUrl}</span>
          <input
            className={inputClass}
            name="sourceUrl"
            onChange={(event) => setSourceUrl(event.target.value)}
            value={sourceUrl}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.paperDoi ?? "DOI"}</span>
          <input
            className={inputClass}
            name="paperDoi"
            onChange={(event) => setPaperDoi(event.target.value)}
            value={paperDoi}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.paperVenue ?? "Paper venue"}</span>
          <input
            className={inputClass}
            name="paperVenue"
            onChange={(event) => setPaperVenue(event.target.value)}
            value={paperVenue}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.paperYear ?? "Paper year"}</span>
          <input
            className={inputClass}
            inputMode="numeric"
            name="paperYear"
            onChange={(event) => setPaperYear(event.target.value)}
            value={paperYear}
          />
        </label>

        <label className="block">
          <span className={labelClass}>{labels.paperPdfAssetId ?? "PDF asset id"}</span>
          <input
            className={inputClass}
            name="paperPdfAssetId"
            onChange={(event) => setPaperPdfAssetId(event.target.value)}
            value={paperPdfAssetId}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.paperAuthors ?? "Paper authors"}</span>
          <input
            className={inputClass}
            name="paperAuthors"
            onChange={(event) => setPaperAuthors(event.target.value)}
            value={paperAuthors}
          />
        </label>

        <label className="flex items-center gap-2.5 sm:col-span-2">
          <input
            checked={redistributionAllowed}
            className="h-4 w-4 rounded border-outline-variant/40 accent-primary"
            name="paperPdfRedistributionAllowed"
            onChange={(event) => setRedistributionAllowed(event.target.checked)}
            type="checkbox"
          />
          <span className="text-[11px] font-bold uppercase tracking-widest text-outline">
            {labels.paperPdfRedistributionAllowed ?? "Redistribution allowed"}
          </span>
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.notesEn ?? "Editorial notes (EN)"}</span>
          <textarea
            className={`${inputClass} resize-y`}
            lang="en"
            name="notesEn"
            onChange={(event) => setNotesEn(event.target.value)}
            rows={3}
            value={notesEn}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.notesBn ?? "Editorial notes (BN)"}</span>
          <textarea
            className={`${inputClass} resize-y`}
            lang="bn"
            name="notesBn"
            onChange={(event) => setNotesBn(event.target.value)}
            rows={3}
            value={notesBn}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.abstract}</span>
          <textarea
            className={`${inputClass} resize-y`}
            name="abstract"
            onChange={(event) => setAbstract(event.target.value)}
            required
            rows={5}
            value={abstract}
          />
        </label>

        <label className="block sm:col-span-2">
          <span className={labelClass}>{labels.summaryBn}</span>
          <textarea
            className={`${inputClass} resize-y`}
            lang="bn"
            name="summaryBn"
            onChange={(event) => setSummaryBn(event.target.value)}
            rows={5}
            value={summaryBn}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button className={primaryButtonClass} disabled={submitting} type="submit">
          {submitting ? labels.saving : item ? labels.saveChanges : labels.create}
        </button>
      </div>
    </form>
  );
}
