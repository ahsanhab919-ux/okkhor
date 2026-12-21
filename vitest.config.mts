import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/** Pure `.test.ts` files that touch browser globals (`window`, `document`, `localStorage`, hooks). */
const JSDOM_TS_TESTS = [
  "tests/unit/watch-state.test.ts",
  "tests/unit/watch-notes.test.ts",
  "tests/unit/use-live-events.test.ts",
  "tests/unit/experience/viewer-preferences.test.ts",
  "tests/unit/experience/theme.test.ts",
  "tests/unit/experience/watch-state-helpful.test.ts",
];

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      // The shared domain modules, under the same specifier the `page-edge` Worker resolves
      // (`workers/page-edge/vite.config.ts`), so a Worker unit test here and the Worker bundle read
      // the identical source rather than a vendored copy.
      "@platform": fileURLToPath(new URL("./src/modules/platform/domain", import.meta.url)),
    },
  },
  // The repo root now carries a `postcss.config.mjs` (Tailwind 4 for the public shell).
  // It is written for Next.js's PostCSS loader, which resolves plugins through its own
  // `next/dist/compiled/*` specifiers — Vite cannot load those. Tests never assert on CSS, so an
  // inline empty plugin list is set here, which also stops Vite from searching for the config file.
  css: {
    postcss: { plugins: [] },
  },
  test: {
    globals: true,
    pool: "threads",
    // jsdom + React render under v8 coverage instrumentation is materially slower than a plain
    // run; the 5s default is tight enough that a jsdom integration test can time out on a loaded
    // CI worker (observed on the watch-player recovery suite). 15s is a ceiling, not an expectation.
    testTimeout: 15000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          setupFiles: ["./vitest.setup.node.ts"],
          include: ["tests/**/*.test.ts"],
          exclude: JSDOM_TS_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
          include: ["tests/**/*.test.tsx", ...JSDOM_TS_TESTS],
        },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts", "src/**/*.tsx", "app/**/*.ts", "app/**/*.tsx"],
      // Baselines are the measured whole-repo coverage (statements 68.9 / branches 56.7 /
      // functions 64.1 / lines 69.4) rounded a few points down: enough headroom that ordinary
      // refactoring will not trip the gate, tight enough that a real coverage regression will.
      thresholds: {
        statements: 66,
        branches: 53,
        functions: 61,
        lines: 66,
      },
    },
  },
  oxc: {
    jsx: {
      runtime: "automatic",
    },
  },
});
