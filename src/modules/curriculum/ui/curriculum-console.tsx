"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import { levelLabel } from "@/src/modules/curriculum/domain/curriculum-labels";
import {
  CURRICULUM_LEVELS,
  type CurriculumLevel,
  type CurriculumStatus,
  type CurriculumUnit,
} from "@/src/modules/curriculum/domain/curriculum-types";
import type { Locale } from "@/src/modules/platform/domain/locale";

type StatusTone = "neutral" | "success" | "error";

/** The resolved copy the curriculum console renders. Built by the server page. */
export type CurriculumConsoleLabels = {
  statusReady: string;
  errorAdd: string;
  added: string;
  errorUpdate: string;
  published: string;
  movedToDraft: string;
  fieldTitle: string;
  titlePlaceholder: string;
  fieldLevel: string;
  fieldSubject: string;
  subjectPlaceholder: string;
  fieldSummary: string;
  summaryPlaceholder: string;
  adding: string;
  addUnit: string;
  note: string;
  unitsAria: string;
  unitsTitle: string;
  empty: string;
  publishedChip: string;
  draftChip: string;
  moveToDraft: string;
  publish: string;
};

/** The English fallback, so the console still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: CurriculumConsoleLabels = {
  statusReady: "Curate a unit as a draft, then publish it for learners.",
  errorAdd: "Could not add the unit.",
  added: "Unit added as a draft. Publish it when it is ready.",
  errorUpdate: "Could not update the unit.",
  published: "Published {title}.",
  movedToDraft: "Moved {title} back to draft.",
  fieldTitle: "Unit title",
  titlePlaceholder: "Physics — Force and Motion",
  fieldLevel: "Class level",
  fieldSubject: "Subject",
  subjectPlaceholder: "Science",
  fieldSummary: "Summary (optional)",
  summaryPlaceholder: "A short description of what this unit covers.",
  adding: "Adding...",
  addUnit: "Add unit",
  note: "A new unit starts as a draft.",
  unitsAria: "Curriculum units",
  unitsTitle: "Units",
  empty: "No units yet. Add the first unit above.",
  publishedChip: "Published",
  draftChip: "Draft",
  moveToDraft: "Move to draft",
  publish: "Publish",
};

/**
 * The `/admin/curriculum` console, aligned to the Stitch "Curriculum Control" screen: a create form
 * over a roster of units, each with a publish control. It is a `"use client"` leaf holding the form's
 * local state and posting to `POST`/`PATCH /api/curriculum`; the server page renders it with the
 * units it read (`curriculum-slice.md` §7, §8).
 *
 * `labels` is optional: the `/admin` consumer resolves the catalog server-side, but the console keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function CurriculumConsole({
  units,
  labels = DEFAULT_LABELS,
  locale = "en",
}: {
  units: CurriculumUnit[];
  labels?: CurriculumConsoleLabels;
  locale?: Locale;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState<CurriculumLevel>("class-9");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusReady);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);

    try {
      const response = await fetch("/api/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title, level, subject, summary }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorAdd);
      }

      setStatusTone("success");
      setStatusMessage(labels.added);
      setTitle("");
      setSubject("");
      setSummary("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorAdd);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(unit: CurriculumUnit) {
    const next: CurriculumStatus = unit.status === "published" ? "draft" : "published";
    setBusyId(unit.id);

    try {
      const response = await fetch("/api/curriculum", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: unit.id, status: next }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }

      setStatusTone("success");
      setStatusMessage(
        next === "published"
          ? labels.published.replace("{title}", unit.title)
          : labels.movedToDraft.replace("{title}", unit.title),
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  async function handleDelete(unit: CurriculumUnit) {
    if (!window.confirm(`Delete curriculum unit "${unit.title}"?`)) return;
    setBusyId(unit.id);
    setStatusTone("neutral");
    setStatusMessage("");
    try {
      const response = await fetch(`/api/curriculum?id=${encodeURIComponent(unit.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorUpdate);
      }
      setStatusTone("success");
      setStatusMessage(`Deleted "${unit.title}".`);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="curriculum-console">
      <form className="curriculum-form" onSubmit={handleCreate}>
        <label className="curriculum-form__field">
          <span className="curriculum-form__label">{labels.fieldTitle}</span>
          <input
            name="curriculum-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder={labels.titlePlaceholder}
            value={title}
          />
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">{labels.fieldLevel}</span>
          <select
            name="curriculum-level"
            onChange={(event) => setLevel(event.target.value as CurriculumLevel)}
            value={level}
          >
            {CURRICULUM_LEVELS.map((option) => (
              <option key={option} value={option}>
                {levelLabel(option, locale)}
              </option>
            ))}
          </select>
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">{labels.fieldSubject}</span>
          <input
            name="curriculum-subject"
            onChange={(event) => setSubject(event.target.value)}
            placeholder={labels.subjectPlaceholder}
            value={subject}
          />
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">{labels.fieldSummary}</span>
          <textarea
            name="curriculum-summary"
            onChange={(event) => setSummary(event.target.value)}
            placeholder={labels.summaryPlaceholder}
            rows={3}
            value={summary}
          />
        </label>

        <div className="curriculum-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? labels.adding : labels.addUnit}
          </button>
          <span className="curriculum-form__note">{labels.note}</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label={labels.unitsAria} className="curriculum-list">
        <h2 className="topic-section__heading">{labels.unitsTitle}</h2>
        {units.length === 0 ? (
          <p className="curriculum-empty">{labels.empty}</p>
        ) : (
          <ul className="curriculum-grid">
            {units.map((unit) => {
              const published = unit.status === "published";

              return (
                <li key={unit.id} className="curriculum-card">
                  <div className="curriculum-card__head">
                    <div>
                      <h3 className="curriculum-card__title">{unit.title}</h3>
                      <p className="curriculum-card__meta">
                        {levelLabel(unit.level, locale)} · {unit.subject}
                      </p>
                    </div>
                    <span className={published ? "chip chip--accent" : "chip chip--outline"}>
                      {published ? labels.publishedChip : labels.draftChip}
                    </span>
                  </div>

                  {unit.summary ? <p className="curriculum-card__summary">{unit.summary}</p> : null}

                  <div className="curriculum-card__actions">
                    <button
                      aria-label={`${published ? labels.moveToDraft : labels.publish} ${unit.title}`}
                      className="button button--ghost"
                      disabled={busyId === unit.id}
                      onClick={() => handleToggleStatus(unit)}
                      type="button"
                    >
                      {published ? labels.moveToDraft : labels.publish}
                    </button>
                    <button
                      aria-label={`Delete ${unit.title}`}
                      className="button button--ghost"
                      disabled={busyId === unit.id}
                      onClick={() => void handleDelete(unit)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
