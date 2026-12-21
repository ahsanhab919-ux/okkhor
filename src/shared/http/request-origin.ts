import type { NextRequest } from "next/server";

/**
 * The origin the browser used, for building absolute URLs a browser will follow. Next.js resolves
 * `request.nextUrl` from the forwarded host inside `middleware.ts`, but a Node route handler derives
 * it from the connection's own `Host` — behind Caddy + Cloudflare that is the internal container
 * address (`https://0.0.0.0:3000`), and any absolute URL built from it sends a real browser (or a
 * gateway that validates its callback host) to an unreachable host. The proxies always set
 * `X-Forwarded-Host` / `X-Forwarded-Proto` — the CSRF filter already trusts the former for its own
 * host check — so prefer them and fall back to `request.nextUrl.origin` for direct-to-app and local
 * development.
 */
export function resolveRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();

  if (!forwardedHost) {
    return request.nextUrl.origin;
  }

  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "");

  return `${proto}://${forwardedHost}`;
}
