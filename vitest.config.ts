import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  // The repo root now carries a `postcss.config.mjs` (Tailwind 4 for the `app/(okhor)` shell).
  // It is written for Next.js's PostCSS loader, which resolves plugins through its own
  // `next/dist/compiled/*` specifiers — Vite cannot load those. Tests never assert on CSS, so an
  // inline empty plugin list is set here, which also stops Vite from searching for the config file.
  css: {
    postcss: { plugins: [] },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts", "src/**/*.tsx", "app/**/*.ts", "app/**/*.tsx"],
    },
  },
  oxc: {
    jsx: {
      runtime: "automatic",
    },
  },
});
