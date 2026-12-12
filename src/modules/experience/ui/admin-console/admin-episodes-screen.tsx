"use client";

import { useMemo, useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

/** One editable episode row, already resolved to plain strings by the server page (`ADR-002`). */
export type AdminEpisodeRow = {
  id: string;
  title: string;
  description: string;
  status: string;
  researchItemId: string;
  narrationLanguage: "bn" | "en";
  accessLevel: "free" | "members_only";
  /** The owned media asset the episode plays — the client's only video link (`ADR-011`). */
  videoAssetId: string;
  durationSeconds: string;
  discipline: string;
  notesEn: string;
  notesBn: string;
  editorialBrief: string;
  /** Browse keywords as a comma-separated string, for a single text input. */
  tags: string;
  captionEn: string;
  captionBn: string;
  updatedAt: string;
};

/** A published research item the episode can be built from. */
export type AdminEpisodePaperOption = {
  id: string;
  title: string;
};

/** A staff member an administrator may route through manual review. */
export type AdminStaffPreference = {
  id: string;
  displayName: string;
  roles: string[];
  /** `true` when that author's submissions are held for administrator review before publishing. */
  holdForReview: boolean;
};

type ApiEpisode = {
  id: string;
  title: string;
  description?: string;
  status: string;
  researchItemId: string;
  narrationLanguage: "bn" | "en";
  accessLevel: "free" | "members_only";
  videoAssetId?: string;
  durationSeconds?: number;
  discipline?: string;
  notesEn?: string;
  notesBn?: string;
  editorialBrief?: string;
  tags?: string[];
  captionTracks?: { language: "bn" | "en"; assetId?: string; providerReference?: string }[];
  updatedAt: string;
};

/** The statuses an owner may edit; the review actions are open only while an episode is reviewable. */
const EDITABLE_STATUSES = new Set(["draft", "changes_requested"]);
const REVIEWABLE_STATUSES = new Set(["submitted", "under_review"]);

function captionReference(tracks: ApiEpisode["captionTracks"], language: "bn" | "en"): string {
  const track = tracks?.find((entry) => entry.language === language);
  return track?.providerReference ?? "";
}

function toRow(episode: ApiEpisode): AdminEpisodeRow {
  return {
    id: episode.id,
    title: episode.title,
    description: episode.description ?? "",
    status: episode.status,
    researchItemId: episode.researchItemId,
    narrationLanguage: episode.narrationLanguage,
    accessLevel: episode.accessLevel,
    videoAssetId: episode.videoAssetId ?? "",
    durationSeconds: episode.durationSeconds ? String(episode.durationSeconds) : "",
    discipline: episode.discipline ?? "",
    notesEn: episode.notesEn ?? "",
    notesBn: episode.notesBn ?? "",
    editorialBrief: episode.editorialBrief ?? "",
    tags: (episode.tags ?? []).join(", "),
    captionEn: captionReference(episode.captionTracks, "en"),
    captionBn: captionReference(episode.captionTracks, "bn"),
    updatedAt: episode.updatedAt,
  };
}

/** Splits the comma-separated tag input into a trimmed, de-duplicated keyword list. */
function tagsFrom(value: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const raw of value.split(",")) {
    const tag = raw.trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }

  return tags;
}

/** The publish gate, mirrored from the service so the editor can explain what is still missing. */
function missingToPublish(row: AdminEpisodeRow): string[] {
  const missing: string[] = [];
  if (!row.videoAssetId.trim()) missing.push("video");
  if (!row.durationSeconds.trim()) missing.push("duration");
  if (!row.discipline.trim()) missing.push("discipline");
  if (!row.notesEn.trim()) missing.push("English notes");
  if (!row.notesBn.trim()) missing.push("Bangla notes");
  return missing;
}

function captionTracksFrom(row: AdminEpisodeRow) {
  const tracks: { language: "bn" | "en"; providerReference: string }[] = [];
  if (row.captionEn.trim()) tracks.push({ language: "en", providerReference: row.captionEn.trim() });
  if (row.captionBn.trim()) tracks.push({ language: "bn", providerReference: row.captionBn.trim() });
  return tracks;
}

