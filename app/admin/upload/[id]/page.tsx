import { redirectToConsole } from "../../_redirect-to-console";

type AdminUploadDetailPageProps = {
  params: Promise<{ id: string }>;
};

/** `/admin/upload/[id]` retired by the WP-E consolidation; permanently redirects. */
export default async function AdminUploadDetailPage({ params }: AdminUploadDetailPageProps) {
  const { id } = await params;
  await redirectToConsole(`/admin-console/upload/${id}`);
}
