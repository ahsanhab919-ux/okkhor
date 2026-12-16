import Image from "next/image";

/**
 * The sign-in backdrop — Netflix's lit poster wall, rebuilt from Okkhor's own monograph covers.
 *
 * Netflix runs its auth screen against a tilted, edge-to-edge wall of title artwork under a wash
 * that is tinted with the brand's own colour and lit from one corner, so the canvas reads as
 * atmosphere rather than a flat fill. This is that composition from the archive's real covers: an
 * oversized, rotated mosaic sunk into the archive's ink-blue night and lit by a single cold bloom in
 * the upper left. The wall is deliberately not a grid of cards — the tiles are square-cornered and
 * tightly packed so they read as one continuous artwork surface, and the wall is scaled past the
 * viewport on every axis so no corner or seam ever surfaces in frame. Purely decorative, so the
 * whole layer is `aria-hidden` and ignores pointer events.
 */

/** The archive's six published covers, in the same set `cover-art.ts` resolves against. */
const AUTH_COVERS = [
  "/images/archive-hero.webp",
  "/images/archive-neural.webp",
  "/images/archive-vellum.webp",
  "/images/scholar-os-cover.webp",
  "/images/archive-ocean.webp",
  "/images/archive-biotech.webp",
];

/** Three repeats — enough tiles for the rotated wall to stay past the frame at every breakpoint. */
const AUTH_TILES = [...AUTH_COVERS, ...AUTH_COVERS, ...AUTH_COVERS];

export function AuthBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* The cover wall: over-sized, tilted, and centered so its edges never surface in-frame. */}
      <div className="absolute left-1/2 top-1/2 w-[210%] -translate-x-1/2 -translate-y-1/2 -rotate-6 sm:w-[180%] lg:w-[155%]">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {AUTH_TILES.map((src, index) => (
            <div key={`${src}-${index}`} className="relative aspect-[16/10] overflow-hidden">
              <Image
                alt=""
                aria-hidden
                className="object-cover"
                fill
                priority={index < 5}
                sizes="(max-width: 640px) 70vw, (max-width: 1024px) 45vw, 32vw"
                src={src}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Ink wash: black pulled over the wall, but a wash the covers still read through — the
          artwork is meant to be seen, sunk into the black rather than erased by it. The blue arrives
          on top as the accent. */}
      <div className="absolute inset-0 bg-black/45" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/25 to-black/88" />

      {/* Brand bloom: one saturated blue source in the upper left, the way Netflix bleeds its red
          across the corner. This is the colour the page is built around — bright and cold on black. */}
      <div className="absolute inset-0 bg-[radial-gradient(72%_68%_at_6%_-12%,rgba(37,99,235,0.42)_0%,rgba(29,78,216,0.14)_34%,rgba(0,0,0,0)_66%)]" />
      {/* A second, fainter blue low and right, so the black field has depth from two corners. */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_104%_112%,rgba(30,64,175,0.26)_0%,rgba(0,0,0,0)_58%)]" />

      {/* Column band: a soft, tinted trough down the middle so the centred fields stay legible
          without punching a black hole through the artwork. */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.08)_0%,rgba(0,0,0,0.48)_22%,rgba(0,0,0,0.68)_42%,rgba(0,0,0,0.68)_58%,rgba(0,0,0,0.48)_78%,rgba(0,0,0,0.08)_100%)]" />
    </div>
  );
}
