import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/curriculum` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminCurriculumPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/curriculum", searchParams);
}
