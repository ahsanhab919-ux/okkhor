import Link from "next/link";
import React from "react";

import { listContentItems } from "@/src/modules/content/application/content-service";
import { contentStatusLabel } from "@/src/modules/content/ui/content-status-labels";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n-cookie";
import { getStudioViewer } from "./studio-session";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const items = viewer
    ? await listContentItems({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims })
    : [];

  return (
    <section className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
            {t(locale, "studio.eyebrow")}
          </p>
          <h1 className="font-headline text-3xl font-extrabold text-on-surface mt-1">
            {t(locale, "studio.index.title")}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed mt-2 max-w-2xl">
            {t(locale, "studio.index.lead")}
          </p>
        </div>
        <Link
          className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 shrink-0"
          href="/studio/new"
        >
          {t(locale, "studio.index.newItem")}
        </Link>
      </header>

      {items.length === 0 ? (
        <div className="p-10 rounded-2xl bg-surface-container border border-outline-variant/25 text-center">
          <span className="material-symbols-outlined text-4xl text-primary">auto_stories</span>
          <p className="text-sm text-on-surface-variant mt-2">{t(locale, "studio.index.empty")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl bg-surface-container border border-outline-variant/25 p-5 flex flex-col gap-3"
            >
              <span className="self-start px-2.5 py-1 rounded-md bg-tertiary/15 text-tertiary text-[10px] font-bold uppercase tracking-widest">
                {contentStatusLabel(item.status, locale)}
              </span>
              <h3 className="font-headline font-bold text-lg text-on-surface">{item.title}</h3>
              <p className="text-sm text-on-surface-variant line-clamp-3" lang="bn">
                {item.summaryBn}
              </p>
              <Link
                className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline mt-auto"
                href={item.status === "published" ? `/content/${item.id}` : `/studio/${item.id}`}
              >
                {item.status === "published"
                  ? t(locale, "studio.index.readSummary")
                  : t(locale, "studio.index.openItem")}
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
