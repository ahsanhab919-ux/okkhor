import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/settings` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/settings", searchParams);
}
