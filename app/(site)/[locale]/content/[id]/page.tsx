import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  getPublishedItem,
  listPublishedItems,
  listPublishedItemsByTag,
} from "@/src/modules/content/application/content-service";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { ContentItemDetail } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { SaveItemButton } from "@/src/modules/library/ui/save-item-button";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const revalidate = 300;

/**
 * Lane B, on-demand ISR (`cacheable-public-surface.md` §6, ADR-012 Phase 2a). Item ids are minted at publish
 * time, so there is no build-known set to enumerate and this returns nothing — the whole point is to
 * avoid a database (or in-memory) read during the build. Exporting an empty array (rather than
 * omitting the export) is what makes Next.js 15.5.29 treat the segment as a blocking static render
 * instead of a fully dynamic one: the first request for an id renders and caches under `revalidate`,
 * and every later request is a cache hit. `dynamicParams` stays default (`true`), so an unseen id
 * still renders on demand rather than 404ing.
 */
export function generateStaticParams(): { id: string }[] {
  return [];
}

/**
 * `getPublishedItem` is read by both the page and `generateMetadata` in one request; React's `cache`
 * dedupes the lookup so the detail page still performs a single content read (`ADR-010`).
 */
const loadPublishedItem = cache(getPublishedItem);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const locale = await getLocaleFromParams(params);

  try {
    const item = await loadPublishedItem(id);
    // F4: `/content/{id}` and `/archive/{id}` render the same monograph, so the canonical points at
    // the `/archive` Watch surface (the one the catalogue links and the sitemap lists). The document
    // stays reachable; its `rel=canonical` and `og:url` consolidate the duplicate onto `/archive`.
    return buildPageMetadata({
      locale,
      path: `/archive/${id}`,
      title: `${item.title} · Okkhor`,
      description: item.abstract.slice(0, 160),
    });
  } catch {
    return { title: "Research Monograph · Okkhor" };
  }
}

/** The most senior role the author holds, shown as the expert-card subtitle. */
function roleLabel(roles: UserRole[], labels: Record<UserRole, string>) {
  if (roles.includes("admin")) {
    return labels.admin;
  }

  if (roles.includes("scholar")) {
    return labels.scholar;
  }

  return labels.learner;
}

type ContentDetailPageProps = {
  params: Promise<{ id: string; locale: string }>;
};

/**
 * The research-item detail, in the `okhor-new` consumer shell (`ADR-010`). It keeps the item, the
 * author expert card, the related rail, and the save toggle exactly as the archive service returns
 * them; the migration only swaps the legacy `marketing-shell`/`PublicTopNav` chrome for the shell
 * (navigation is the shell's now). Copy is resolved server-side (`ADR-002`).
 */
export default async function ContentDetailPage({ params }: ContentDetailPageProps) {
  const { id } = await params;
  const item = await loadPublishedItem(id).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });
  const [authorProfile, locale] = await Promise.all([
    item.authorId ? getPublicProfile(item.authorId) : Promise.resolve(undefined),
    getLocaleFromParams(params),
  ]);

  const roleLabels: Record<UserRole, string> = {
    learner: t(locale, "content.role.member"),
    scholar: t(locale, "content.role.scholar"),
    admin: t(locale, "content.role.admin"),
    super_admin: t(locale, "content.role.super_admin"),
  };

  // The rail mirrors Stitch's "Expand Your Horizons": the item's own tag first, topped up by the
  // newest items, and never including the item being read.
  const primaryTag = item.tags[0];
  const relatedCandidates = primaryTag
    ? await listPublishedItemsByTag(primaryTag, { limit: 6 })
    : (await listPublishedItems({ limit: 6 })).items;
  const relatedItems = relatedCandidates.filter((candidate) => candidate.id !== item.id).slice(0, 3);
  const author = authorProfile
    ? {
        id: authorProfile.id,
        displayName: authorProfile.displayName,
        roleLabel: roleLabel(authorProfile.roles, roleLabels),
      }
    : undefined;

  return (
    <ConsumerShellServer locale={locale}>
      <section className="max-w-5xl flex flex-col gap-6">
        <ContentItemDetail
          author={author}
          item={item}
          relatedItems={relatedItems}
          saveAction={
            <SaveItemButton
              itemId={item.id}
              labels={{
                signIn: t(locale, "library.save.signIn"),
                save: t(locale, "library.save.save"),
                saved: t(locale, "library.save.saved"),
                error: t(locale, "library.save.error"),
              }}
            />
          }
          labels={{
            categoryFallback: t(locale, "content.categoryFallback"),
            unpublished: t(locale, "content.unpublished"),
            readTime: t(locale, "content.detail.readTime"),
            published: t(locale, "content.detail.published"),
            viewSource: t(locale, "content.detail.viewSource"),
            overview: t(locale, "content.detail.overview"),
            abstract: t(locale, "content.detail.abstract"),
            expertContext: t(locale, "content.detail.expertContext"),
            viewProfile: t(locale, "content.detail.viewProfile"),
            related: t(locale, "content.detail.related"),
          }}
        />

        <p>
          <Link
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            href="/archive"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            {t(locale, "content.backToArchive")}
          </Link>
        </p>
      </section>
    </ConsumerShellServer>
  );
}
