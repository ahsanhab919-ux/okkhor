import { redirectToConsole } from "../_redirect-to-console";

/** `/admin/upload` retired by the WP-E consolidation; permanently redirects to the console. */
export default async function AdminUploadPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await redirectToConsole("/admin-console/upload", searchParams);
}
