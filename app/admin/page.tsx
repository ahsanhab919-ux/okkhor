import { redirectToConsole } from "./_redirect-to-console";

/** `/admin` retired by the WP-E consolidation; permanently redirects to `/admin-console`. */
export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console", searchParams);
}
