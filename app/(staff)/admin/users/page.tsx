import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/users` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/users", searchParams);
}
