import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/communications` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminCommunicationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/communications", searchParams);
}
