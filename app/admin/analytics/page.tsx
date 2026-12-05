import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/analytics` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/analytics", searchParams);
}
