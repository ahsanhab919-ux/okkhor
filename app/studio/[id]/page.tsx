import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getContentItem } from "@/src/modules/content/application/content-service";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";
import { getStudioViewer } from "../studio-session";

export const dynamic = "force-dynamic";

type StudioItemPageProps = {
  params: Promise<{ id: string }>;
};

export default async function StudioItemPage({ params }: StudioItemPageProps) {
  const { id } = await params;
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const item = await getContentItem(
    { id: viewer?.user.id ?? "", roles: viewer?.user.roles ?? [] },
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
    <section className="content-band">
      <header className="page-hero">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "studio.eyebrow")}</p>
          <h1 className="page-hero__title">{t(locale, "studio.edit.title")}</h1>
          <p className="page-hero__lead">{t(locale, "studio.edit.lead")}</p>
        </div>
        <Link className="inline-link" href="/studio">
          {t(locale, "studio.backToStudio")}
        </Link>
      </header>

      <ItemEditorForm item={item} labels={editorLabels} locale={locale} />
    </section>
  );
}
