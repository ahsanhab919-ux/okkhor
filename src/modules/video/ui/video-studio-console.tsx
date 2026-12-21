"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { Locale } from "@/src/modules/platform/domain/locale";
import {
  VIDEO_FORMATS,
  VIDEO_LANGUAGES,
  type VideoFormat,
  type VideoLanguage,
  type VideoProduction,
  type VideoStatus,
} from "@/src/modules/video/domain/video-types";
import {
  videoFormatLabel,
  videoLanguageLabel,
  videoStatusLabel,
} from "@/src/modules/video/ui/video-format";

type StatusTone = "neutral" | "success" | "error";

/** The resolved copy the video studio renders. Built by the server page. */
export type VideoStudioConsoleLabels = {
  statusReady: string;
  errorCreate: string;
  created: string;
  errorUpdate: string;
  started: string;
  published: string;
  reopened: string;
  actionStart: string;
  actionPublish: string;
  actionReopen: string;
  fieldTitle: string;
  titlePlaceholder: string;
  fieldLanguage: string;
  fieldFormat: string;
  creating: string;
  createProduction: string;
  note: string;
  productionsAria: string;
  productionsTitle: string;
  empty: string;
  colProduction: string;
  colLanguage: string;
  colFormat: string;
  colStatus: string;
  colCreated: string;
  colActions: string;
};

/** The English fallback, so the console still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: VideoStudioConsoleLabels = {
  statusReady: "Compose a production, then advance it as each stage completes.",
  errorCreate: "Could not create the production.",
  created: "Production created and queued.",
  errorUpdate: "Could not update the production.",
  started: "Started production on {title}.",
  published: "Published {title}.",
  reopened: "Reopened {title}.",
  actionStart: "Start production",
  actionPublish: "Publish",
  actionReopen: "Reopen",
  fieldTitle: "Episode title",
  titlePlaceholder: "Quantum states, explained",
  fieldLanguage: "Narration language",
  fieldFormat: "Distribution format",
  creating: "Creating...",
  createProduction: "Create production",
  note: "A new production starts as queued.",
  productionsAria: "Video productions",
  productionsTitle: "Productions",
  empty: "No productions yet. Compose the first one above.",
  colProduction: "Production",
  colLanguage: "Language",
  colFormat: "Format",
  colStatus: "Status",
  colCreated: "Created",
  colActions: "Actions",
};

/** The stage a production advances to when its control is pressed. */
function nextStatus(status: VideoStatus): VideoStatus {
  if (status === "queued") {
    return "in_production";
  }

  if (status === "in_production") {
    return "published";
  }

  return "queued";
}

/** The label on a production's advance control, naming the stage it moves to. */
function advanceActionLabel(status: VideoStatus, labels: VideoStudioConsoleLabels): string {
  if (status === "queued") {
    return labels.actionStart;
  }

  if (status === "in_production") {
    return labels.actionPublish;
  }

  return labels.actionReopen;
}

/**
 * The `/admin/video` console, aligned to the Stitch "AI Video Studio" screen: a compose panel over a
 * roster of productions, each with an advance control. It is a `"use client"` leaf holding the
 * form's local state and posting to `POST`/`PATCH /api/video`; the server page renders it with the
 * productions it read (`video-studio-slice.md` §7, §8).
 *
 * `labels` is optional: the `/admin` consumer resolves the catalog server-side, but the console keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function VideoStudioConsole({
  productions,
  labels = DEFAULT_LABELS,
  locale = "en",
}: {
  productions: VideoProduction[];
  labels?: VideoStudioConsoleLabels;
  locale?: Locale;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<VideoLanguage>("bn");
  const [format, setFormat] = useState<VideoFormat>("landscape");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusReady);

  async function handleCompose(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    try {
      const response = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title, language, format }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorCreate);
      }

      setStatusTone("success");
      setStatusMessage(labels.created);
      setTitle("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorCreate);
    } finally {
      setSaving(false);
    }
  }

  async function handleAdvance(production: VideoProduction) {
    const next = nextStatus(production.status);
    setBusyId(production.id);

    try {
      const response = await fetch("/api/video", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: production.id, status: next }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }

      setStatusTone("success");
      setStatusMessage(
        next === "in_production"
          ? labels.started.replace("{title}", production.title)
          : next === "published"
            ? labels.published.replace("{title}", production.title)
            : labels.reopened.replace("{title}", production.title),
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleDelete(production: VideoProduction) {
    if (!window.confirm(`Delete video production "${production.title}"?`)) return;
    setBusyId(production.id);
    setStatusTone("neutral");
    setStatusMessage("");
    try {
      const response = await fetch(`/api/video?id=${encodeURIComponent(production.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }
      setStatusTone("success");
      setStatusMessage(`Deleted "${production.title}".`);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="video-console">
      <form className="video-form" onSubmit={handleCompose}>
        <label className="video-form__field">
          <span className="video-form__label">{labels.fieldTitle}</span>
          <input
            name="video-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder={labels.titlePlaceholder}
            value={title}
          />
        </label>

        <label className="video-form__field">
          <span className="video-form__label">{labels.fieldLanguage}</span>
          <select
            name="video-language"
            onChange={(event) => setLanguage(event.target.value as VideoLanguage)}
            value={language}
          >
            {VIDEO_LANGUAGES.map((option) => (
              <option key={option} value={option}>
                {videoLanguageLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <label className="video-form__field">
          <span className="video-form__label">{labels.fieldFormat}</span>
          <select
            name="video-format"
            onChange={(event) => setFormat(event.target.value as VideoFormat)}
            value={format}
          >
            {VIDEO_FORMATS.map((option) => (
              <option key={option} value={option}>
                {videoFormatLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <div className="video-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? labels.creating : labels.createProduction}
          </button>
          <span className="video-form__note">{labels.note}</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label={labels.productionsAria} className="video-productions">
        <h2 className="topic-section__heading">{labels.productionsTitle}</h2>
        {productions.length === 0 ? (
          <p className="video-empty">{labels.empty}</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">{labels.colProduction}</th>
                  <th scope="col">{labels.colLanguage}</th>
                  <th scope="col">{labels.colFormat}</th>
                  <th scope="col">{labels.colStatus}</th>
                  <th scope="col">{labels.colCreated}</th>
                  <th scope="col" className="roster-table__actions">
                    {labels.colActions}
                  </th>
                </tr>
              </thead>
              <tbody>
                {productions.map((production) => {
                  const actionLabel = advanceActionLabel(production.status, labels);

                  return (
                    <tr key={production.id}>
                      <td>
                        <span className="roster-table__name">{production.title}</span>
                      </td>
                      <td className="roster-table__muted">{videoLanguageLabel(production.language, locale)}</td>
                      <td className="roster-table__muted">{videoFormatLabel(production.format, locale)}</td>
                      <td>
                        <span
                          className={
                            production.status === "published" ? "chip chip--accent" : "chip chip--outline"
                          }
                        >
                          {videoStatusLabel(production.status, locale)}
                        </span>
                      </td>
                      <td className="roster-table__muted">{production.createdAt.slice(0, 10)}</td>
                      <td className="roster-table__actions">
                        <button
                          aria-label={`${actionLabel} ${production.title}`}
                          className="button button--ghost"
                          disabled={busyId === production.id}
                          onClick={() => handleAdvance(production)}
                          type="button"
                        >
                          {actionLabel}
                        </button>
                        <button
                          aria-label={`Delete ${production.title}`}
                          className="button button--ghost"
                          disabled={busyId === production.id}
                          onClick={() => void handleDelete(production)}
                          type="button"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
