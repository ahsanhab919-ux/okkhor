import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/ai` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminAiPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/ai", searchParams);
}
