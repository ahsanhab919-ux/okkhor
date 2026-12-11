import type { ReactNode } from "react";

import { AccountNav } from "@/src/modules/experience/ui/consumer";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

import { getLocaleFromParams } from "../../../i18n";

import { ConsumerShellServer } from "../../../consumer-shell-server";

/**
 * The Account & Identity Hub shell: every `/account/*` page renders inside the consumer shell with
 * the shared `AccountNav`. Copy is resolved server-side so the catalog never crosses the boundary.
 */
export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  return (
    <ConsumerShellServer locale={locale}>
      <AccountNav labels={buildAccountNavLabels(locale)} />
      {children}
    </ConsumerShellServer>
  );
}
