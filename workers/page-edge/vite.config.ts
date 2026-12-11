import { fileURLToPath } from "node:url";

import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

/**
 * The `@platform/*` alias points at the shared domain modules rather than a vendored copy, so the
 * Worker and the origin cannot drift apart (`cacheable-public-surface.md` §6.1). It mirrors the
 * `paths` entry in `tsconfig.json` so `tsc` and the bundler resolve the same specifier.
 */
const platformDomain = fileURLToPath(new URL("../../src/modules/platform/domain", import.meta.url));

export default defineConfig({
  plugins: [cloudflare({ viteEnvironment: { name: "worker" } })],
  resolve: {
    alias: {
      "@platform": platformDomain,
    },
  },
});
