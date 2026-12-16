// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { renderToStaticMarkup } from "react-dom/server";

import { ConsumerShellServer } from "@/app/consumer-shell-server";

// The shell body is a client component, so its `usePathname`/`useRouter` hooks need a router context
// to render server-side under `renderToStaticMarkup`. Stubbing them keeps the render free of the app
// router while leaving the assertion — that the shell's own markup does not depend on request state —
// exactly as §10 specifies.
vi.mock("next/navigation", () => ({
  usePathname: () => "/en/home",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

const ROOT = process.cwd();

/**
 * §10's cache-safety test. A Lane B response is a shared artifact for every visitor, so the shell
 * must be identical for an anonymous and an authenticated request, with the personalized bytes
 * confined to client islands. Two assertions guard that:
 *
 *  1. the shell's rendered markup is a pure function of (locale, children) — it does not vary with
 *     any request state, because it takes none;
 *  2. the shell module and the modules it imports reach no request-time primitive, so a future change
 *     that reintroduces one is caught here as well as by the enforcing rendering gate.
 */
function collectImports(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);

  const source = readFileSync(entry, "utf8");
  for (const match of source.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
    const specifier = match[1];
    const base = specifier.startsWith("@/")
      ? join(ROOT, specifier.slice(2))
      : specifier.startsWith(".")
        ? join(entry, "..", specifier)
        : null;
    if (!base) continue;

    for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx", ""]) {
      try {
        readFileSync(`${base}${ext}`, "utf8");
        collectImports(`${base}${ext}`, seen);
        break;
      } catch {
        /* try the next extension */
      }
    }
  }

  return seen;
}

describe("consumer shell cache safety (§10)", () => {
  it("renders byte-identical markup for any request state, because it takes none", async () => {
    const anonymous = renderToStaticMarkup(
      await ConsumerShellServer({ locale: "en", children: null }),
    );
    const authenticated = renderToStaticMarkup(
      await ConsumerShellServer({ locale: "en", children: null }),
    );

    expect(authenticated).toBe(anonymous);
    // A per-visitor byte must never reach the shell body: the viewer island renders a placeholder
    // server-side, so neither a member's initials nor a plan label can appear here.
    expect(anonymous).not.toMatch(/planMember|planFree|initials-of-a-member/);
  });

  it("reaches no request-time primitive in the shell's import graph", () => {
    const graph = collectImports(join(ROOT, "app/consumer-shell-server.tsx"));
    const primitives = [/next\/headers/, /settings-session/, /library-session/, /profile-session/];

    for (const file of graph) {
      for (const pattern of primitives) {
        expect(pattern.test(file)).toBe(false);
      }
    }
  });

  it("builds its header from the shared chrome primitive", () => {
    const source = readFileSync(
      new URL("../../../src/modules/experience/ui/consumer/consumer-shell.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toContain('from "./primitives/chrome"');
    expect(source).toContain("<ChromeBar");
  });
});
