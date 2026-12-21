/**
 * Cloudflare Images Transformations loader for `next/image`.
 *
 * Offloads image resizing and AVIF/WebP negotiation from the origin VPS CPU to Cloudflare's edge
 * PoPs (`/cdn-cgi/image/...`, already enabled on `okkhor.io` and included in the Starter Bundle).
 * Enabled when `NEXT_PUBLIC_CF_IMAGE_TRANSFORMATIONS=1` is set at build time; local dev and CI
 * stay on Next.js's built-in `/_next/image` optimizer unless explicitly opted in.
 */
export default function cloudflareImageLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  const q = quality ?? 75;
  if (src.startsWith("data:") || src.startsWith("blob:") || src.endsWith(".svg")) {
    return src;
  }

  const normalized = src.startsWith("/") ? src.slice(1) : src;
  return `/cdn-cgi/image/width=${width},quality=${q},format=auto/${normalized}`;
}
