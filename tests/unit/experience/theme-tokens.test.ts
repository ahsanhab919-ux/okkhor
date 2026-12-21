// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../../../app/theme.css", import.meta.url)), "utf8");

/** The declaration body of the first `<selector> {` block, up to its closing brace. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block is missing`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("\n}", start));
}

const dark = block(".dark");

describe("Disney+ token ramp", () => {
  it("repoints the dark ramp at the Disney+ product palette", () => {
    expect(dark).toContain("--okkhor-surface: #040714");
    expect(dark).toContain("--okkhor-surface-lowest: #040714");
    expect(dark).toContain("--okkhor-surface-container: #1a1d29");
    expect(dark).toContain("--okkhor-surface-highest: #31343e");
    expect(dark).toContain("--okkhor-on-surface: #f9f9f9");
    expect(dark).toContain("--okkhor-on-surface-variant: #c0c0c0");
    expect(dark).toContain("--okkhor-outline-variant: #31343e");
  });

  it("makes the primary role the white fill with black text", () => {
    expect(dark).toContain("--okkhor-primary: #f9f9f9");
    expect(dark).toContain("--okkhor-on-primary: #0b0c0f");
    expect(dark).toContain("--okkhor-primary-container: #e5e5e5");
  });

  it("carries the Disney+ accent blue in the secondary container", () => {
    expect(dark).toContain("--okkhor-secondary-container: #0072d2");
    expect(dark).toContain("--okkhor-on-secondary-container: #f9f9f9");
  });

  it("declares a success role in both schemes and maps it to the success utility", () => {
    expect(block(":root")).toContain("--okkhor-success: #15803d");
    expect(dark).toContain("--okkhor-success: #46d369");
    expect(block("@theme inline")).toContain("--color-success: var(--okkhor-success)");
  });

  it("keeps the high-contrast dark field darker than the Disney+ field", () => {
    expect(block(".dark.high-contrast")).toContain("--okkhor-surface: #000000");
  });
});
