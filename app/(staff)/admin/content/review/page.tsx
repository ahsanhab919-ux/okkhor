import { redirectToConsole } from "../../_redirect-to-console";

/** `/admin/content/review` retired by the WP-E consolidation; redirects into the content console. */
export default async function AdminContentReviewPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/content", searchParams);
}
