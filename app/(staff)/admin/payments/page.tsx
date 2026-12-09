import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/payments` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/payments", searchParams);
}
