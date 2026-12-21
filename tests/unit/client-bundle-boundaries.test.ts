import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(process.cwd());

const FORBIDDEN_CLIENT_PACKAGES = new Set([
  "zod",
  "pg",
  "redis",
  "bcryptjs",
  "jose",
  "server-only",
]);

const FORBIDDEN_APP_BARRELS = [
  "@/src/modules/experience/ui/consumer",
  "@/src/modules/experience/ui/scholar-os",
  "@/src/modules/experience/ui/admin-console",
];

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function hasDirective(source: string, directive: "use client" | "use server"): boolean {
  const stripped = source.replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  return new RegExp(`^["']${directive}["']`).test(stripped);
}

function extractRuntimeImports(source: string): string[] {
  const imports: string[] = [];
  const staticRe =
    /(?:^|\n)\s*(?:import|export)\s+(?!type\b)([\s\S]*?)\s+from\s+["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = staticRe.exec(source)) !== null) {
    const clause = match[1].trim();
    const specifier = match[2];
    if (clause.startsWith("{") && clause.endsWith("}")) {
      const members = clause
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (members.length > 0 && members.every((m) => /^type\s+/.test(m))) {
        continue;
      }
    }
    imports.push(specifier);
  }
  const dynamicRe = /import\(\s*["']([^"']+)["']\s*\)/g;
  while ((match = dynamicRe.exec(source)) !== null) {
    imports.push(match[1]);
  }
  return imports;
}

function resolveLocalImport(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@platform/")) {
    base = path.join(ROOT, "src/modules/platform/domain", specifier.slice("@platform/".length));
  } else if (specifier.startsWith("@/")) {
    base = path.join(ROOT, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

describe("client bundle boundaries", () => {
  it("keeps Zod and server-only packages out of every client component import graph", () => {
    const files = [
      ...walkSourceFiles(path.join(ROOT, "app")),
      ...walkSourceFiles(path.join(ROOT, "src")),
    ];
    const clientEntries = files.filter((file) =>
      hasDirective(readFileSync(file, "utf8"), "use client"),
    );

    const violations: string[] = [];

    for (const entry of clientEntries) {
      const visited = new Set<string>([entry]);
      const queue: Array<{ file: string; chain: string[] }> = [
        { file: entry, chain: [path.relative(ROOT, entry)] },
      ];

      while (queue.length > 0) {
        const current = queue.shift()!;
        const source = readFileSync(current.file, "utf8");
        // Next.js strips `"use server"` bodies from client bundles and replaces them with RPC stubs.
        if (hasDirective(source, "use server")) {
          continue;
        }

        for (const specifier of extractRuntimeImports(source)) {
          if (
            specifier.startsWith("node:") ||
            specifier.startsWith("zod/") ||
            FORBIDDEN_CLIENT_PACKAGES.has(specifier)
          ) {
            violations.push([...current.chain, specifier].join(" -> "));
            continue;
          }

          const resolved = resolveLocalImport(current.file, specifier);
          if (resolved && !visited.has(resolved)) {
            visited.add(resolved);
            queue.push({
              file: resolved,
              chain: [...current.chain, path.relative(ROOT, resolved)],
            });
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("avoids monolithic UI barrel imports in app/ routes and layouts", () => {
    const appFiles = walkSourceFiles(path.join(ROOT, "app"));
    const barrelRe = new RegExp(
      `from\\s+["'](?:${FORBIDDEN_APP_BARRELS.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})["']`,
    );

    const violations: string[] = [];
    for (const file of appFiles) {
      const source = readFileSync(file, "utf8");
      if (barrelRe.test(source)) {
        violations.push(path.relative(ROOT, file));
      }
    }

    expect(violations).toEqual([]);
  });
});
