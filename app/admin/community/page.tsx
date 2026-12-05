import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/community` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminCommunityPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/community", searchParams);
}
