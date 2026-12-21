"use client";

import { useState } from "react";

import type {
  WatchDiscoveryCatalog,
  WatchSectionConfig,
} from "@/src/modules/discovery/domain/discovery-types";

export interface AdminEpisodeOption {
  id: string;
  researchItemId: string;
  title: string;
  discipline?: string;
}

export function WatchDiscoveryAdminPanel({
  initialCatalog,
  episodes,
}: {
  initialCatalog: WatchDiscoveryCatalog;
  episodes: AdminEpisodeOption[];
}) {
  const [tab, setTab] = useState<
    "sections" | "assign" | "series" | "organizations" | "collections"
  >("sections");
  const [sections, setSections] = useState<WatchSectionConfig[]>(() =>
    [...initialCatalog.sections].sort((a, b) => a.displayOrder - b.displayOrder),
  );
  const [seriesList, setSeriesList] = useState(initialCatalog.series);
  const [orgList, setOrgList] = useState(initialCatalog.organizations);
  const [collectionList, setCollectionList] = useState(initialCatalog.collections);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Episode assignment form state
  const [selectedEpId, setSelectedEpId] = useState(episodes[0]?.id ?? "");
  const currentAssignment = initialCatalog.assignments.find((a) => a.episodeId === selectedEpId);
  const [isOriginal, setIsOriginal] = useState(currentAssignment?.isOriginal ?? false);
  const [isExclusive, setIsExclusive] = useState(currentAssignment?.isExclusive ?? false);
  const [selectedCollections, setSelectedCollections] = useState<string[]>(
    currentAssignment?.collectionSlugs ?? [],
  );
  const [selectedOrgs, setSelectedOrgs] = useState<string[]>(
    currentAssignment?.organizationSlugs ?? [],
  );
  const [selectedSeriesId, setSelectedSeriesId] = useState(currentAssignment?.seriesId ?? "");
  const [episodeNumber, setEpisodeNumber] = useState(
    currentAssignment?.episodeNumber ? String(currentAssignment.episodeNumber) : "",
  );
  const [sourceVerified, setSourceVerified] = useState(true);

  // Create series form state
  const [seriesSlug, setSeriesSlug] = useState("");
  const [seriesTitleEn, setSeriesTitleEn] = useState("");
  const [seriesTitleBn, setSeriesTitleBn] = useState("");
  const [seriesCollection, setSeriesCollection] = useState("learning-series");
  const [seriesSeasons, setSeriesSeasons] = useState("1");
  const [seriesOriginal, setSeriesOriginal] = useState(true);

  // Create organization form state
  const [orgSlug, setOrgSlug] = useState("");
  const [orgName, setOrgName] = useState("");
  const [orgKind, setOrgKind] = useState<"company" | "university">("company");
  const [orgFocus, setOrgFocus] = useState("");

  // Create collection form state
  const [newColSlug, setNewColSlug] = useState("");
  const [newColTitleEn, setNewColTitleEn] = useState("");
  const [newColTitleBn, setNewColTitleBn] = useState("");

  function handleSelectEpisode(epId: string) {
    setSelectedEpId(epId);
    const existing = initialCatalog.assignments.find((a) => a.episodeId === epId);
    setIsOriginal(existing?.isOriginal ?? false);
    setIsExclusive(existing?.isExclusive ?? false);
    setSelectedCollections(existing?.collectionSlugs ?? []);
    setSelectedOrgs(existing?.organizationSlugs ?? []);
    setSelectedSeriesId(existing?.seriesId ?? "");
    setEpisodeNumber(existing?.episodeNumber ? String(existing.episodeNumber) : "");
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSections(next.map((s, idx) => ({ ...s, displayOrder: (idx + 1) * 10 })));
  }

  async function saveSections() {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/discovery/sections", {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sections: sections.map((s, idx) => ({
            sectionKey: s.sectionKey,
            displayOrder: (idx + 1) * 10,
            isEnabled: s.isEnabled,
            autoHideEmpty: s.autoHideEmpty,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to save section order.");
      setStatusMessage("Saved Watch page section order and visibility.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not save sections.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEpisodeAssignment() {
    if (!selectedEpId) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const seriesObj = seriesList.find((s) => s.id === selectedSeriesId);
      const res = await fetch(`/api/admin/discovery/episodes/${encodeURIComponent(selectedEpId)}`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          isOriginal,
          isExclusive,
          collectionSlugs: selectedCollections,
          organizationSlugs: selectedOrgs,
          seriesId: selectedSeriesId || null,
          seasonId: seriesObj?.seasons[0]?.id ?? null,
          episodeNumber: episodeNumber ? Number.parseInt(episodeNumber, 10) : null,
          sourceVerified,
        }),
      });
      if (!res.ok) throw new Error("Failed to save episode discovery assignments.");
      setStatusMessage("Saved multi-zone assignments for episode (zero duplication).");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not assign episode.");
    } finally {
      setBusy(false);
    }
  }

  async function createSeries() {
    if (!seriesSlug.trim() || !seriesTitleEn.trim()) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/discovery/series", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: seriesSlug,
          titleEn: seriesTitleEn,
          titleBn: seriesTitleBn,
          collectionSlug: seriesCollection,
          seasonCount: Number.parseInt(seriesSeasons, 10) || 1,
          isOriginal: seriesOriginal,
          status: "published",
        }),
      });
      if (!res.ok) throw new Error("Failed to create series.");
      const data = (await res.json()) as { series?: WatchDiscoveryCatalog["series"][number] };
      if (data.series) {
        setSeriesList((prev) => [...prev.filter((s) => s.slug !== data.series!.slug), data.series!]);
      }
      setSeriesSlug("");
      setSeriesTitleEn("");
      setSeriesTitleBn("");
      setStatusMessage("Series & seasons saved.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not create series.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOrganization() {
    if (!orgSlug.trim() || !orgName.trim()) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/discovery/organizations", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: orgSlug.trim(),
          name: orgName.trim(),
          kind: orgKind,
          focusSummary: orgFocus.trim(),
        }),
      });
      if (!res.ok) throw new Error("Failed to save organization.");
      const data = (await res.json()) as {
        organization?: WatchDiscoveryCatalog["organizations"][number];
      };
      if (data.organization) {
        setOrgList((prev) => [
          ...prev.filter((o) => o.slug !== data.organization!.slug),
          data.organization!,
        ]);
      }
      setOrgSlug("");
      setOrgName("");
      setOrgFocus("");
      setStatusMessage("Organization saved.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not save organization.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCollection(col: WatchDiscoveryCatalog["collections"][number]) {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/admin/discovery/collections/${encodeURIComponent(col.slug)}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            titleEn: col.titleEn,
            titleBn: col.titleBn,
            badgeLabel: col.badgeLabel ?? null,
            isVisible: col.isVisible,
          }),
        },
      );
      if (!res.ok) throw new Error("Failed to update collection.");
      setStatusMessage(`Updated collection "${col.titleEn}".`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not update collection.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSeries(slug: string) {
    if (!window.confirm(`Delete series "${slug}"? Linked episodes will be detached, not deleted.`)) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/admin/discovery/series?slug=${encodeURIComponent(slug)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete series.");
      setSeriesList((prev) => prev.filter((s) => s.slug !== slug));
      setStatusMessage(`Deleted series "${slug}".`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not delete series.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteOrganization(slug: string) {
    if (!window.confirm(`Delete organization "${slug}"?`)) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/admin/discovery/organizations?slug=${encodeURIComponent(slug)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete organization.");
      setOrgList((prev) => prev.filter((o) => o.slug !== slug));
      setStatusMessage(`Deleted organization "${slug}".`);
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not delete organization.");
    } finally {
      setBusy(false);
    }
  }

  async function createCollection() {
    if (!newColSlug.trim() || !newColTitleEn.trim()) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/discovery/collections", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: newColSlug.trim(),
          titleEn: newColTitleEn.trim(),
          titleBn: newColTitleBn.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed to create collection.");
      const data = (await res.json()) as {
        collection?: WatchDiscoveryCatalog["collections"][number];
      };
      if (data.collection) {
        setCollectionList((prev) => [
          ...prev.filter((c) => c.slug !== data.collection!.slug),
          data.collection!,
        ]);
      }
      setNewColSlug("");
      setNewColTitleEn("");
      setNewColTitleBn("");
      setStatusMessage("Collection created.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not create collection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline font-bold text-base text-on-surface">
            Watch Discovery Zones &amp; Series Manager
          </h2>
          <p className="text-xs text-on-surface-variant">
            Control section ordering, auto-hide empty rails, and multi-zone episode assignments without duplicating records.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-outline-variant/30 bg-surface-container-low p-1 gap-1">
          {(
            [
              ["sections", "Sections"],
              ["assign", "Assign Episode"],
              ["series", "Series"],
              ["organizations", "Organizations"],
              ["collections", "Collections"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                tab === key ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div role="status" className="rounded-xl bg-primary/10 border border-primary/30 px-3.5 py-2 text-xs font-semibold text-primary">
          {statusMessage}
        </div>
      )}

      {tab === "sections" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            {sections.map((section, idx) => (
              <div
                key={section.sectionKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[11px] font-bold text-on-surface-variant w-6">
                    {idx + 1}.
                  </span>
                  <span className="font-bold text-on-surface">{section.labelEn}</span>
                  <span className="text-on-surface-variant">({section.sectionKey})</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={section.isEnabled}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s) =>
                            s.sectionKey === section.sectionKey ? { ...s, isEnabled: e.target.checked } : s,
                          ),
                        )
                      }
                    />
                    Enabled
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={section.autoHideEmpty}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s) =>
                            s.sectionKey === section.sectionKey
                              ? { ...s, autoHideEmpty: e.target.checked }
                              : s,
                          ),
                        )
                      }
                    />
                    Auto-hide empty
                  </label>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label={`Move ${section.labelEn} up`}
                      className="rounded border border-outline-variant/30 px-2 py-0.5 text-[11px] font-bold disabled:opacity-35"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === sections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label={`Move ${section.labelEn} down`}
                      className="rounded border border-outline-variant/30 px-2 py-0.5 text-[11px] font-bold disabled:opacity-35"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveSections()}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
          >
            Save Section Order
          </button>
        </div>
      )}

      {tab === "assign" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-on-surface">Published Episode</span>
              <select
                value={selectedEpId}
                onChange={(e) => handleSelectEpisode(e.target.value)}
                className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
              >
                {episodes.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.title} {ep.discipline ? `(${ep.discipline})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap items-end gap-4 pb-2 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
                <input type="checkbox" checked={isOriginal} onChange={(e) => setIsOriginal(e.target.checked)} />
                Okkhor Original
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
                <input type="checkbox" checked={isExclusive} onChange={(e) => setIsExclusive(e.target.checked)} />
                Okkhor Exclusive
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
                <input type="checkbox" checked={sourceVerified} onChange={(e) => setSourceVerified(e.target.checked)} />
                Source Verified
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-on-surface">Discovery Zones (Multi-Select)</div>
            <div className="flex flex-wrap gap-2">
              {initialCatalog.collections.map((c) => {
                const active = selectedCollections.includes(c.slug);
                return (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() =>
                      setSelectedCollections((prev) =>
                        active ? prev.filter((s) => s !== c.slug) : [...prev, c.slug],
                      )
                    }
                    className={`rounded-full px-3 py-1 text-xs font-bold border transition-colors ${
                      active
                        ? "bg-primary text-on-primary border-primary"
                        : "bg-surface-container-low text-on-surface-variant border-outline-variant/30"
                    }`}
                  >
                    {c.titleEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-on-surface">Organizations (Big Tech &amp; Universities)</div>
            <div className="flex flex-wrap gap-1.5">
              {initialCatalog.organizations.map((org) => {
                const active = selectedOrgs.includes(org.slug);
                return (
                  <button
                    key={org.slug}
                    type="button"
                    onClick={() =>
                      setSelectedOrgs((prev) =>
                        active ? prev.filter((s) => s !== org.slug) : [...prev, org.slug],
                      )
                    }
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                      active
                        ? "bg-primary text-on-primary border-primary"
                        : "bg-surface-container-low text-on-surface-variant border-outline-variant/30"
                    }`}
                  >
                    {org.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-on-surface">Series (Optional)</span>
              <select
                value={selectedSeriesId}
                onChange={(e) => setSelectedSeriesId(e.target.value)}
                className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
              >
                <option value="">None</option>
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.titleEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold text-on-surface">Episode # in Season</span>
              <input
                type="number"
                min={1}
                value={episodeNumber}
                onChange={(e) => setEpisodeNumber(e.target.value)}
                placeholder="e.g. 1"
                className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busy || !selectedEpId}
            onClick={() => void saveEpisodeAssignment()}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
          >
            Save Episode Assignments
          </button>
        </div>
      )}

      {tab === "series" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Slug (e.g. understanding-llms)"
              value={seriesSlug}
              onChange={(e) => setSeriesSlug(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              placeholder="English Title (e.g. Understanding LLMs)"
              value={seriesTitleEn}
              onChange={(e) => setSeriesTitleEn(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              placeholder="Bangla Title (optional)"
              value={seriesTitleBn}
              onChange={(e) => setSeriesTitleBn(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <div className="flex items-center gap-2">
              <select
                value={seriesCollection}
                onChange={(e) => setSeriesCollection(e.target.value)}
                className="flex-1 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
              >
                <option value="learning-series">Learning Series</option>
                <option value="okkhor-originals">Okkhor Originals</option>
                <option value="career-micro-skills">Career &amp; Micro Skills</option>
              </select>
              <input
                type="number"
                min={1}
                max={10}
                value={seriesSeasons}
                onChange={(e) => setSeriesSeasons(e.target.value)}
                aria-label="Seasons"
                className="w-20 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface">
            <input type="checkbox" checked={seriesOriginal} onChange={(e) => setSeriesOriginal(e.target.checked)} />
            Mark as Okkhor Original Series
          </label>
          <div className="flex flex-wrap gap-2">
            {seriesList.map((s) => (
              <span
                key={s.slug}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant/30 bg-surface-container-low px-3 py-1 text-[11px] font-semibold text-on-surface"
              >
                <span>{s.titleEn}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteSeries(s.slug)}
                  aria-label={`Delete series ${s.titleEn}`}
                  className="text-error font-bold hover:underline ml-1"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div>
            <button
              type="button"
              disabled={busy || !seriesSlug.trim() || !seriesTitleEn.trim()}
              onClick={() => void createSeries()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
            >
              Create / Update Series
            </button>
          </div>
        </div>
      )}

      {tab === "organizations" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {orgList.map((org) => (
              <span
                key={org.slug}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant/30 bg-surface-container-low px-3 py-1 text-[11px] font-semibold text-on-surface"
              >
                <span>{org.name}</span>
                <span className="text-[10px] uppercase text-on-surface-variant">({org.kind})</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteOrganization(org.slug)}
                  aria-label={`Delete organization ${org.name}`}
                  className="text-error font-bold hover:underline ml-0.5"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Slug (e.g. anthropic or buet)"
              value={orgSlug}
              onChange={(e) => setOrgSlug(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              placeholder="Display Name (e.g. Anthropic or BUET)"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <select
              value={orgKind}
              onChange={(e) => setOrgKind(e.target.value as "company" | "university")}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            >
              <option value="company">Big Tech Company</option>
              <option value="university">University / Research Lab</option>
            </select>
            <input
              type="text"
              placeholder="Research Focus (e.g. AI Safety, Robotics)"
              value={orgFocus}
              onChange={(e) => setOrgFocus(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
          </div>
          <div>
            <button
              type="button"
              disabled={busy || !orgSlug.trim() || !orgName.trim()}
              onClick={() => void saveOrganization()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
            >
              Add / Update Organization
            </button>
          </div>
        </div>
      )}

      {tab === "collections" && (
        <div className="space-y-2.5">
          {collectionList.map((col) => (
            <div
              key={col.slug}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-xs"
            >
              <div className="md:col-span-2 font-mono text-[11px] font-bold text-on-surface-variant truncate">
                {col.slug}
              </div>
              <input
                type="text"
                value={col.titleEn}
                onChange={(e) =>
                  setCollectionList((prev) =>
                    prev.map((c) => (c.slug === col.slug ? { ...c, titleEn: e.target.value } : c)),
                  )
                }
                aria-label={`${col.slug} English title`}
                className="md:col-span-3 rounded-lg border border-outline-variant/30 bg-surface-container px-2.5 py-1.5 text-xs text-on-surface"
              />
              <input
                type="text"
                value={col.titleBn}
                onChange={(e) =>
                  setCollectionList((prev) =>
                    prev.map((c) => (c.slug === col.slug ? { ...c, titleBn: e.target.value } : c)),
                  )
                }
                aria-label={`${col.slug} Bangla title`}
                className="md:col-span-3 rounded-lg border border-outline-variant/30 bg-surface-container px-2.5 py-1.5 text-xs text-on-surface"
              />
              <label className="md:col-span-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-on-surface">
                <input
                  type="checkbox"
                  checked={col.isVisible}
                  onChange={(e) =>
                    setCollectionList((prev) =>
                      prev.map((c) =>
                        c.slug === col.slug ? { ...c, isVisible: e.target.checked } : c,
                      ),
                    )
                  }
                />
                Visible
              </label>
              <div className="md:col-span-2 text-right">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveCollection(col)}
                  className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </div>
          ))}
          <div className="pt-3 border-t border-outline-variant/15 grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              placeholder="New Slug (e.g. nobel-week)"
              value={newColSlug}
              onChange={(e) => setNewColSlug(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              placeholder="English Title"
              value={newColTitleEn}
              onChange={(e) => setNewColTitleEn(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <input
              type="text"
              placeholder="Bangla Title (optional)"
              value={newColTitleBn}
              onChange={(e) => setNewColTitleBn(e.target.value)}
              className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2 text-xs text-on-surface"
            />
            <button
              type="button"
              disabled={busy || !newColSlug.trim() || !newColTitleEn.trim()}
              onClick={() => void createCollection()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50"
            >
              Add Collection
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
