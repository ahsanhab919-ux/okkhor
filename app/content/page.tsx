import { permanentRedirect } from "next/navigation";

type ContentSearchParams = { cursor?: string; tag?: string };

/**
 * `/content` was a second public catalogue. IA consolidation (A9) makes `/archive` the one
 * canonical catalogue surface, so this route now permanently redirects there — forwarding the
 * `tag` and `cursor` it used to accept so existing links and indexed URLs keep working.
 */
export default async function ContentPage({
  searchParams,
}: {
  searchParams?: Promise<ContentSearchParams>;
}) {
  const params = (await (searchParams ?? Promise.resolve({}))) as ContentSearchParams;
  const forwarded = new URLSearchParams();
  if (params.tag) {
    forwarded.set("tag", params.tag);
  }
  if (params.cursor) {
    forwarded.set("cursor", params.cursor);
  }
  const qs = forwarded.toString();
  permanentRedirect(qs ? `/archive?${qs}` : "/archive");
}
