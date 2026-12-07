import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/verifications` retired by the WP-E consolidation; redirects into the scholars console. */
export default async function AdminVerificationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/scholars", searchParams);
}
