import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/membership-payments` retired by the WP-E consolidation; permanently redirects. */
export default async function AdminMembershipPaymentsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/membership-payments", searchParams);
}
