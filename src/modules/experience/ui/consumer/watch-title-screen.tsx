"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import type { ArchiveCardItem } from "./catalog-types";
import { resolveResearchCover } from "./cover-art";
import type { PlaybackSource } from "./playback-source";
import { Badge, MetadataRow, PosterCard, TitleRail } from "./primitives";
import {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
  downloadResearchNotesMarkdown,
} from "./research-exports";
import { WatchPlayer, type WatchPlayerTrack } from "./watch-player";
import { addStudyNote, readStudyNotes, removeStudyNote, type StudyNote } from "./watch-notes";

/** The title, resolved to plain strings by the server page (`ADR-002`). */
export type WatchTitleView = {
  id: string;
  title: string;
  /** A short public lede the episode carries; optional. */
  description?: string;
  discipline: string;
  durationSeconds?: number;
  publishedAt: string;
  /** The published episode's access level; absent when the monograph has no published episode. */
  accessLevel?: "free" | "members_only";
  posterSrc: string;
  captions: WatchPlayerTrack[];
  notesEn: string;
  notesBn: string;
  abstract: string;
  summaryBn: string;
  authorName: string;
  tags: string[];
};

/** The source paper behind the video; its link opens the original study. */
export type WatchTitlePaper = {
  title: string;
  abstract: string;
  summaryBn: string;
  sourceUrl?: string;
};

type Tab = "overview" | "notes" | "paper";

/**
 * The title-page copy, resolved to plain strings by the server page (`ADR-002`). `publishedByline`
 * keeps its `{author}`/`{date}` placeholders — the island interpolates them, as the other consumer
 * islands do. The Bangla section headings (`বাংলা নোট`, `সারসংক্ষেপ`) stay as written: they name the
 * Bangla source text itself and are part of the bilingual design.
 */
export type WatchTitleLabels = {
  backToWatch: string;
  toastSignInToSave: string;
  toastSaved: string;
  toastRemoved: string;
  toastSaveFailed: string;
  toastNoteSaved: string;
  toastNoteDeleted: string;
  toastExportedNotes: string;
  toastBibtex: string;
  toastMonograph: string;
  toastCitationCopied: string;
  lockedTitle: string;
  upgradeToWatch: string;
  signInToWatch: string;
  badgeFree: string;
  badgeMembers: string;
  publishedByline: string;
  savedInLibrary: string;
  save: string;
  detailsAria: string;
  tabOverview: string;
  tabNotes: string;
  tabPaper: string;
  synopsis: string;
  sourcePaper: string;
  openOriginalPaper: string;
  paperLinkPending: string;
  studyNotes: string;
  exportMd: string;
  addNoteAria: string;
  notePlaceholder: string;
  addNote: string;
  notesEmpty: string;
  deleteNoteAria: string;
  englishAbstract: string;
  citeAndExport: string;
  exportBibtex: string;
  exportHtml: string;
  copyCite: string;
  moreLikeThis: string;
};

function formatRuntime(seconds?: number): string {
  if (!seconds || seconds <= 0) {
    return "—";
  }

  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;

  return minutes > 0 ? `${minutes}m ${rest.toString().padStart(2, "0")}s` : `${rest}s`;
}

/**
 * The title page. Video first: the player is the top of the page and the only default view. Reading
 * material lives in three explicit tabs, so no reading-only mode is ever the landing state.
 */
