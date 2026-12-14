import type { Metadata } from "next";
import { notFound } from "next/navigation";
import React, { cache } from "react";

import { getContentItem } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";
import { t } from "@/src/modules/experience/i18n";
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
import { StudioGateCard } from "@/src/modules/experience/ui/studio-gate";

import { getLocale } from "../../../i18n-cookie";
import { getStudioViewer } from "../studio-session";

export const dynamic = "force-dynamic";

type StudioItemPageProps = {
  params: Promise<{ id: string }>;
};

const loadViewer = cache(getStudioViewer);
const loadItem = cache(getContentItem);

export async function generateMetadata({ params }: StudioItemPageProps): Promise<Metadata> {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer || !canAuthor(viewer.claims)) {
    return { title: "Authoring Studio | Okkhor" };
  }

  try {
    const item = await loadItem({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims }, id);
    return { title: `${item.title} · Authoring Studio` };
  } catch {
    return { title: "Authoring Studio | Okkhor" };
  }
}

export default async function StudioItemPage({ params }: StudioItemPageProps) {
  const { id } = await params;
  const locale = await getLocale();
  const viewer = await loadViewer();

  if (!viewer || !canAuthor(viewer.claims)) {
    return <StudioGateCard locale={locale} signedIn={Boolean(viewer)} />;
  }

  const item = await loadItem(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    id,
  ).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const editorLabels: ItemEditorFormLabels = {
    error: t(locale, "content.editor.error"),
    lockedTitle: t(locale, "content.editor.lockedTitle"),
    lockedLead: t(locale, "content.editor.lockedLead"),
    reviewNote: t(locale, "content.editor.reviewNote"),
    backToStudio: t(locale, "content.editor.backToStudio"),
    headingEdit: t(locale, "content.editor.headingEdit"),
    headingNew: t(locale, "content.editor.headingNew"),
    lead: t(locale, "content.editor.lead"),
    fieldTitle: t(locale, "content.editor.title"),
    sourceLanguage: t(locale, "content.editor.sourceLanguage"),
    status: t(locale, "content.editor.status"),
    optionDraft: t(locale, "content.editor.optionDraft"),
    optionSubmitted: t(locale, "content.editor.optionSubmitted"),
    tags: t(locale, "content.editor.tags"),
    sourceUrl: t(locale, "content.editor.sourceUrl"),
    abstract: t(locale, "content.editor.abstract"),
    summaryBn: t(locale, "content.editor.summaryBn"),
    saving: t(locale, "content.editor.saving"),
    saveChanges: t(locale, "content.editor.saveChanges"),
    create: t(locale, "content.editor.create"),
    previewTitle: t(locale, "content.editor.previewTitle"),
    previewLead: t(locale, "content.editor.previewLead"),
    continueToStudio: t(locale, "content.editor.continueToStudio"),
  };

  return (
    <section className="space-y-8">
      <HeroFrame
        className="mb-6"
        eyebrow={t(locale, "studio.eyebrow")}
        title={t(locale, "studio.edit.title")}
        lead={t(locale, "studio.edit.lead")}
        actions={<SecondaryAction href="/studio">{t(locale, "studio.backToStudio")}</SecondaryAction>}
      />

      <ItemEditorForm item={item} labels={editorLabels} locale={locale} />
    </section>
  );
}
