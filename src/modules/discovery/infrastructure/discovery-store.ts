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
