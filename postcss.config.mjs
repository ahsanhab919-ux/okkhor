/**
 * Tailwind 4 is consumed through its PostCSS plugin — the `@tailwindcss/vite` plugin used by
 * okhor-new is Vite-only. Only `app/(okhor)/theme.css` contains Tailwind directives; every other
 * stylesheet (`app/globals.css` included) is passed through untouched.
 *
 * Next.js applies its own default PostCSS plugins **only when no config file exists**
 * (`next/dist/build/webpack/config/blocks/css/plugins.js`), so declaring a config here would
 * otherwise silently drop `postcss-flexbugs-fixes` + `postcss-preset-env` (autoprefixer) for all
 * 46 existing routes. Both are re-declared below with exactly the options Next.js uses, so the
 * existing CSS pipeline keeps producing the same output as before.
 *
 * `browsers` mirrors Next.js's `MODERN_BROWSERSLIST_TARGET`
 * (`next/dist/shared/lib/modern-browserslist-target.js`) — the value Next passes when the project
 * has no `browserslist` config, which is the case here.
 *
 * @type {import("postcss-load-config").Config}
 */
const config = {
  plugins: [
    ["@tailwindcss/postcss", {}],
    ["next/dist/compiled/postcss-flexbugs-fixes", true],
    [
      "next/dist/compiled/postcss-preset-env",
      {
        browsers: ["chrome 64", "edge 79", "firefox 67", "opera 51", "safari 12"],
        autoprefixer: { flexbox: "no-2009" },
        stage: 3,
        features: { "custom-properties": false },
      },
    ],
  ],
};

export default config;
