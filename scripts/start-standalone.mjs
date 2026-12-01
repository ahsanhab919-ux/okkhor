// Local production start for an `output: "standalone"` build. `next start` refuses to run against
// a standalone build, so mirror what the Docker runner does: co-locate `public/` and `.next/static/`
// next to the emitted `server.js`, then run it.
import { spawn } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standaloneDir = path.join(root, ".next", "standalone");
const serverEntry = path.join(standaloneDir, "server.js");

if (!existsSync(serverEntry)) {
  console.error("Standalone build not found. Run `npm run build` first.");
  process.exit(1);
}

const assets = [
  [path.join(root, "public"), path.join(standaloneDir, "public")],
  [path.join(root, ".next", "static"), path.join(standaloneDir, ".next", "static")],
];

for (const [from, to] of assets) {
  if (existsSync(from)) {
    cpSync(from, to, { recursive: true });
  }
}

// `next dev`/`next build` load `.env.local` from the project root, but a standalone build does not
// bundle it, so load it explicitly (same convention as the `db:*` scripts) to mirror local dev.
const child = spawn(
  process.execPath,
  [`--env-file-if-exists=${path.join(root, ".env.local")}`, serverEntry],
  {
    cwd: standaloneDir,
    stdio: "inherit",
    env: process.env,
  },
);

child.on("exit", (code) => process.exit(code ?? 0));
