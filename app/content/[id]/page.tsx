import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import {
  getPublishedItem,
  listPublishedItems,
  listPublishedItemsByTag,
} from "@/src/modules/content/application/content-service";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { ContentItemDetail } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { Icon, PublicTopNav } from "@/src/modules/experience/ui";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { isItemSaved } from "@/src/modules/library/application/library-service";
import { SaveItemButton } from "@/src/modules/library/ui/save-item-button";

import { getLibraryViewer } from "../../library-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research Item | Okkhor",
};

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
  params: Promise<{ id: string }>;
};

export default async function ContentDetailPage({ params }: ContentDetailPageProps) {
  const { id } = await params;
  const item = await getPublishedItem(id).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });
  // An optional viewer: anonymous readers still get the page, with a sign-in affordance instead of
  // a save toggle (`library-slice.md` §8).
  const viewer = await getLibraryViewer();
  const [initialSaved, authorProfile, { locale, labels, navItems }] = await Promise.all([
    viewer ? isItemSaved(viewer.actor, item.id) : Promise.resolve(false),
    item.authorId ? getPublicProfile(item.authorId) : Promise.resolve(undefined),
    getChromeContext(),
  ]);

  const roleLabels: Record<UserRole, string> = {
    learner: t(locale, "content.role.member"),
    scholar: t(locale, "content.role.scholar"),
    admin: t(locale, "content.role.admin"),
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
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <ContentItemDetail
          author={author}
          item={item}
          relatedItems={relatedItems}
          saveAction={<SaveItemButton authenticated={Boolean(viewer)} initialSaved={initialSaved} itemId={item.id} />}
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
          <Link className="inline-link inline-link--featured" href="/archive">
            <Icon className="icon-sm" name="arrow-right" />
            {t(locale, "content.backToArchive")}
          </Link>
        </p>
      </main>
    </div>
  );
}
