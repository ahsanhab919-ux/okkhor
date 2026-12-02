import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("runtime image", () => {
  const dockerfile = readFileSync(join(process.cwd(), "Dockerfile"), "utf8");

  it("installs ffmpeg so the transcode runner can shell out to it", () => {
    expect(dockerfile).toMatch(/apk add[^\n]*ffmpeg/);
  });

  it("installs ffmpeg before switching to the unprivileged user", () => {
    expect(dockerfile.indexOf("ffmpeg")).toBeLessThan(dockerfile.indexOf("USER nextjs"));
  });
});
