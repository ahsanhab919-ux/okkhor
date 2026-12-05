import { redirectToConsole } from "../../_redirect-to-console";

/** `/admin/community/reports` retired by the WP-E consolidation; permanently redirects. */
export default async function AdminCommunityReportsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/community/reports", searchParams);
}
