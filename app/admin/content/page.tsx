import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/content` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminContentPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/content", searchParams);
}
