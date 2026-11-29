import Link from "next/link";
import React from "react";

import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";

export const dynamic = "force-dynamic";

export default async function StudioNewItemPage() {
  const locale = await getLocale();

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
          <h1 className="page-hero__title">{t(locale, "studio.new.title")}</h1>
          <p className="page-hero__lead">{t(locale, "studio.new.lead")}</p>
        </div>
        <Link className="inline-link" href="/studio">
          {t(locale, "studio.backToStudio")}
        </Link>
      </header>

      <ItemEditorForm labels={editorLabels} locale={locale} />
    </section>
  );
}
