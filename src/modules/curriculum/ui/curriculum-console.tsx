"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import {
  CURRICULUM_LEVELS,
  type CurriculumLevel,
  type CurriculumStatus,
  type CurriculumUnit,
} from "@/src/modules/curriculum/domain/curriculum-types";

type StatusTone = "neutral" | "success" | "error";

const LEVEL_LABELS: Record<CurriculumLevel, string> = {
  "class-6": "Class 6",
  "class-7": "Class 7",
  "class-8": "Class 8",
  "class-9": "Class 9",
  "class-10": "Class 10",
  ssc: "SSC",
  hsc: "HSC",
};

/** The human label for a class level, shared by the create select and the roster cards. */
export function levelLabel(level: CurriculumLevel): string {
  return LEVEL_LABELS[level];
}

/**
 * The `/admin/curriculum` console, aligned to the Stitch "Curriculum Control" screen: a create form
 * over a roster of units, each with a publish control. It is a `"use client"` leaf holding the form's
 * local state and posting to `POST`/`PATCH /api/curriculum`; the server page renders it with the
 * units it read (`curriculum-slice.md` §7, §8).
 */
export function CurriculumConsole({ units }: { units: CurriculumUnit[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState<CurriculumLevel>("class-9");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState("Curate a unit as a draft, then publish it for learners.");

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
        throw new Error(payload.error?.message || "Could not add the unit.");
      }

      setStatusTone("success");
      setStatusMessage("Unit added as a draft. Publish it when it is ready.");
      setTitle("");
      setSubject("");
      setSummary("");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not add the unit.");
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
        throw new Error(payload.error?.message || "Could not update the unit.");
      }

      setStatusTone("success");
      setStatusMessage(
        next === "published" ? `Published ${unit.title}.` : `Moved ${unit.title} back to draft.`,
      );
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not update the unit.");
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <div className="curriculum-console">
      <form className="curriculum-form" onSubmit={handleCreate}>
        <label className="curriculum-form__field">
          <span className="curriculum-form__label">Unit title</span>
          <input
            name="curriculum-title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Physics — Force and Motion"
            value={title}
          />
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">Class level</span>
          <select
            name="curriculum-level"
            onChange={(event) => setLevel(event.target.value as CurriculumLevel)}
            value={level}
          >
            {CURRICULUM_LEVELS.map((option) => (
              <option key={option} value={option}>
                {LEVEL_LABELS[option]}
              </option>
            ))}
          </select>
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">Subject</span>
          <input
            name="curriculum-subject"
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Science"
            value={subject}
          />
        </label>

        <label className="curriculum-form__field">
          <span className="curriculum-form__label">Summary (optional)</span>
          <textarea
            name="curriculum-summary"
            onChange={(event) => setSummary(event.target.value)}
            placeholder="A short description of what this unit covers."
            rows={3}
            value={summary}
          />
        </label>

        <div className="curriculum-form__actions">
          <button className="button button--primary" disabled={saving} type="submit">
            {saving ? "Adding..." : "Add unit"}
          </button>
          <span className="curriculum-form__note">A new unit starts as a draft.</span>
        </div>
      </form>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <section aria-label="Curriculum units" className="curriculum-list">
        <h2 className="topic-section__heading">Units</h2>
        {units.length === 0 ? (
          <p className="curriculum-empty">No units yet. Add the first unit above.</p>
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
                        {levelLabel(unit.level)} · {unit.subject}
                      </p>
                    </div>
                    <span className={published ? "chip chip--accent" : "chip chip--outline"}>
                      {published ? "Published" : "Draft"}
                    </span>
                  </div>

                  {unit.summary ? <p className="curriculum-card__summary">{unit.summary}</p> : null}

                  <div className="curriculum-card__actions">
                    <button
                      aria-label={`${published ? "Move to draft" : "Publish"} ${unit.title}`}
                      className="button button--ghost"
                      disabled={busyId === unit.id}
                      onClick={() => handleToggleStatus(unit)}
                      type="button"
                    >
                      {published ? "Move to draft" : "Publish"}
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
