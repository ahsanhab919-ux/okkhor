import Link from "next/link";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";

export default async function MemberProfileNotFound() {
  const { locale, labels, navItems } = await getChromeContext();

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell">
        <section className="content-band">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "identity.memberNotFound.eyebrow")}</p>
              <h1>{t(locale, "identity.memberNotFound.title")}</h1>
            </div>
            <p>{t(locale, "identity.memberNotFound.lead")}</p>
          </div>

          <Link className="inline-link inline-link--featured" href="/content">
            {t(locale, "identity.memberNotFound.backToArchive")}
          </Link>
        </section>
      </main>
    </div>
  );
}
