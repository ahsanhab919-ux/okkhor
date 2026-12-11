import { redirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

export const dynamic = "force-dynamic";

/** `/account` is an entry point only; the Hub opens on the profile tab. */
export default async function AccountIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  redirect(localizePath(locale, "/account/profile"));
}
