import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { getOrganizationDetailBySlug } from "@/src/modules/discovery/infrastructure/discovery-store";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import { HeroFrame, PosterCard } from "@/src/modules/experience/ui/consumer/primitives";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { ConsumerShellServer } from "../../../../../consumer-shell-server";
import { getLocaleFromParams } from "../../../../../i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getOrganizationDetailBySlug(slug);
  if (!detail) {
    return { title: "Organization Research | Okkhor" };
  }
  return {
    title: `${detail.organization.name} Research | Okkhor`,
    description: detail.organization.focusSummary || `Research breakdowns analyzing published work from ${detail.organization.name}.`,
  };
}

export default async function OrganizationResearchPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);
  const detail = await getOrganizationDetailBySlug(slug);

  if (!detail) {
    notFound();
  }

  const { organization, researchItemIds } = detail;
  const items =
    researchItemIds.length > 0 ? await getPublishedItemsByIds(researchItemIds) : [];

  return (
    <ConsumerShellServer locale={locale}>
      <div className="mx-auto w-full max-w-[1188px] space-y-6 pb-16">
        <div>
          <Link
            href={localizePath(locale, "/archive")}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            Back to Watch
          </Link>
        </div>

        <HeroFrame
          eyebrow={organization.kind === "company" ? "INSIDE BIG TECH" : "UNIVERSITY RESEARCH"}
          title={organization.name}
          lead={organization.focusSummary}
        />

        {/* Mandatory non-affiliation transparency banner */}
        <div
          role="note"
          className="rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 py-3 text-xs text-on-surface-variant flex items-start gap-2"
        >
          <span aria-hidden className="material-symbols-outlined text-base text-primary shrink-0">
            info
          </span>
          <span>{organization.disclaimerText}</span>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-on-surface">
              No published episodes assigned to {organization.name} yet.
            </p>
            <p className="text-xs text-on-surface-variant">
              Browse the full Watch catalog while new research breakdowns are being produced.
            </p>
            <div className="pt-2">
              <Link
                href={localizePath(locale, "/archive")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary"
              >
                Explore Watch Catalog
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((item) => (
              <PosterCard
                key={item.id}
                href={localizePath(locale, `/archive/${item.id}`)}
                title={item.title}
                imageSrc={resolveResearchCover(item)}
                meta={item.tags[0] || organization.name}
              />
            ))}
          </div>
        )}
      </div>
    </ConsumerShellServer>
  );
}
