import { permanentRedirect } from "next/navigation";

/** Query-string values a retired route forwards into the surviving `/admin-console` console. */
type ConsoleRedirectSearchParams = Record<string, string | string[] | undefined>;

/**
 * WP-E admin-console consolidation. Every retired `/admin/**` leaf page permanently redirects into
 * its surviving `/admin-console` counterpart. Forwarding the incoming query string keeps filter
 * state (status, role, cursors) working for existing links and indexed URLs.
 */
export async function redirectToConsole(
  target: string,
  searchParams?: Promise<ConsoleRedirectSearchParams>,
): Promise<never> {
  const params = (await searchParams) ?? {};
  const forwarded = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") {
      forwarded.set(key, value);
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        forwarded.append(key, entry);
      }
    }
  }

  const query = forwarded.toString();
  permanentRedirect(query ? `${target}?${query}` : target);
}
