import type { ReactNode } from "react";

import { AccountNav } from "@/src/modules/experience/ui/consumer";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

import { getLocale } from "../../i18n";

import { ConsumerShellServer } from "../consumer-shell-server";

/**
 * The Account & Identity Hub shell: every `/account/*` page renders inside the consumer shell with
 * the shared `AccountNav`. Copy is resolved server-side so the catalog never crosses the boundary.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  return (
    <ConsumerShellServer>
      <AccountNav labels={buildAccountNavLabels(locale)} />
      {children}
    </ConsumerShellServer>
  );
}
