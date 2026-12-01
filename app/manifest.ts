import type { MetadataRoute } from "next";

// PWA manifest. Colours are the brand tokens from app/(okhor)/theme.css: the primary mark blue and
// the light "paper" surface. Icons are generated from the master mark by the brand build.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Okkhor | Learn Create Impact",
    short_name: "Okkhor",
    description:
      "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6fb",
    theme_color: "#1d4ed8",
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/brand/app-icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
