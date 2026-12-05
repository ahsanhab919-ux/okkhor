import { redirectToConsole } from "../../../_redirect-to-console";

type AdminContentReviewDetailPageProps = {
  params: Promise<{ id: string }>;
};

/** `/admin/content/review/[id]` retired by the WP-E consolidation; permanently redirects. */
export default async function AdminContentReviewDetailPage({
  params,
}: AdminContentReviewDetailPageProps) {
  const { id } = await params;
  await redirectToConsole(`/admin-console/content/${id}`);
}