/**
 * The Admin Console episode studio (`phase-one-prd.md` "Admin episode editor"). Staff link a source
 * paper, add the owned video asset, captions, and bilingual notes, save a draft, and publish it —
 * directly when their account self-publishes, or through review when an administrator has held their
 * account. A holder of `content-review` may publish any draft; a holder of `moderation` may take any
 * episode down (spec §5.4, §6.1). Every action calls the real `/api/episodes` routes, which enforce
 * the workflow, the ownership boundary, and the publish invariant.
 */
export function AdminEpisodesConsoleScreen({
  initialEpisodes,
  papers,
  staff,
  canPrepare,
  canReview,
  canRemove,
}: {
  initialEpisodes: AdminEpisodeRow[];
  papers: AdminEpisodePaperOption[];
  staff: AdminStaffPreference[];
  canPrepare: boolean;
  canReview: boolean;
  canRemove: boolean;
}) {
  const { showToast } = useScholarOsChrome();
  const [episodes, setEpisodes] = useState(initialEpisodes);
  const [staffList, setStaffList] = useState(staff);
  const [savingPreferenceId, setSavingPreferenceId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialEpisodes[0]?.id ?? null);
  const [draft, setDraft] = useState<AdminEpisodeRow | null>(initialEpisodes[0] ?? null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [takedownOpen, setTakedownOpen] = useState(false);
  const [takedownReason, setTakedownReason] = useState("");
  const [newDraft, setNewDraft] = useState({
    researchItemId: papers[0]?.id ?? "",
    title: "",
    narrationLanguage: "en" as "bn" | "en",
  });

  const paperTitles = useMemo(
    () => new Map(papers.map((paper) => [paper.id, paper.title])),
    [papers],
  );

  function select(row: AdminEpisodeRow) {
    setSelectedId(row.id);
    setDraft(row);
    setTakedownOpen(false);
    setTakedownReason("");
  }

  function upsertRow(row: AdminEpisodeRow) {
    setEpisodes((prev) => prev.map((entry) => (entry.id === row.id ? row : entry)));
    // Only refresh the editor when the response belongs to the episode it is currently showing —
    // otherwise a slow save of episode A would clobber a draft the user switched to (B).
    setDraft((current) => (current && current.id === row.id ? row : current));
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();

    if (!newDraft.researchItemId || !newDraft.title.trim()) {
      showToast("A source paper and a title are required to start a draft.", "warning");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/episodes", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...newDraft, status: "draft" }),
      });

      if (!response.ok) {
        showToast("Could not create the episode draft.", "warning");
        return;
      }

      const payload = (await response.json()) as { episode: ApiEpisode };
      const row = toRow(payload.episode);
      setEpisodes((prev) => [row, ...prev]);
      select(row);
      setCreating(false);
      setNewDraft({ researchItemId: papers[0]?.id ?? "", title: "", narrationLanguage: "en" });
      showToast("Draft created. Add the video and notes.", "success");
    } catch {
      showToast("Network error while creating the draft.", "warning");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(nextStatus?: "draft" | "submitted") {
    if (!draft) {
      return;
    }

    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        researchItemId: draft.researchItemId,
        title: draft.title.trim(),
        narrationLanguage: draft.narrationLanguage,
        accessLevel: draft.accessLevel,
        updatedAt: draft.updatedAt,
        captionTracks: captionTracksFrom(draft),
      };

      // The owned video asset is the client's only video link; the server derives the provider and
      // delivery reference from it after checking the asset belongs to this episode's owner.
      if (draft.videoAssetId.trim()) body.videoAssetId = draft.videoAssetId.trim();
      if (draft.durationSeconds.trim()) body.durationSeconds = Number.parseInt(draft.durationSeconds, 10);
      if (draft.discipline.trim()) body.discipline = draft.discipline.trim();
      if (draft.description.trim()) body.description = draft.description.trim();
      if (draft.notesEn.trim()) body.notesEn = draft.notesEn.trim();
      if (draft.notesBn.trim()) body.notesBn = draft.notesBn.trim();
      if (draft.editorialBrief.trim()) body.editorialBrief = draft.editorialBrief.trim();
      body.tags = tagsFrom(draft.tags);
      if (nextStatus) body.status = nextStatus;

      const response = await fetch(`/api/episodes/${encodeURIComponent(draft.id)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        showToast("Could not save the episode. Reload and try again.", "warning");
        return;
      }

      const payload = (await response.json()) as { episode: ApiEpisode };
      upsertRow(toRow(payload.episode));
      showToast(nextStatus === "submitted" ? "Episode submitted for review." : "Episode saved.", "success");
    } catch {
      showToast("Network error while saving the episode.", "warning");
    } finally {
      setBusy(false);
    }
  }

  async function postLifecycleAction(
    path: "publish" | "unpublish",
    body?: Record<string, unknown>,
  ): Promise<void> {
    if (!draft) {
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(
        `/api/episodes/${encodeURIComponent(draft.id)}/${path}`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body ?? {}),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        showToast(payload?.error?.message ?? "The episode could not be updated.", "warning");
        return;
      }

      const payload = (await response.json()) as { episode: ApiEpisode };
      upsertRow(toRow(payload.episode));
      showToast(path === "publish" ? "Episode published to the catalog." : "Episode unpublished.", "success");
    } catch {
      showToast("Network error while updating the episode.", "warning");
    } finally {
      setBusy(false);
    }
  }

  async function handleTakedown() {
    if (!draft) {
      return;
    }

    if (!takedownReason.trim()) {
      showToast("A takedown reason is required.", "warning");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/episodes/${encodeURIComponent(draft.id)}/takedown`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: takedownReason.trim() }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        showToast(payload?.error?.message ?? "The episode could not be taken down.", "warning");
        return;
      }

      const payload = (await response.json()) as { episode: ApiEpisode };
      upsertRow(toRow(payload.episode));
      setTakedownOpen(false);
      setTakedownReason("");
      showToast("Episode taken down and removed from the catalog.", "success");
    } catch {
      showToast("Network error while taking down the episode.", "warning");
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(status: "under_review" | "published" | "changes_requested") {
    if (!draft) {
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/episodes/reviews/${encodeURIComponent(draft.id)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status,
          updatedAt: draft.updatedAt,
          ...(status === "changes_requested"
            ? { reviewNote: "Please verify the source citation and complete both note languages." }
            : {}),
        }),
      });

      if (!response.ok) {
        showToast("Could not record the review decision.", "warning");
        return;
      }

      const payload = (await response.json()) as { episode: ApiEpisode };
      upsertRow(toRow(payload.episode));
      showToast(
        status === "published" ? "Episode published to the catalog." : `Episode marked ${status}.`,
        "success",
      );
    } catch {
      showToast("Network error while recording the review.", "warning");
    } finally {
      setBusy(false);
    }
  }

  async function handlePreferenceToggle(authorId: string, holdForReview: boolean) {
    setSavingPreferenceId(authorId);
    try {
      const response = await fetch(`/api/episodes/preferences/${encodeURIComponent(authorId)}`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ holdForReview }),
      });

      if (!response.ok) {
        showToast("Could not update the review preference.", "warning");
        return;
      }

      setStaffList((prev) =>
        prev.map((member) => (member.id === authorId ? { ...member, holdForReview } : member)),
      );
      showToast(holdForReview ? "Submissions held for review." : "Self-publishing enabled.", "success");
    } catch {
      showToast("Network error while updating the review preference.", "warning");
    } finally {
      setSavingPreferenceId(null);
    }
  }

  const editable = draft ? EDITABLE_STATUSES.has(draft.status) : false;
  const reviewable = draft ? REVIEWABLE_STATUSES.has(draft.status) : false;
  const missing = draft ? missingToPublish(draft) : [];
  const takedownable = canRemove && draft !== null && draft.status !== "removed";

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Episode Studio
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Paper-backed episodes
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Link a source paper, add the owned video asset and captions, write the bilingual notes,
            then publish it directly — or, when your account is held for review, submit it to an
            administrator.
          </p>
        </div>

        {canPrepare && (
          <button
            type="button"
            onClick={() => setCreating((prev) => !prev)}
            className="px-4 py-2.5 rounded-xl bg-primary text-on-primary-container text-xs font-bold self-start md:self-auto"
          >
            {creating ? "Cancel" : "New episode draft"}
          </button>
        )}
      </div>

      {creating && canPrepare && (
        <form
          onSubmit={handleCreate}
          className="mb-6 p-5 rounded-2xl bg-surface-container border border-primary/30 grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <label className="flex flex-col gap-1 text-[11px] font-bold text-on-surface-variant">
            Source paper
            <select
              value={newDraft.researchItemId}
              onChange={(event) => setNewDraft((prev) => ({ ...prev, researchItemId: event.target.value }))}
              className="bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2"
            >
              {papers.length === 0 && <option value="">No published papers available</option>}
              {papers.map((paper) => (
                <option key={paper.id} value={paper.id}>
                  {paper.title}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-bold text-on-surface-variant">
            Episode title
            <input
              value={newDraft.title}
              onChange={(event) => setNewDraft((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="Why did the deep Atlantic circulation weaken?"
              className="bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-bold text-on-surface-variant">
            Narration language
            <select
              value={newDraft.narrationLanguage}
              onChange={(event) =>
                setNewDraft((prev) => ({ ...prev, narrationLanguage: event.target.value as "bn" | "en" }))
              }
              className="bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2"
            >
              <option value="en">English</option>
              <option value="bn">বাংলা</option>
            </select>
          </label>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold disabled:opacity-50"
            >
              Create draft
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 space-y-3">
          {episodes.length === 0 ? (
            <section className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
              No episodes yet. Create the first draft to get started.
            </section>
          ) : (
            episodes.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => select(row)}
                className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                  selectedId === row.id
                    ? "bg-surface-container-high border-primary/50"
                    : "bg-surface-container border-outline-variant/20 hover:border-primary/30"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-headline font-bold text-sm text-on-surface line-clamp-2">
                    {row.title}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase">
                    {row.status}
                  </span>
                  {row.accessLevel === "free" && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold">
                      Free
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-on-surface-variant mt-1">
                  {row.discipline || "No discipline"} · updated {row.updatedAt.slice(0, 10)}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="xl:col-span-7">
          {!draft ? (
            <section className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
              Select an episode to edit it.
            </section>
          ) : (
            <section className="p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline font-bold text-base text-on-surface">Source paper</h2>
                <span className="text-[11px] text-on-surface-variant">
                  {paperTitles.get(draft.researchItemId) ?? draft.researchItemId}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Video asset ID" value={draft.videoAssetId} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, videoAssetId: value })} placeholder="asset_…" />
                <Field label="Duration (seconds)" value={draft.durationSeconds} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, durationSeconds: value })} placeholder="420" />
                <Field label="Discipline" value={draft.discipline} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, discipline: value })} placeholder="oceanography" />
                <Field label="Tags (comma-separated)" value={draft.tags} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, tags: value })} placeholder="climate, oceans" />
                <Field label="Captions · English (VTT URL)" value={draft.captionEn} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, captionEn: value })} placeholder="/captions/episode.en.vtt" />
                <Field label="Captions · বাংলা (VTT URL)" value={draft.captionBn} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, captionBn: value })} placeholder="/captions/episode.bn.vtt" />
              </div>

              <p className="text-[10px] text-on-surface-variant">
                The video must be an asset you uploaded; linking another author&apos;s file is refused.
              </p>

              <div className="grid grid-cols-1 gap-3">
                <TextArea label="Public description" value={draft.description} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, description: value })} />
                <TextArea label="English notes" value={draft.notesEn} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, notesEn: value })} />
                <TextArea label="বাংলা নোট" value={draft.notesBn} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, notesBn: value })} />
                <TextArea label="Editorial brief (internal)" value={draft.editorialBrief} disabled={!editable}
                  onChange={(value) => setDraft({ ...draft, editorialBrief: value })} />
              </div>

              {editable && missing.length > 0 && (
                <p className="text-[11px] text-tertiary">
                  Before publishing: {missing.join(", ")}.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {editable && canPrepare && (
                  <>
                    <button type="button" disabled={busy} onClick={() => void handleSave()}
                      className="px-3.5 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface disabled:opacity-50">
                      Save draft
                    </button>
                    <button
                      type="button"
                      disabled={busy || missing.length > 0}
                      title={missing.length > 0 ? `Complete: ${missing.join(", ")}` : "Publish directly"}
                      onClick={() => void postLifecycleAction("publish")}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold disabled:opacity-50"
                    >
                      Publish
                    </button>
                    <button type="button" disabled={busy} onClick={() => void handleSave("submitted")}
                      className="px-3.5 py-2 rounded-xl bg-primary text-on-primary-container text-xs font-bold disabled:opacity-50">
                      Submit for review
                    </button>
                  </>
                )}

                {draft.status === "published" && (
                  <button type="button" disabled={busy} onClick={() => void postLifecycleAction("unpublish")}
                    className="px-3.5 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface disabled:opacity-50">
                    Unpublish
                  </button>
                )}

                {reviewable && canReview && (
                  <>
                    {draft.status === "submitted" && (
                      <button type="button" disabled={busy} onClick={() => void handleReview("under_review")}
                        className="px-3.5 py-2 rounded-xl bg-primary/15 text-primary text-xs font-bold disabled:opacity-50">
                        Claim
                      </button>
                    )}
                    <button type="button" disabled={busy} onClick={() => void handleReview("published")}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold disabled:opacity-50">
                      Approve &amp; publish
                    </button>
                    <button type="button" disabled={busy} onClick={() => void handleReview("changes_requested")}
                      className="px-3.5 py-2 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold disabled:opacity-50">
                      Request changes
                    </button>
                  </>
                )}

                {takedownable && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-expanded={takedownOpen}
                    onClick={() => setTakedownOpen((prev) => !prev)}
                    className="ml-auto px-3.5 py-2 rounded-xl bg-red-500/15 text-red-700 dark:text-red-400 text-xs font-bold disabled:opacity-50"
                  >
                    {takedownOpen ? "Cancel takedown" : "Take down"}
                  </button>
                )}
              </div>

              {takedownable && takedownOpen && (
                <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/5 space-y-2">
                  <label
                    htmlFor="takedown-reason"
                    className="block text-[11px] font-bold text-on-surface-variant"
                  >
                    Takedown reason (recorded in the audit ledger)
                  </label>
                  <textarea
                    id="takedown-reason"
                    rows={3}
                    value={takedownReason}
                    onChange={(event) => setTakedownReason(event.target.value)}
                    placeholder="Copyright claim, abusive material, or policy violation…"
                    className="w-full bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2"
                  />
                  <button
                    type="button"
                    disabled={busy || !takedownReason.trim()}
                    onClick={() => void handleTakedown()}
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50"
                  >
                    Confirm takedown
                  </button>
                </div>
              )}

              {draft.status === "removed" && (
                <p className="text-[11px] text-red-600 dark:text-red-400">
                  This episode has been taken down and can never be republished.
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      {canReview && (
        <section className="mt-6 p-5 sm:p-6 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface">Review preferences</h2>
          <p className="text-[11px] text-on-surface-variant mt-1">
            By default a scholar publishes directly once their episode is complete. Hold an account for
            review to route their submissions through you before publication.
          </p>

          {staffList.length === 0 ? (
            <p className="text-xs text-on-surface-variant mt-4">No staff accounts yet.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {staffList.map((member) => (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/15"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-on-surface">{member.displayName}</span>
                    <span className="block text-[10px] uppercase tracking-wide text-on-surface-variant mt-0.5">
                      {member.roles.join(" · ")}
                    </span>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] font-bold text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={member.holdForReview}
                      disabled={savingPreferenceId === member.id}
                      onChange={(event) => void handlePreferenceToggle(member.id, event.target.checked)}
                      className="h-4 w-4 rounded border-outline-variant/40"
                    />
                    Hold for review
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-[11px] font-bold text-on-surface-variant">
      {label}
      <input
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2 disabled:opacity-60"
      />
    </label>
  );
}

function TextArea({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-[11px] font-bold text-on-surface-variant">
      {label}
      <textarea
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface-container-low border border-outline-variant/25 text-on-surface text-xs rounded-xl px-3 py-2 disabled:opacity-60"
      />
    </label>
  );
}
