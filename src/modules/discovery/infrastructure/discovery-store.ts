import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import {
  DEFAULT_EDITORIAL_COLLECTIONS,
  DEFAULT_ORGANIZATIONS,
  DEFAULT_WATCH_SECTIONS,
  type DiscoveryOrganization,
  type DiscoverySeason,
  type DiscoverySeries,
  type EditorialCollection,
  type EpisodeDiscoveryAssignment,
  type OrganizationKind,
  type ScholarIdentityType,
  type ScholarPersona,
  type SeriesStatus,
  type WatchDiscoveryCatalog,
  type WatchSectionConfig,
} from "../domain/discovery-types";

function hasPostgresDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function emptyFallbackCatalog(): WatchDiscoveryCatalog {
  return {
    sections: [...DEFAULT_WATCH_SECTIONS],
    collections: [...DEFAULT_EDITORIAL_COLLECTIONS],
    organizations: [...DEFAULT_ORGANIZATIONS],
    series: [],
    scholarPersonas: [],
    assignments: [],
  };
}

/**
 * Loads the full additive Watch Discovery catalog (sections, collections, organizations,
 * series/seasons, scholar personas, and per-episode multi-zone assignments).
 * Gracefully falls back to canonical defaults when Postgres is unavailable or not yet migrated.
 */
