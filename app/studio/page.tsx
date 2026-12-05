import Link from "next/link";
import React from "react";

import { listContentItems } from "@/src/modules/content/application/content-service";
import { contentStatusLabel } from "@/src/modules/content/ui/content-status-labels";
import { t } from "@/src/modules/experience/i18n";
import { Icon } from "@/src/modules/experience/ui";

import { getLocale } from "../i18n";
import { getStudioViewer } from "./studio-session";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const items = viewer ? await listContentItems({ id: viewer.user.id, roles: viewer.user.roles }) : [];

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "studio.eyebrow")}</p>
          <h1 className="page-hero__title">{t(locale, "studio.index.title")}</h1>
          <p className="page-hero__lead">{t(locale, "studio.index.lead")}</p>
        </div>
        <Link className="button button--primary" href="/studio/new">
          {t(locale, "studio.index.newItem")}
        </Link>
      </header>

      {items.length === 0 ? (
        <p>{t(locale, "studio.index.empty")}</p>
      ) : (
        <div className="archive-grid">
          {items.map((item) => (
            <article key={item.id} className="archive-card">
              <div className="archive-card__body">
                <div>
                  <span className="pill">{contentStatusLabel(item.status, locale)}</span>
                </div>
                <h3>{item.title}</h3>
                <p lang="bn">{item.summaryBn}</p>
                <Link
                  className="inline-link"
                  href={item.status === "published" ? `/content/${item.id}` : `/studio/${item.id}`}
                >
                  {item.status === "published"
                    ? t(locale, "studio.index.readSummary")
                    : t(locale, "studio.index.openItem")}
                  <Icon className="icon-sm" name="arrow-right" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
