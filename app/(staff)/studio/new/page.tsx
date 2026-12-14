import React from "react";

import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
import { StudioGateCard } from "@/src/modules/experience/ui/studio-gate";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";
import { getStudioViewer } from "../studio-session";

export const dynamic = "force-dynamic";

export default async function StudioNewItemPage() {
  const locale = await getLocale();
  const viewer = await getStudioViewer();

  if (!viewer || !canAuthor(viewer.claims)) {
    return <StudioGateCard locale={locale} signedIn={Boolean(viewer)} />;
  }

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
        title={t(locale, "studio.new.title")}
        lead={t(locale, "studio.new.lead")}
        actions={<SecondaryAction href="/studio">{t(locale, "studio.backToStudio")}</SecondaryAction>}
      />

      <ItemEditorForm labels={editorLabels} locale={locale} />
    </section>
  );
}
