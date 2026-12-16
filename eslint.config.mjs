import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

const config = [
  {
    ignores: [
      "coverage/**",
      ".next/**",
      "node_modules/**",
      "shothik-verification/**",
      "ArtPlayer/**",
      "reference/**",
      "workers/**",
      // Playwright writes minified bundles here (`playwright-report/trace/uiMode.js`); they are
      // generated test artifacts (gitignored), never authored source, so they are not lintable.
      "playwright-report/**",
      "test-results/**",
    ],
  },
  {
    // The edge pipeline's domain + application layers must stay framework-free and Edge-runtime-safe
    // (ADR-001 / D2). Only the adapter (infrastructure/next-edge-adapter.ts) may import next/server, and
    // nothing under the pipeline may pull a Node-only dependency into the Edge middleware bundle.
    files: [
      "src/modules/gateway/domain/**/*.ts",
      "src/modules/gateway/application/**/*.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*"],
              message: "Keep the edge pipeline framework-free; import next/* only in the adapter.",
            },
            {
              group: ["node:*"],
              message: "Edge-runtime code must not import Node builtins.",
            },
            {
              group: ["jsonwebtoken", "pg", "redis"],
              message: "Node-only dependency; not allowed in the Edge pipeline.",
            },
          ],
        },
      ],
    },
  },
  ...compat.extends("next/core-web-vitals"),
];

export default config;
