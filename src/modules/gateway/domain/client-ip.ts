// src/modules/gateway/domain/client-ip.ts

/**
 * Client-IP trust model (Item 4 — IP spoofing / trusted-edge validation).
 *
 * Production request path:
 *
 *   browser ──► Cloudflare edge ──► Caddy (origin reverse proxy) ──► Next app
 *
 * Two different addresses can describe "the client", and they are trustworthy for different
 * reasons:
 *
 *   - `CF-Connecting-IP` is the *real* client IP that only the Cloudflare edge injects. It is
 *     trusted ONLY when the immediate connection peer is a verified Cloudflare IP — i.e. the
 *     request genuinely arrived from the CF edge. A direct-to-origin request that forges
 *     `CF-Connecting-IP` is ignored because its peer address is not a Cloudflare range.
 *   - The connection peer is the actual TCP peer the app (or Caddy) observed. It is surfaced as
 *     `request.ip` when the platform exposes it, otherwise Caddy writes the verified peer into
 *     `X-Real-IP`. The peer cannot be set by an HTTP header the origin client controls, so it is
 *     always safe to bind abuse controls to it.
 *
 * `resolveTrustedClientIp` therefore returns the CF-injected real client IP in the common case
 * (request traversed Cloudflare) and the connection peer otherwise. `X-Forwarded-For` is never
 * read: it is fully client-controllable and would re-open the spoofing hole this module closes.
 *
 * This file is dependency-free (no `next/server`, no Node builtins) so it renders identically in
 * both the Edge and Node runtimes and can be unit-tested in a plain Node environment.
 */

/**
 * Cloudflare's published edge ranges. Keep this list in sync with:
 *   - https://www.cloudflare.com/ips-v4
 *   - https://www.cloudflare.com/ips-v6
 *
 * A stale list fails safe: an unrecognised (newer) CF range simply falls back to the connection
 * peer rather than trusting a raw `CF-Connecting-IP`. Refresh when Cloudflare announces IP changes.
 */
export const CLOUDFLARE_IPV4_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];

export const CLOUDFLARE_IPV6_RANGES = [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

/** Parses a dotted-quad IPv4 string into its unsigned 32-bit integer value, or `undefined`. */
export function parseIpv4(ip: string): number | undefined {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!match) return undefined;

  let value = 0;
  for (let octet = 1; octet <= 4; octet += 1) {
    const part = Number(match[octet]);
    if (part > 255) return undefined;
    value = value * 256 + part;
  }

  return value >>> 0;
}

function parseIpv4Cidr(cidr: string): { base: number; mask: number } | undefined {
  const slash = cidr.indexOf("/");
  if (slash === -1) return undefined;

  const base = parseIpv4(cidr.slice(0, slash));
  const prefix = Number(cidr.slice(slash + 1));
  if (base === undefined) return undefined;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return undefined;

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { base: (base & mask) >>> 0, mask };
}

function isCloudflareIpv4(ip: string): boolean {
  const value = parseIpv4(ip);
  if (value === undefined) return false;

  return CLOUDFLARE_IPV4_RANGES.some((cidr) => {
    const range = parseIpv4Cidr(cidr);
    return range !== undefined && ((value & range.mask) >>> 0) === range.base;
  });
}

/** Parses an IPv6 string into its eight 16-bit hextets, or `undefined` when malformed. */
function parseIpv6(ip: string): number[] | undefined {
  let text = ip.trim().toLowerCase();
  if (!text.includes(":")) return undefined;

  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);

  // Rewrite an embedded IPv4 tail (`::ffff:1.2.3.4`) into two hextets.
  if (text.includes(".")) {
    const lastColon = text.lastIndexOf(":");
    const embedded = parseIpv4(text.slice(lastColon + 1));
    if (embedded === undefined) return undefined;
    text = `${text.slice(0, lastColon)}:${(embedded >>> 16).toString(16)}:${(embedded & 0xffff).toString(16)}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return undefined;

  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];

  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - (head.length + tail.length);
    if (missing < 1) return undefined;
    groups = [...head, ...Array.from({ length: missing }, () => "0"), ...tail];
  } else {
    groups = head;
  }

  if (groups.length !== 8) return undefined;

  const hextets: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return undefined;
    hextets.push(parseInt(group, 16));
  }

  return hextets;
}

function isCloudflareIpv6(ip: string): boolean {
  const hextets = parseIpv6(ip);
  if (hextets === undefined) return false;

  return CLOUDFLARE_IPV6_RANGES.some((cidr) => {
    const slash = cidr.indexOf("/");
    if (slash === -1) return false;

    const base = parseIpv6(cidr.slice(0, slash));
    const prefix = Number(cidr.slice(slash + 1));
    if (base === undefined) return false;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) return false;

    const fullHextets = Math.floor(prefix / 16);
    const remainingBits = prefix % 16;

    for (let i = 0; i < fullHextets; i += 1) {
      if (hextets[i] !== base[i]) return false;
    }

    if (remainingBits > 0) {
      const mask = ((0xffff << (16 - remainingBits)) & 0xffff) >>> 0;
      if ((hextets[fullHextets] & mask) !== (base[fullHextets] & mask)) return false;
    }

    return true;
  });
}

/** Whether `ip` falls inside one of Cloudflare's published edge ranges (v4 or v6). */
export function isCloudflareIp(ip: string): boolean {
  if (typeof ip !== "string") return false;

  const value = ip.trim();
  if (!value) return false;

  return value.includes(":") ? isCloudflareIpv6(value) : isCloudflareIpv4(value);
}

/** A basic shape check: a well-formed IPv4 or IPv6 literal. Does not confirm routability. */
export function isValidIp(ip: string): boolean {
  if (typeof ip !== "string") return false;

  const value = ip.trim();
  if (!value) return false;

  return value.includes(":") ? parseIpv6(value) !== undefined : parseIpv4(value) !== undefined;
}

function normalize(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Resolves the client IP to key abuse controls on, given the connection peer and the raw
 * `CF-Connecting-IP` header (see the trust model at the top of this file).
 *
 *   1. Cloudflare peer + valid CF header → the CF-injected real client IP.
 *   2. Otherwise, a valid peer          → the connection peer (spoofable headers ignored).
 *   3. Otherwise, a valid CF header     → best effort, when no peer was observed at all.
 *   4. Otherwise                        → `""` (no resolvable identity).
 */
export function resolveTrustedClientIp(input: {
  peerIp?: string;
  cfConnectingIp?: string;
}): string {
  const peerIp = normalize(input.peerIp);
  const cfConnectingIp = normalize(input.cfConnectingIp);

  if (peerIp && isCloudflareIp(peerIp) && cfConnectingIp && isValidIp(cfConnectingIp)) {
    return cfConnectingIp;
  }

  if (peerIp && isValidIp(peerIp)) {
    return peerIp;
  }

  if (cfConnectingIp && isValidIp(cfConnectingIp)) {
    return cfConnectingIp;
  }

  return "";
}