export async function getWatchDiscoveryCatalog(): Promise<WatchDiscoveryCatalog> {
  if (!hasPostgresDatabaseUrl()) {
    return emptyFallbackCatalog();
  }

  try {
    const pool = getSharedPostgresPool();
    const [
      sectionsRes,
      collectionsRes,
      orgsRes,
      seriesRes,
      seasonsRes,
      personasRes,
      epMetaRes,
      epColRes,
      epOrgRes,
      epDiscRes,
    ] = await Promise.all([
      pool.query<{
        section_key: string;
        label_en: string;
        label_bn: string;
        display_order: number;
        is_enabled: boolean;
        auto_hide_empty: boolean;
      }>(`SELECT section_key, label_en, label_bn, display_order, is_enabled, auto_hide_empty FROM watch_sections ORDER BY display_order ASC`),
      pool.query<{
        id: string;
        slug: string;
        title_en: string;
        title_bn: string;
        subtitle_en: string;
        subtitle_bn: string;
        badge_label: string | null;
        display_order: number;
        is_visible: boolean;
        auto_hide_empty: boolean;
      }>(`SELECT id, slug, title_en, title_bn, subtitle_en, subtitle_bn, badge_label, display_order, is_visible, auto_hide_empty FROM editorial_collections ORDER BY display_order ASC`),
      pool.query<{
        id: string;
        slug: string;
        name: string;
        kind: OrganizationKind;
        logo_url: string | null;
        focus_summary: string;
        disclaimer_text: string;
        display_order: number;
        is_active: boolean;
      }>(`SELECT id, slug, name, kind, logo_url, focus_summary, disclaimer_text, display_order, is_active FROM organizations WHERE is_active = true ORDER BY display_order ASC`),
      pool.query<{
        id: string;
        slug: string;
        title_en: string;
        title_bn: string;
        description_en: string;
        description_bn: string;
        collection_slug: string | null;
        discipline: string | null;
        cover_url: string | null;
        is_original: boolean;
        is_exclusive: boolean;
        status: SeriesStatus;
        display_order: number;
      }>(`SELECT id, slug, title_en, title_bn, description_en, description_bn, collection_slug, discipline, cover_url, is_original, is_exclusive, status, display_order FROM series WHERE status = 'published' ORDER BY display_order ASC`),
      pool.query<{
        id: string;
        series_id: string;
        season_number: number;
        title_en: string;
        title_bn: string;
      }>(`SELECT id, series_id, season_number, title_en, title_bn FROM seasons ORDER BY season_number ASC`),
      pool.query<{
        id: string;
        slug: string;
        name: string;
        role_title: string;
        identity_type: ScholarIdentityType;
        avatar_url: string | null;
        bio_en: string;
        bio_bn: string;
        is_spotlight: boolean;
        display_order: number;
      }>(`SELECT id, slug, name, role_title, identity_type, avatar_url, bio_en, bio_bn, is_spotlight, display_order FROM scholar_personas ORDER BY display_order ASC`),
      pool.query<{
        id: string;
        research_item_id: string;
        is_original: boolean;
        is_exclusive: boolean;
        exclusive_until: Date | null;
        series_id: string | null;
        season_id: string | null;
        episode_number: number | null;
        scholar_persona_id: string | null;
      }>(`SELECT id, research_item_id, is_original, is_exclusive, exclusive_until, series_id, season_id, episode_number, scholar_persona_id FROM episodes WHERE status = 'published'`),
      pool.query<{ episode_id: string; slug: string }>(
        `SELECT ec.episode_id, c.slug FROM episode_collections ec JOIN editorial_collections c ON c.id = ec.collection_id ORDER BY ec.sort_order ASC`,
      ),
      pool.query<{ episode_id: string; slug: string }>(
        `SELECT eo.episode_id, o.slug FROM episode_organizations eo JOIN organizations o ON o.id = eo.organization_id`,
      ),
      pool.query<{ episode_id: string; discipline_slug: string }>(
        `SELECT episode_id, discipline_slug FROM episode_disciplines`,
      ),
    ]);

    const previewClipByEp = new Map<string, string>();
    try {
      const previewRes = await pool.query<{ id: string; preview_clip_url: string | null }>(
        `SELECT id, preview_clip_url FROM episodes WHERE status = 'published' AND preview_clip_url IS NOT NULL`,
      );
      for (const row of previewRes.rows) {
        if (row.preview_clip_url?.trim()) {
          previewClipByEp.set(row.id, row.preview_clip_url.trim());
        }
      }
    } catch {
      // Column `preview_clip_url` may not exist yet before migration 20261221062000 applies.
    }

    const seasonsBySeries = new Map<string, DiscoverySeason[]>();
    for (const row of seasonsRes.rows) {
      const list = seasonsBySeries.get(row.series_id) ?? [];
      list.push({
        id: row.id,
        seriesId: row.series_id,
        seasonNumber: row.season_number,
        titleEn: row.title_en,
        titleBn: row.title_bn,
      });
      seasonsBySeries.set(row.series_id, list);
    }

    const colSlugsByEp = new Map<string, string[]>();
    for (const row of epColRes.rows) {
      const list = colSlugsByEp.get(row.episode_id) ?? [];
      list.push(row.slug);
      colSlugsByEp.set(row.episode_id, list);
    }

    const orgSlugsByEp = new Map<string, string[]>();
    for (const row of epOrgRes.rows) {
      const list = orgSlugsByEp.get(row.episode_id) ?? [];
      list.push(row.slug);
      orgSlugsByEp.set(row.episode_id, list);
    }

    const discSlugsByEp = new Map<string, string[]>();
    for (const row of epDiscRes.rows) {
      const list = discSlugsByEp.get(row.episode_id) ?? [];
      list.push(row.discipline_slug);
      discSlugsByEp.set(row.episode_id, list);
    }

    const sections: WatchSectionConfig[] =
      sectionsRes.rows.length > 0
        ? sectionsRes.rows.map((r) => ({
            sectionKey: r.section_key,
            labelEn: r.label_en,
            labelBn: r.label_bn,
            displayOrder: r.display_order,
            isEnabled: r.is_enabled,
            autoHideEmpty: r.auto_hide_empty,
          }))
        : [...DEFAULT_WATCH_SECTIONS];

    const collections: EditorialCollection[] =
      collectionsRes.rows.length > 0
        ? collectionsRes.rows.map((r) => ({
            id: r.id,
            slug: r.slug,
            titleEn: r.title_en,
            titleBn: r.title_bn,
            subtitleEn: r.subtitle_en,
            subtitleBn: r.subtitle_bn,
            badgeLabel: r.badge_label ?? undefined,
            displayOrder: r.display_order,
            isVisible: r.is_visible,
            autoHideEmpty: r.auto_hide_empty,
          }))
        : [...DEFAULT_EDITORIAL_COLLECTIONS];

    const organizations: DiscoveryOrganization[] =
      orgsRes.rows.length > 0
        ? orgsRes.rows.map((r) => ({
            id: r.id,
            slug: r.slug,
            name: r.name,
            kind: r.kind,
            logoUrl: r.logo_url ?? undefined,
            focusSummary: r.focus_summary,
            disclaimerText: r.disclaimer_text,
            displayOrder: r.display_order,
            isActive: r.is_active,
          }))
        : [...DEFAULT_ORGANIZATIONS];

    const series: DiscoverySeries[] = seriesRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      titleEn: r.title_en,
      titleBn: r.title_bn,
      descriptionEn: r.description_en,
      descriptionBn: r.description_bn,
      collectionSlug: r.collection_slug ?? undefined,
      discipline: r.discipline ?? undefined,
      coverUrl: r.cover_url ?? undefined,
      isOriginal: r.is_original,
      isExclusive: r.is_exclusive,
      status: r.status,
      displayOrder: r.display_order,
      seasons: seasonsBySeries.get(r.id) ?? [],
    }));

    const scholarPersonas: ScholarPersona[] = personasRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      roleTitle: r.role_title,
      identityType: r.identity_type,
      avatarUrl: r.avatar_url ?? undefined,
      bioEn: r.bio_en,
      bioBn: r.bio_bn,
      isSpotlight: r.is_spotlight,
      displayOrder: r.display_order,
    }));

    const assignments: EpisodeDiscoveryAssignment[] = epMetaRes.rows.map((r) => ({
      episodeId: r.id,
      researchItemId: r.research_item_id,
      isOriginal: r.is_original,
      isExclusive: r.is_exclusive,
      exclusiveUntil: r.exclusive_until ? r.exclusive_until.toISOString() : undefined,
      seriesId: r.series_id ?? undefined,
      seasonId: r.season_id ?? undefined,
      episodeNumber: r.episode_number ?? undefined,
      scholarPersonaId: r.scholar_persona_id ?? undefined,
      collectionSlugs: colSlugsByEp.get(r.id) ?? [],
      organizationSlugs: orgSlugsByEp.get(r.id) ?? [],
      extraDisciplines: discSlugsByEp.get(r.id) ?? [],
      previewClipUrl: previewClipByEp.get(r.id),
    }));

    return { sections, collections, organizations, series, scholarPersonas, assignments };
  } catch {
    return emptyFallbackCatalog();
  }
}