export function WatchTitleScreen({
  title,
  paper,
  related,
  initialSaved,
  isAuthenticated,
  canWatch,
  playback,
  nextUp,
  episodeId,
  streamEpisodeId,
  initialResumeSeconds,
  maxVideoHeight,
  labels,
}: {
  title: WatchTitleView;
  paper: WatchTitlePaper;
  related: ArchiveCardItem[];
  initialSaved: boolean;
  isAuthenticated: boolean;
  /** The server's access decision for this title; `false` renders the lock even for a signed-in member. */
  canWatch?: boolean;
  playback: PlaybackSource;
  nextUp?: { id: string; title: string; posterSrc: string };
  /** The published episode id, so the player can write account-backed progress. */
  episodeId?: string;
  /**
   * The published episode id of a members-only title, so the player opens an admitted playback
   * stream and binds paid HLS delivery to it (`§4.5-2`, D5). Left unset for free titles.
   */
  streamEpisodeId?: string;
  /** The member's server-resolved resume position, when this device has none. */
  initialResumeSeconds?: number;
  /** The tier's maximum video height in pixels, resolved server-side (§4.5-4); absent means no cap. */
  maxVideoHeight?: number;
  labels: WatchTitleLabels;
}) {
  const { showToast } = useScholarOsChrome();
  const [tab, setTab] = useState<Tab>("overview");
  const [saved, setSaved] = useState(initialSaved);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");

  // Device storage is unavailable during SSR, so the saved notes load after mount rather than in
  // the initial state — an empty first render on both sides, then the real notes on the client.
  useEffect(() => {
    setNotes(readStudyNotes(title.id));
  }, [title.id]);

  const locked =
    canWatch === undefined
      ? title.accessLevel === "members_only" && !isAuthenticated
      : !canWatch;

  const exportable = {
    id: title.id,
    title: paper.title,
    abstract: paper.abstract,
    summaryBn: paper.summaryBn,
    authorName: title.authorName,
    tags: title.tags,
    publishedAt: title.publishedAt,
    sourceUrl: paper.sourceUrl,
  };

  async function handleToggleSave() {
    if (saving) {
      return;
    }

    if (!isAuthenticated) {
      showToast(labels.toastSignInToSave, "info");

      return;
    }

    const next = !saved;
    setSaving(true);
    setSaved(next);

    try {
      const response = next
        ? await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId: title.id }),
          })
        : await fetch(`/api/library/items/${encodeURIComponent(title.id)}`, {
            method: "DELETE",
            credentials: "include",
          });

      if (!response.ok) {
        throw new Error("Save toggle failed");
      }

      showToast(next ? "Saved to your library." : "Removed from your library.", "success");
    } catch {
      setSaved(saved);
      showToast("Could not update your library right now.", "warning");
    } finally {
      setSaving(false);
    }
  }

  function handleAddNote(event: FormEvent) {
    event.preventDefault();

    if (!noteDraft.trim()) {
      return;
    }

    setNotes(addStudyNote(title.id, noteDraft));
    setNoteDraft("");
    showToast(labels.toastNoteSaved, "success");
  }

  function handleRemoveNote(noteId: string) {
    setNotes(removeStudyNote(title.id, noteId));
    showToast(labels.toastNoteDeleted, "info");
  }

  const tabs: readonly [Tab, string][] = [
    ["overview", labels.tabOverview],
    ["notes", labels.tabNotes],
    ["paper", labels.tabPaper],
  ];

  return (
    <div className="mx-auto w-full max-w-[1188px] py-6">
        <div className="mb-5">
          <Link
            href="/archive"
            className="hidden sm:inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:text-primary"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            <span>{labels.backToWatch}</span>
          </Link>
        </div>

        <section className="mb-8">
          <div className="sticky top-16 z-20 -mx-4 bg-surface px-4 pt-2 pb-2 sm:static sm:mx-0 sm:bg-transparent sm:p-0">
          {locked ? (
            <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-3xl border border-outline-variant/30 bg-surface-container-high">
              <Image
                src={title.posterSrc}
                alt={title.title}
                fill
                sizes="(max-width: 1400px) 100vw, 1336px"
                className="object-cover opacity-30"
              />
              <div className="relative px-6 text-center">
                <span className="material-symbols-outlined text-4xl text-on-surface-variant">
                  lock
                </span>
                <p className="mt-2 font-headline font-bold text-on-surface">
                  {labels.lockedTitle}
                </p>
                <Link
                  href={
                    isAuthenticated
                      ? `/account/plan?next=${encodeURIComponent(`/archive/${title.id}`)}`
                      : `/auth?next=${encodeURIComponent(`/archive/${title.id}`)}`
                  }
                  className="mt-3 inline-block rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary"
                >
                  {isAuthenticated ? labels.upgradeToWatch : labels.signInToWatch}
                </Link>
              </div>
            </div>
          ) : (
            <WatchPlayer
              id={title.id}
              title={title.title}
              posterSrc={title.posterSrc}
              source={playback}
              captions={title.captions}
              nextUp={nextUp}
              episodeId={episodeId}
              isAuthenticated={isAuthenticated}
              streamEpisodeId={streamEpisodeId}
              initialResumeSeconds={initialResumeSeconds}
              maxVideoHeight={maxVideoHeight}
            />
          )}
          </div>

          <div className="mt-4 sm:mt-5">
            <h1 className="font-headline text-xl font-extrabold leading-snug tracking-tight text-on-surface sm:text-5xl sm:leading-tight">
              {title.title}
            </h1>

            {/* One scannable line under the title: the discipline and access chips inline with the
                runtime · year, so a visitor reads what the title is in a single glance. The
                references lead a title with the name first and one metadata line, not a badge block
                stacked above the heading. */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <Badge tone="accent">{title.discipline}</Badge>
              {title.accessLevel ? (
                <Badge tone="primary">
                  {title.accessLevel === "free" ? labels.badgeFree : labels.badgeMembers}
                </Badge>
              ) : null}
              <MetadataRow
                items={[formatRuntime(title.durationSeconds)]}
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-on-surface-variant">
                {labels.publishedByline
                  .replace("{author}", title.authorName)
                  .replace("{date}", title.publishedAt.slice(0, 10))}
              </p>
              <button
                type="button"
                onClick={() => void handleToggleSave()}
                disabled={saving}
                aria-busy={saving}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
                  saved
                    ? "border-primary bg-primary text-on-primary"
                    : "border-outline-variant/50 bg-surface-container-high text-on-surface hover:border-outline"
                }`}
              >
                <span className="material-symbols-outlined text-base">
                  {saved ? "bookmark_added" : "bookmark_add"}
                </span>
                <span>{saved ? labels.savedInLibrary : labels.save}</span>
              </button>
            </div>

            {title.tags.filter((tag) => tag.toLowerCase() !== title.discipline.toLowerCase()).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {title.tags
                  .filter((tag) => tag.toLowerCase() !== title.discipline.toLowerCase())
                  .slice(0, 10)
                  .map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-outline-variant/30 bg-surface-container-high px-2.5 py-0.5 text-[11px] font-medium text-on-surface-variant"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        <div
          role="tablist"
          aria-label={labels.detailsAria}
          className="mb-6 inline-flex gap-1 rounded-xl border border-outline-variant/30 bg-surface-container-high p-1"
        >
          {tabs.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`min-h-11 rounded-lg px-4 py-2 text-[13px] font-bold transition-colors sm:text-xs ${
                tab === value
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <section className="space-y-6 xl:col-span-8">
              <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-6">
                <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                  {labels.synopsis}
                </h2>
                {title.description && (
                  <p className="mb-4 whitespace-pre-line text-lg font-medium leading-relaxed text-on-surface">
                    {title.description}
                  </p>
                )}
                <p
                  className={`whitespace-pre-line leading-relaxed ${
                    title.description
                      ? "text-sm text-on-surface-variant"
                      : "text-sm text-on-surface sm:text-base"
                  }`}
                >
                  {title.abstract || title.summaryBn}
                </p>
              </div>
            </section>

            <aside className="xl:col-span-4">
              <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-5">
                <h2 className="mb-3 flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                  <span className="material-symbols-outlined text-lg text-primary">menu_book</span>
                  {labels.sourcePaper}
                </h2>
                <p className="text-sm font-bold text-on-surface">{paper.title}</p>
                <p className="mt-2 whitespace-pre-line text-xs text-on-surface-variant">
                  {paper.abstract}
                </p>
                {paper.sourceUrl ? (
                  <a
                    href={paper.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-outline-variant/50 bg-surface-container-high px-4 py-2.5 text-xs font-bold text-on-surface transition-colors hover:border-outline hover:bg-surface-container-highest"
                  >
                    <span className="material-symbols-outlined text-base">open_in_new</span>
                    <span>{labels.openOriginalPaper}</span>
                  </a>
                ) : (
                  <p className="mt-3 text-[11px] text-on-surface-variant">
                    {labels.paperLinkPending}
                  </p>
                )}
              </section>
            </aside>
          </div>
        )}

        {tab === "notes" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-5 xl:col-span-8">
              {title.notesBn && (
                <section className="rounded-2xl border border-primary/25 bg-surface-container p-6">
                  <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-tertiary">
                    বাংলা নোট
                  </h2>
                  <p className="whitespace-pre-line font-bangla text-base leading-relaxed text-on-surface">
                    {title.notesBn}
                  </p>
                </section>
              )}

              {title.notesEn && (
                <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-6">
                  <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                    English notes
                  </h2>
                  <p className="whitespace-pre-line text-base leading-relaxed text-on-surface">
                    {title.notesEn}
                  </p>
                </section>
              )}
            </div>

            <aside className="xl:col-span-4">
              <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                    <span className="material-symbols-outlined text-lg text-primary">edit_note</span>
                    {labels.studyNotes}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      downloadResearchNotesMarkdown(exportable, notes);
                      showToast(labels.toastExportedNotes, "success");
                    }}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    {labels.exportMd}
                  </button>
                </div>

                <form onSubmit={handleAddNote} className="mb-4 space-y-2">
                  <textarea
                    aria-label={labels.addNoteAria}
                    id="study-note"
                    name="study-note"
                    rows={3}
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    placeholder={labels.notePlaceholder}
                    className="w-full rounded-xl border border-outline-variant/40 bg-surface-container-low p-3 text-xs text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-high py-2 text-xs font-bold text-on-surface transition-colors hover:border-outline"
                  >
                    {labels.addNote}
                  </button>
                </form>

                {notes.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">{labels.notesEmpty}</p>
                ) : (
                  <ul className="space-y-2">
                    {notes.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-3 text-xs text-on-surface"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="flex-1">{note.text}</p>
                          <button
                            type="button"
                            onClick={() => handleRemoveNote(note.id)}
                            aria-label={labels.deleteNoteAria}
                            className="shrink-0 text-on-surface-variant transition-colors hover:text-error"
                          >
                            <span className="material-symbols-outlined text-base">delete</span>
                          </button>
                        </div>
                        <span className="mt-1 block text-[10px] text-on-surface-variant">
                          {note.createdAt.slice(11, 16)} UTC
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        )}

        {tab === "paper" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-5 xl:col-span-8">
              <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-6">
                <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-primary">
                  {labels.englishAbstract}
                </h2>
                <p className="whitespace-pre-line text-base leading-relaxed text-on-surface">
                  {paper.abstract}
                </p>
              </section>

              {paper.summaryBn && (
                <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-6">
                  <h2 className="mb-3 font-headline text-sm font-bold uppercase tracking-wider text-tertiary">
                    সারসংক্ষেপ
                  </h2>
                  <p className="whitespace-pre-line font-bangla text-sm leading-relaxed text-on-surface">
                    {paper.summaryBn}
                  </p>
                </section>
              )}
            </div>

            <aside className="xl:col-span-4">
              <section className="rounded-2xl border border-outline-variant/30 bg-surface-container p-5">
                <h2 className="mb-3 flex items-center gap-2 font-headline text-sm font-bold text-on-surface">
                  <span className="material-symbols-outlined text-lg text-tertiary">download</span>
                  {labels.citeAndExport}
                </h2>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadResearchBibtex(exportable);
                      showToast(labels.toastBibtex, "success");
                    }}
                    className="rounded-xl border border-outline-variant/50 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-outline"
                  >
                    {labels.exportBibtex}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadResearchMonographHtml(exportable);
                      showToast(labels.toastMonograph, "success");
                    }}
                    className="rounded-xl border border-outline-variant/50 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-outline"
                  >
                    {labels.exportHtml}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(buildResearchBibtex(exportable));
                      showToast(labels.toastCitationCopied, "info");
                    }}
                    className="rounded-xl border border-outline-variant/50 bg-surface-container-high px-3 py-2 text-xs font-bold text-on-surface hover:border-outline"
                  >
                    {labels.copyCite}
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )}

        {related.length > 0 && (
          <TitleRail className="mt-8" title={labels.moreLikeThis}>
            {related.map((entry) => (
              <PosterCard
                key={entry.id}
                href={`/archive/${entry.id}`}
                title={entry.title}
                imageSrc={resolveResearchCover(entry)}
                meta={entry.authorName}
                className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
              />
            ))}
          </TitleRail>
        )}
      </div>
  );
}
