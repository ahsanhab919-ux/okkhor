import { redirectToConsole } from "../../_redirect-to-console";

type AdminVerificationsDetailPageProps = {
  params: Promise<{ id: string }>;
};

/** `/admin/verifications/[id]` retired by the WP-E consolidation; redirects into scholars. */
export default async function AdminVerificationsDetailPage({
  params,
}: AdminVerificationsDetailPageProps) {
  const { id } = await params;
  await redirectToConsole(`/admin-console/scholars/${id}`);
}
