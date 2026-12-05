import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/scholars` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminScholarsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/scholars", searchParams);
}
