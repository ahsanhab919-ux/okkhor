"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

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
function advanceActionLabel(status: VideoStatus): string {
  if (status === "queued") {
    return "Start production";
  }

  if (status === "in_production") {
    return "Publish";
  }

  return "Reopen";
}

/**
 * The `/admin/video` console, aligned to the Stitch "AI Video Studio" screen: a compose panel over a
 * roster of productions, each with an advance control. It is a `"use client"` leaf holding the
 * form's local state and posting to `POST`/`PATCH /api/video`; the server page renders it with the
 * productions it read (`video-studio-slice.md` §7, §8).
 */
export function VideoStudioConsole({ productions }: { productions: VideoProduction[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<VideoLanguage>("bn");
  const [format, setFormat] = useState<VideoFormat>("landscape");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(
    "Compose a production, then advance it as each stage completes.",
  );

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
        throw new Error(payload.error?.message || "Could not create the production.");
      }

      setStatusTone("success");
      setStatusMessage("Production created and queued.");
      setTitle("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not create the production.");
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
        throw new Error(payload.error?.message || "Could not update the production.");
      }

      setStatusTone("success");
      setStatusMessage(
        next === "in_production"
          ? `Started production on ${production.title}.`
          : next === "published"
            ? `Published ${production.title}.`
            : `Reopened ${production.title}.`,
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not update the production.");
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="video-console">
      <form className="video-form" onSubmit={handleCompose}>
        <label className="video-form__field">
          <span className="video-form__label">Episode title</span>
          <input
            name="video-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Quantum states, explained"
            value={title}
          />
        </label>

        <label className="video-form__field">
          <span className="video-form__label">Narration language</span>
          <select
            name="video-language"
            onChange={(event) => setLanguage(event.target.value as VideoLanguage)}
            value={language}
          >
            {VIDEO_LANGUAGES.map((option) => (
              <option key={option} value={option}>
                {videoLanguageLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <label className="video-form__field">
          <span className="video-form__label">Distribution format</span>
          <select
            name="video-format"
            onChange={(event) => setFormat(event.target.value as VideoFormat)}
            value={format}
          >
            {VIDEO_FORMATS.map((option) => (
              <option key={option} value={option}>
                {videoFormatLabel(option)}
              </option>
            ))}
          </select>
        </label>

        <div className="video-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? "Creating..." : "Create production"}
          </button>
          <span className="video-form__note">A new production starts as queued.</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label="Video productions" className="video-productions">
        <h2 className="topic-section__heading">Productions</h2>
        {productions.length === 0 ? (
          <p className="video-empty">No productions yet. Compose the first one above.</p>
        ) : (
          <div className="roster-scroll">
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Production</th>
                  <th scope="col">Language</th>
                  <th scope="col">Format</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col" className="roster-table__actions">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {productions.map((production) => {
                  const actionLabel = advanceActionLabel(production.status);

                  return (
                    <tr key={production.id}>
                      <td>
                        <span className="roster-table__name">{production.title}</span>
                      </td>
                      <td className="roster-table__muted">{videoLanguageLabel(production.language)}</td>
                      <td className="roster-table__muted">{videoFormatLabel(production.format)}</td>
                      <td>
                        <span
                          className={
                            production.status === "published" ? "chip chip--accent" : "chip chip--outline"
                          }
                        >
                          {videoStatusLabel(production.status)}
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
