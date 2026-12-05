import { redirectToConsole } from "../../_redirect-to-console";

type AdminCommunityThreadPageProps = {
  params: Promise<{ id: string }>;
};

/** `/admin/community/[id]` retired by the WP-E consolidation; permanently redirects. */
export default async function AdminCommunityThreadPage({
  params,
}: AdminCommunityThreadPageProps) {
  const { id } = await params;
  await redirectToConsole(`/admin-console/community/${id}`);
}
