import Link from "next/link";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";

export default async function ContentItemNotFound() {
  const { locale, labels, navItems } = await getChromeContext();

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell">
        <section className="content-band">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "content.notFound.eyebrow")}</p>
              <h1>{t(locale, "content.notFound.title")}</h1>
            </div>
            <p>{t(locale, "content.notFound.lead")}</p>
          </div>

          <Link className="inline-link inline-link--featured" href="/archive">
            {t(locale, "content.backToArchive")}
          </Link>
        </section>
      </main>
    </div>
  );
}