export async function getOrganizationDetailBySlug(slug: string): Promise<{
  organization: DiscoveryOrganization;
  researchItemIds: string[];
} | null> {
  const catalog = await getWatchDiscoveryCatalog();
  const normalized = slug.trim().toLowerCase();
  const organization = catalog.organizations.find((o) => o.slug === normalized);
  if (!organization) return null;

  const researchItemIds = catalog.assignments
    .filter((a) => a.organizationSlugs.includes(organization.slug))
    .map((a) => a.researchItemId);

  return { organization, researchItemIds };
}

export async function getSeriesDetailBySlug(slug: string): Promise<{
  series: DiscoverySeries;
  episodes: EpisodeDiscoveryAssignment[];
} | null> {
  const catalog = await getWatchDiscoveryCatalog();
  const normalized = slug.trim().toLowerCase();
  const series = catalog.series.find((s) => s.slug === normalized);
  if (!series) return null;

  const seasonOrder = new Map(series.seasons.map((s) => [s.id, s.seasonNumber]));
  const episodes = catalog.assignments
    .filter((a) => a.seriesId === series.id)
    .sort((a, b) => {
      const sa = a.seasonId ? (seasonOrder.get(a.seasonId) ?? 999) : 999;
      const sb = b.seasonId ? (seasonOrder.get(b.seasonId) ?? 999) : 999;
      if (sa !== sb) return sa - sb;
      return (a.episodeNumber ?? 999) - (b.episodeNumber ?? 999);
    });

  return { series, episodes };
}


export interface UpdateWatchSectionInput {
  sectionKey: string;
  displayOrder: number;
  isEnabled: boolean;
  autoHideEmpty: boolean;
}

