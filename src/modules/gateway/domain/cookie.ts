// src/modules/gateway/domain/cookie.ts

/**
 * Reads one cookie value out of a raw `Cookie` header. The edge pipeline carries headers as a flat
 * `ReadonlyMap` and has no framework cookie parser, so both the auth gate and the session-refresh
 * hop read the header through here rather than each carrying their own copy.
 */
export function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }

  return undefined;
}

/** Serializes the one-shot silent-refresh marker cookie the hop sets on its redirect. */
export function authHopCookieHeader(name: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${name}=1; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Strict${secure}`;
}
