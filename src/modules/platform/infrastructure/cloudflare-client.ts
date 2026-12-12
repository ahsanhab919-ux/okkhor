import Cloudflare from "cloudflare";

export type CloudflareClientResult =
  | { configured: true; client: Cloudflare }
  | { configured: false; client: null };

/**
 * Server-only Cloudflare API client. The token is `CLOUDFLARE_APP_API_TOKEN`.
 * `CLOUDFLARE_API_TOKEN` is the edge-admin credential used for Worker deploy and
 * cache purge, and this helper does not read it.
 */
export function getCloudflareClient(): CloudflareClientResult {
  const apiToken = process.env.CLOUDFLARE_APP_API_TOKEN?.trim();

  if (!apiToken) {
    return { configured: false, client: null };
  }

  return {
    configured: true,
    client: new Cloudflare({ apiToken }),
  };
}
