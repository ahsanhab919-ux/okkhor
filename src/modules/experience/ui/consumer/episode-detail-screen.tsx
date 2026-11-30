"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem } from "./master-archive-screen";
import {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
  downloadResearchNotesMarkdown,
} from "./research-exports";

type ReaderMode = "split" | "bn" | "en";
type FontSize = "sm" | "md" | "lg";

type StudyNote = {
  id: string;
  text: string;
  createdAt: string;
};

/**
 * Ported `okhor-new` `EpisodeDetailScreen`: bilingual EN/BN research reader with font-size
 * controls, real library bookmarking, BibTeX/HTML/Markdown study-note exports, related works,
 * and linked community threads.
 */
export function EpisodeDetailScreen({
  item,
  relatedItems,
  initialSaved,
  isAuthenticated,
}: {
  item: ArchiveCardItem;
  relatedItems: ArchiveCardItem[];
  initialSaved: boolean;
  isAuthenticated: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [readerMode, setReaderMode] = useState<ReaderMode>(item.summaryBn ? "split" : "en");
  const [fontSize, setFontSize] = useState<FontSize>("md");
  const [saved, setSaved] = useState(initialSaved);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");

  const textSizeClass =
    fontSize === "sm" ? "text-sm leading-relaxed" : fontSize === "lg" ? "text-lg leading-loose" : "text-base leading-relaxed";

  async function handleToggleSave() {
    if (!isAuthenticated) {
      showToast("Sign in to save this monograph to your library.", "info");
      return;
    }

    const next = !saved;
    setSaved(next);

    try {
      const response = next
        ? await fetch("/api/library/items", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ itemId: item.id }),
          })
        : await fetch(`/api/library/items/${encodeURIComponent(item.id)}`, {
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
    }
  }

  function handleAddNote(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = noteDraft.trim();

    if (!trimmed) {
      return;
    }

    setNotes((prev) => [
      { id: `note-${Date.now()}`, text: trimmed, createdAt: new Date().toISOString() },
      ...prev,
    ]);
    setNoteDraft("");
    showToast("Study note added.", "success");
  }

  return (
    <>
      <div className="mb-5">
        <Link
          href="/archive"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-on-surface-variant hover:text-primary transition-colors"
        >
          <span className="material-symbols-outlined text-base">arrow_back</span>
          <span>Back to Master Archive</span>
        </Link>
      </div>

      {/* Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden border border-outline-variant/25 mb-8 bg-surface-container">
        <div className="relative h-56 sm:h-64">
          <Image
            src={resolveResearchCover(item)}
            alt={item.title}
            fill
            priority
            sizes="100vw"
            className="object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/60 to-transparent" />
        </div>

        <div className="relative -mt-20 px-6 sm:px-8 pb-7">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {item.tags.map((tag) => (
              <Link
                key={tag}
                href={`/tags/${encodeURIComponent(tag)}`}
                className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold hover:bg-primary/25 transition-colors"
              >
                #{tag}
              </Link>
            ))}
          </div>

          <h1 className="font-headline text-2xl sm:text-4xl font-extrabold tracking-tight text-on-surface">
            {item.title}
          </h1>

          <div className="flex flex-wrap items-center justify-between gap-4 mt-4 pt-4 border-t border-outline-variant/20">
            <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-2">
              {item.authorId ? (
                <Link href={`/u/${item.authorId}`} className="font-bold text-on-surface hover:text-primary">
                  {item.authorName}
                </Link>
              ) : (
                <span className="font-bold text-on-surface">{item.authorName}</span>
              )}
              <span>·</span>
              <span>Published {item.publishedAt.slice(0, 10)}</span>
              {item.sourceUrl && (
                <>
                  <span>·</span>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary font-bold hover:underline"
                  >
                    Primary Source ↗
                  </a>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleSave()}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5 ${
                  saved
                    ? "bg-primary text-on-primary-container border-primary"
                    : "bg-surface-container-high border-outline-variant/25 text-on-surface hover:border-primary"
                }`}
              >
                <span className="material-symbols-outlined text-base">
                  {saved ? "bookmark_added" : "bookmark_add"}
                </span>
                <span>{saved ? "Saved in Library" : "Save"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadResearchBibtex(item);
                  showToast("Downloaded BibTeX citation.", "success");
                }}
                className="px-3 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
              >
                BibTeX
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadResearchMonographHtml(item);
                  showToast("Downloaded printable monograph.", "success");
                }}
                className="px-3 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
              >
                Export HTML
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(buildResearchBibtex(item));
                  showToast("Citation copied to clipboard.", "info");
                }}
                className="px-3 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
              >
                Copy Cite
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Main Bilingual Reader (8 cols) */}
        <div className="xl:col-span-8 space-y-6">
          {/* Reader Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="inline-flex p-1 rounded-xl bg-surface-container-low">
              {(
                [
                  ["split", "Side-by-Side"],
                  ["bn", "বাংলা Summary"],
                  ["en", "English Abstract"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setReaderMode(mode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    readerMode === mode
                      ? "bg-primary text-on-primary-container"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container-low">
              {(["sm", "md", "lg"] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setFontSize(size)}
                  aria-label={`Text size ${size}`}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase ${
                    fontSize === size
                      ? "bg-surface-container-high text-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {/* Bilingual Comprehension Panels */}
          <div
            className={`grid gap-5 ${
              readerMode === "split" && item.summaryBn ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {(readerMode === "split" || readerMode === "bn") && item.summaryBn && (
              <section className="p-6 rounded-2xl bg-surface-container border border-primary/25">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-tertiary text-lg">translate</span>
                  <h2 className="font-headline font-bold text-sm uppercase tracking-wider text-tertiary">
                    বাংলা সারসংক্ষেপ (Comprehension Guide)
                  </h2>
                </div>
                <p className={`font-bangla text-on-surface whitespace-pre-line ${textSizeClass}`}>
                  {item.summaryBn}
                </p>
              </section>
            )}

            {(readerMode === "split" || readerMode === "en" || !item.summaryBn) && (
              <section className="p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-primary text-lg">article</span>
                  <h2 className="font-headline font-bold text-sm uppercase tracking-wider text-primary">
                    English Abstract
                  </h2>
                </div>
                <p className={`text-on-surface whitespace-pre-line ${textSizeClass}`}>
                  {item.abstract}
                </p>
              </section>
            )}
          </div>

          {/* Community Discussion CTA */}
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-headline font-bold text-base text-on-surface">
                Discuss this monograph with peers
              </h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Start a critique thread or join a live Journal Club session around this paper.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/community/new"
                className="px-4 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
              >
                Start Thread
              </Link>
              <Link
                href="/sessions"
                className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface"
              >
                Sessions
              </Link>
            </div>
          </section>
        </div>

        {/* Right Column: Study Notes & Related Research (4 cols) */}
        <aside className="xl:col-span-4 space-y-5">
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline font-bold text-sm text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">edit_note</span>
                Study Notes
              </h2>
              <button
                type="button"
                onClick={() => {
                  downloadResearchNotesMarkdown(item, notes);
                  showToast("Exported study notes as Markdown.", "success");
                }}
                className="text-xs font-bold text-primary hover:underline"
              >
                Export .md
              </button>
            </div>

            <form onSubmit={handleAddNote} className="space-y-2 mb-4">
              <textarea
                rows={3}
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
                placeholder="Capture a key takeaway, question, or citation note…"
                className="w-full rounded-xl bg-surface-container-low border border-outline-variant/25 p-3 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary transition-colors"
              >
                Add Note
              </button>
            </form>

            {notes.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                Notes stay in your reading session and can be exported anytime as Markdown.
              </p>
            ) : (
              <ul className="space-y-2">
                {notes.map((note) => (
                  <li
                    key={note.id}
                    className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 text-xs text-on-surface"
                  >
                    <p>{note.text}</p>
                    <span className="block text-[10px] text-on-surface-variant mt-1">
                      {note.createdAt.slice(11, 16)} UTC
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {relatedItems.length > 0 && (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <h2 className="font-headline font-bold text-sm text-on-surface mb-3 flex items-center gap-2">
                <span className="material-symbols-outlined text-tertiary text-lg">hub</span>
                Related Monographs
              </h2>
              <div className="space-y-3">
                {relatedItems.map((rel) => (
                  <Link
                    key={rel.id}
                    href={`/archive/${rel.id}`}
                    className="block p-3 rounded-xl bg-surface-container-low border border-outline-variant/15 hover:border-primary/40 transition-colors"
                  >
                    <div className="text-xs font-bold text-on-surface line-clamp-2">{rel.title}</div>
                    <div className="text-[11px] text-on-surface-variant mt-1">
                      {rel.authorName} · {rel.tags.slice(0, 2).join(", ")}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