export async function updateWatchSections(
  sections: UpdateWatchSectionInput[],
  updatedBy?: string,
): Promise<WatchSectionConfig[]> {
  if (!hasPostgresDatabaseUrl()) {
    return sections.map((s) => {
      const def = DEFAULT_WATCH_SECTIONS.find((d) => d.sectionKey === s.sectionKey);
      return {
        sectionKey: s.sectionKey,
        labelEn: def?.labelEn ?? s.sectionKey,
        labelBn: def?.labelBn ?? s.sectionKey,
        displayOrder: s.displayOrder,
        isEnabled: s.isEnabled,
        autoHideEmpty: s.autoHideEmpty,
      };
    });
  }

  const pool = getSharedPostgresPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const s of sections) {
      await client.query(
        `
          UPDATE watch_sections
          SET display_order = $2,
              is_enabled = $3,
              auto_hide_empty = $4,
              updated_at = now(),
              updated_by = $5
          WHERE section_key = $1
        `,
        [s.sectionKey, s.displayOrder, s.isEnabled, s.autoHideEmpty, updatedBy ?? null],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const catalog = await getWatchDiscoveryCatalog();
  return catalog.sections;
}

export interface UpsertSeriesInput {
  slug: string;
  titleEn: string;
  titleBn?: string;
  descriptionEn?: string;
  descriptionBn?: string;
  collectionSlug?: string | null;
  discipline?: string | null;
  isOriginal?: boolean;
  isExclusive?: boolean;
  status?: SeriesStatus;
  seasonCount?: number;
}

export async function upsertSeriesWithSeasons(input: UpsertSeriesInput): Promise<DiscoverySeries> {
  const normalizedSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const seasonCount = Math.max(1, Math.min(10, input.seasonCount ?? 1));

  if (!hasPostgresDatabaseUrl()) {
    return {
      id: `mem-series-${normalizedSlug}`,
      slug: normalizedSlug,
      titleEn: input.titleEn.trim(),
      titleBn: input.titleBn?.trim() ?? "",
      descriptionEn: input.descriptionEn?.trim() ?? "",
      descriptionBn: input.descriptionBn?.trim() ?? "",
      collectionSlug: input.collectionSlug ?? undefined,
      discipline: input.discipline ?? undefined,
      isOriginal: Boolean(input.isOriginal),
      isExclusive: Boolean(input.isExclusive),
      status: input.status ?? "published",
      displayOrder: 100,
      seasons: Array.from({ length: seasonCount }, (_, idx) => ({
        id: `mem-season-${normalizedSlug}-${idx + 1}`,
        seriesId: `mem-series-${normalizedSlug}`,
        seasonNumber: idx + 1,
        titleEn: `Season ${String(idx + 1).padStart(2, "0")}`,
        titleBn: `সিজন ${idx + 1}`,
      })),
    };
  }

  const pool = getSharedPostgresPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query<{ id: string }>(
      `
        INSERT INTO series (
          slug, title_en, title_bn, description_en, description_bn,
          collection_slug, discipline, is_original, is_exclusive, status, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
        ON CONFLICT (slug) DO UPDATE SET
          title_en = EXCLUDED.title_en,
          title_bn = EXCLUDED.title_bn,
          description_en = EXCLUDED.description_en,
          description_bn = EXCLUDED.description_bn,
          collection_slug = EXCLUDED.collection_slug,
          discipline = EXCLUDED.discipline,
          is_original = EXCLUDED.is_original,
          is_exclusive = EXCLUDED.is_exclusive,
          status = EXCLUDED.status,
          updated_at = now()
        RETURNING id
      `,
      [
        normalizedSlug,
        input.titleEn.trim(),
        input.titleBn?.trim() ?? "",
        input.descriptionEn?.trim() ?? "",
        input.descriptionBn?.trim() ?? "",
        input.collectionSlug ?? null,
        input.discipline ?? null,
        Boolean(input.isOriginal),
        Boolean(input.isExclusive),
        input.status ?? "published",
      ],
    );

    const seriesId = res.rows[0].id;
    for (let n = 1; n <= seasonCount; n += 1) {
      await client.query(
        `
          INSERT INTO seasons (series_id, season_number, title_en, title_bn)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (series_id, season_number) DO NOTHING
        `,
        [seriesId, n, `Season ${String(n).padStart(2, "0")}`, `সিজন ${n}`],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const detail = await getSeriesDetailBySlug(normalizedSlug);
  if (!detail) {
    throw new Error("Series could not be loaded after save.");
  }
  return detail.series;
}

export interface AssignEpisodeDiscoveryInput {
  isOriginal?: boolean;
  isExclusive?: boolean;
  exclusiveUntil?: string | null;
  seriesId?: string | null;
  seasonId?: string | null;
  episodeNumber?: number | null;
  scholarPersonaId?: string | null;
  collectionSlugs?: string[];
  organizationSlugs?: string[];
  extraDisciplines?: string[];
  sourceVerified?: boolean;
}

export async function assignEpisodeDiscovery(
  episodeId: string,
  input: AssignEpisodeDiscoveryInput,
  verifiedBy?: string,
): Promise<EpisodeDiscoveryAssignment | null> {
  if (!hasPostgresDatabaseUrl()) {
    return {
      episodeId,
      researchItemId: episodeId,
      isOriginal: Boolean(input.isOriginal),
      isExclusive: Boolean(input.isExclusive),
      exclusiveUntil: input.exclusiveUntil ?? undefined,
      seriesId: input.seriesId ?? undefined,
      seasonId: input.seasonId ?? undefined,
      episodeNumber: input.episodeNumber ?? undefined,
      scholarPersonaId: input.scholarPersonaId ?? undefined,
      collectionSlugs: input.collectionSlugs ?? [],
      organizationSlugs: input.organizationSlugs ?? [],
      extraDisciplines: input.extraDisciplines ?? [],
    };
  }

  const pool = getSharedPostgresPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const epRes = await client.query<{ id: string; research_item_id: string }>(
      `
        UPDATE episodes
        SET is_original = $2,
            is_exclusive = $3,
            exclusive_until = $4,
            series_id = $5,
            season_id = $6,
            episode_number = $7,
            scholar_persona_id = $8,
            updated_at = now()
        WHERE id = $1
        RETURNING id, research_item_id
      `,
      [
        episodeId,
        Boolean(input.isOriginal),
        Boolean(input.isExclusive),
        input.exclusiveUntil ?? null,
        input.seriesId ?? null,
        input.seasonId ?? null,
        input.episodeNumber ?? null,
        input.scholarPersonaId ?? null,
      ],
    );

    if (epRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const researchItemId = epRes.rows[0].research_item_id;

    if (input.collectionSlugs) {
      await client.query(`DELETE FROM episode_collections WHERE episode_id = $1`, [episodeId]);
      if (input.collectionSlugs.length > 0) {
        await client.query(
          `
            INSERT INTO episode_collections (episode_id, collection_id)
            SELECT $1, id FROM editorial_collections WHERE slug = ANY($2::text[])
            ON CONFLICT DO NOTHING
          `,
          [episodeId, input.collectionSlugs],
        );
      }
    }

    if (input.organizationSlugs) {
      await client.query(`DELETE FROM episode_organizations WHERE episode_id = $1`, [episodeId]);
      if (input.organizationSlugs.length > 0) {
        await client.query(
          `
            INSERT INTO episode_organizations (episode_id, organization_id)
            SELECT $1, id FROM organizations WHERE slug = ANY($2::text[])
            ON CONFLICT DO NOTHING
          `,
          [episodeId, input.organizationSlugs],
        );
      }
    }

    if (input.extraDisciplines) {
      await client.query(`DELETE FROM episode_disciplines WHERE episode_id = $1`, [episodeId]);
      for (const slug of input.extraDisciplines) {
        const clean = slug.trim().toLowerCase();
        if (!clean) continue;
        await client.query(
          `INSERT INTO episode_disciplines (episode_id, discipline_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [episodeId, clean],
        );
      }
    }

    if (typeof input.sourceVerified === "boolean") {
      await client.query(
        `
          UPDATE content_items
          SET source_verified_at = CASE WHEN $2 THEN now() ELSE NULL END,
              source_verified_by = CASE WHEN $2 THEN $3 ELSE NULL END,
              updated_at = now()
          WHERE id = $1
        `,
        [researchItemId, input.sourceVerified, verifiedBy ?? null],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const catalog = await getWatchDiscoveryCatalog();
  return catalog.assignments.find((a) => a.episodeId === episodeId) ?? null;
}

export interface UpsertOrganizationInput {
  slug: string;
  name: string;
  kind: OrganizationKind;
  focusSummary?: string;
  disclaimerText?: string;
  displayOrder?: number;
  isActive?: boolean;
}

/** Creates or updates a Big Tech company or University organization in `organizations`. */
export async function upsertOrganization(
  input: UpsertOrganizationInput,
): Promise<DiscoveryOrganization> {
  const cleanSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");
  const cleanName = input.name.trim();
  const kind: OrganizationKind = input.kind === "university" ? "university" : "company";
  const focusSummary = (input.focusSummary ?? "").trim();
  const disclaimerText =
    (input.disclaimerText ?? "").trim() ||
    "Independent research commentary by Okkhor. No official affiliation or endorsement is implied.";
  const displayOrder = Number.isFinite(input.displayOrder) ? Number(input.displayOrder) : 100;
  const isActive = input.isActive !== false;

  if (!hasPostgresDatabaseUrl()) {
    return {
      id: `mem-org-${cleanSlug}`,
      slug: cleanSlug,
      name: cleanName,
      kind,
      logoUrl: undefined,
      focusSummary,
      disclaimerText,
      displayOrder,
      isActive,
    };
  }

  const pool = getSharedPostgresPool();
  const res = await pool.query<{
    id: string;
    slug: string;
    name: string;
    kind: OrganizationKind;
    logo_url: string | null;
    focus_summary: string;
    disclaimer_text: string;
    display_order: number;
    is_active: boolean;
  }>(
    `
      INSERT INTO organizations (slug, name, kind, focus_summary, disclaimer_text, display_order, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name,
        kind = EXCLUDED.kind,
        focus_summary = EXCLUDED.focus_summary,
        disclaimer_text = EXCLUDED.disclaimer_text,
        display_order = EXCLUDED.display_order,
        is_active = EXCLUDED.is_active,
        updated_at = now()
      RETURNING id, slug, name, kind, logo_url, focus_summary, disclaimer_text, display_order, is_active
    `,
    [cleanSlug, cleanName, kind, focusSummary, disclaimerText, displayOrder, isActive],
  );

  const row = res.rows[0];
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    logoUrl: row.logo_url ?? undefined,
    focusSummary: row.focus_summary,
    disclaimerText: row.disclaimer_text,
    displayOrder: row.display_order,
    isActive: row.is_active,
  };
}

export interface UpdateCollectionInput {
  titleEn?: string;
  titleBn?: string;
  subtitleEn?: string;
  subtitleBn?: string;
  badgeLabel?: string | null;
  isVisible?: boolean;
}

/** Updates an existing editorial collection's bilingual titles, badge, or visibility. */
export async function updateEditorialCollection(
  slug: string,
  input: UpdateCollectionInput,
): Promise<EditorialCollection | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!hasPostgresDatabaseUrl()) {
    return null;
  }

  const pool = getSharedPostgresPool();
  const res = await pool.query<{
    id: string;
    slug: string;
    title_en: string;
    title_bn: string;
    subtitle_en: string;
    subtitle_bn: string;
    badge_label: string | null;
    display_order: number;
    is_visible: boolean;
    auto_hide_empty: boolean;
  }>(
    `
      UPDATE editorial_collections
      SET
        title_en = COALESCE($2, title_en),
        title_bn = COALESCE($3, title_bn),
        subtitle_en = COALESCE($4, subtitle_en),
        subtitle_bn = COALESCE($5, subtitle_bn),
        badge_label = CASE WHEN $6::boolean THEN $7 ELSE badge_label END,
        is_visible = COALESCE($8, is_visible),
        updated_at = now()
      WHERE slug = $1
      RETURNING id, slug, title_en, title_bn, subtitle_en, subtitle_bn, badge_label, display_order, is_visible, auto_hide_empty
    `,
    [
      cleanSlug,
      input.titleEn?.trim() || null,
      input.titleBn?.trim() || null,
      input.subtitleEn !== undefined ? input.subtitleEn.trim() : null,
      input.subtitleBn !== undefined ? input.subtitleBn.trim() : null,
      input.badgeLabel !== undefined,
      input.badgeLabel ?? null,
      typeof input.isVisible === "boolean" ? input.isVisible : null,
    ],
  );

  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  return {
    id: row.id,
    slug: row.slug,
    titleEn: row.title_en,
    titleBn: row.title_bn,
    subtitleEn: row.subtitle_en,
    subtitleBn: row.subtitle_bn,
    badgeLabel: row.badge_label ?? undefined,
    displayOrder: row.display_order,
    isVisible: row.is_visible,
    autoHideEmpty: row.auto_hide_empty,
  };
}

/** Deletes a Series by slug after detaching any linked episodes. */
export async function deleteSeriesBySlug(slug: string): Promise<boolean> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug || !hasPostgresDatabaseUrl()) return false;
  const pool = getSharedPostgresPool();
  const res = await pool.query(`SELECT id FROM series WHERE slug = $1 LIMIT 1`, [cleanSlug]);
  if (res.rowCount === 0) return false;
  const seriesId = res.rows[0].id as string;
  await pool.query(`UPDATE episodes SET series_id = NULL, season_id = NULL WHERE series_id = $1`, [seriesId]);
  const del = await pool.query(`DELETE FROM series WHERE id = $1`, [seriesId]);
  return (del.rowCount ?? 0) > 0;
}

/** Deletes an Organization by slug (cascade cleans episode_organizations). */
export async function deleteOrganizationBySlug(slug: string): Promise<boolean> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug || !hasPostgresDatabaseUrl()) return false;
  const pool = getSharedPostgresPool();
  const del = await pool.query(`DELETE FROM organizations WHERE slug = $1`, [cleanSlug]);
  return (del.rowCount ?? 0) > 0;
}

export interface CreateCollectionInput {
  slug: string;
  titleEn: string;
  titleBn?: string;
  subtitleEn?: string;
  subtitleBn?: string;
  badgeLabel?: string;
  displayOrder?: number;
  isVisible?: boolean;
}

/** Creates a new editorial collection for Watch discovery. */
export async function createEditorialCollection(
  input: CreateCollectionInput,
): Promise<EditorialCollection> {
  const cleanSlug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");
  const titleEn = input.titleEn.trim();
  const titleBn = (input.titleBn ?? "").trim() || titleEn;
  const subtitleEn = (input.subtitleEn ?? "").trim();
  const subtitleBn = (input.subtitleBn ?? "").trim();
  const badgeLabel = input.badgeLabel?.trim() || null;
  const displayOrder = Number.isFinite(input.displayOrder) ? Number(input.displayOrder) : 150;
  const isVisible = input.isVisible !== false;

  if (!hasPostgresDatabaseUrl()) {
    return {
      id: `mem-col-${cleanSlug}`,
      slug: cleanSlug,
      titleEn,
      titleBn,
      subtitleEn,
      subtitleBn,
      badgeLabel: badgeLabel ?? undefined,
      displayOrder,
      isVisible,
      autoHideEmpty: true,
    };
  }

  const pool = getSharedPostgresPool();
  const res = await pool.query<{
    id: string;
    slug: string;
    title_en: string;
    title_bn: string;
    subtitle_en: string;
    subtitle_bn: string;
    badge_label: string | null;
    display_order: number;
    is_visible: boolean;
    auto_hide_empty: boolean;
  }>(
    `
      INSERT INTO editorial_collections (slug, title_en, title_bn, subtitle_en, subtitle_bn, badge_label, display_order, is_visible, auto_hide_empty)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
      ON CONFLICT (slug) DO UPDATE SET
        title_en = EXCLUDED.title_en,
        title_bn = EXCLUDED.title_bn,
        subtitle_en = EXCLUDED.subtitle_en,
        subtitle_bn = EXCLUDED.subtitle_bn,
        badge_label = EXCLUDED.badge_label,
        is_visible = EXCLUDED.is_visible,
        updated_at = now()
      RETURNING id, slug, title_en, title_bn, subtitle_en, subtitle_bn, badge_label, display_order, is_visible, auto_hide_empty
    `,
    [cleanSlug, titleEn, titleBn, subtitleEn, subtitleBn, badgeLabel, displayOrder, isVisible],
  );
  const row = res.rows[0];
  return {
    id: row.id,
    slug: row.slug,
    titleEn: row.title_en,
    titleBn: row.title_bn,
    subtitleEn: row.subtitle_en,
    subtitleBn: row.subtitle_bn,
    badgeLabel: row.badge_label ?? undefined,
    displayOrder: row.display_order,
    isVisible: row.is_visible,
    autoHideEmpty: row.auto_hide_empty,
  };
}
