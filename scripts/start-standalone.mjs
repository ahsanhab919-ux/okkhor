// Local production start for an `output: "standalone"` build. `next start` refuses to run against
// a standalone build, so mirror what the Docker runner does: co-locate `public/` and `.next/static/`
// next to the emitted `server.js`, then run it.
//
// In production, Cloudflare `workers/page-edge/src/nonce.ts` stamps the per-request CSP nonce onto
// `<script>` and `[nonce]` elements in statically-prerendered or ISR-cached HTML (`/` and
// `/scholars`) via `HTMLRewriter`. When running standalone locally without `page-edge` in front,
// this wrapper mirrors that behavior on `text/html` responses so cached HTML always carries the
// fresh nonce emitted by `middleware.ts` without weakening `script-src` or making Lane A/B routes
// dynamic.
import { spawn } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { decodeHtmlBody, extractCspNonce, stampHtmlNonces } from "./standalone-nonce.mjs";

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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function waitForPort(port, child, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const onExit = (code) => {
      reject(new Error(`Standalone server exited with code ${code ?? 1} before listening on 127.0.0.1:${port}`));
    };
    child.once("exit", onExit);

    const attempt = () => {
      if (child.exitCode !== null) {
        child.off("exit", onExit);
        reject(new Error(`Standalone server exited with code ${child.exitCode} before listening on 127.0.0.1:${port}`));
        return;
      }

      const socket = net.connect({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.end();
        child.off("exit", onExit);
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          child.off("exit", onExit);
          reject(new Error(`Timed out waiting for standalone server on 127.0.0.1:${port}`));
          return;
        }
        setTimeout(attempt, 100);
      });
    };
    attempt();
  });
}

/**
 * Warms the upstream App Router runtime, shared PostgreSQL pool, and Redis client via
 * `/api/health/ready` before opening the public proxy port. Without this warmup, Playwright's
 * `/api/health` probe passes before any DB/Redis connection exists and immediately unleashes 4
 * parallel workers against a cold pool.
 */
function waitForUpstreamReady(port, child, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve) => {
    const attempt = () => {
      if (child.exitCode !== null || Date.now() >= deadline) {
        resolve();
        return;
      }

      const req = http.get(
        {
          hostname: "127.0.0.1",
          port,
          path: "/api/health/ready",
          headers: { "x-real-ip": "127.0.0.1" },
          timeout: 5_000,
        },
        (res) => {
          res.resume();
          const status = res.statusCode ?? 0;
          // 200 (ready) or 503 (DB unconfigured in a DB-less local run) both mean Next.js handled
          // the route and completed its warmup pass; retry on transient 500/502 boot faults.
          if (status === 200 || status === 503) {
            resolve();
            return;
          }
          setTimeout(attempt, 150);
        },
      );

      req.on("timeout", () => {
        req.destroy();
        setTimeout(attempt, 150);
      });
      req.on("error", () => {
        setTimeout(attempt, 150);
      });
    };

    attempt();
  });
}

const publicPort = Number(process.env.PORT ?? "3000");
const publicHost = process.env.STANDALONE_HOST ?? "0.0.0.0";
const upstreamPort = await getFreePort();

// `next dev`/`next build` load `.env.local` from the project root, but a standalone build does not
// bundle it, so load it explicitly (same convention as the `db:*` scripts) to mirror local dev.
const child = spawn(
  process.execPath,
  [`--env-file-if-exists=${path.join(root, ".env.local")}`, serverEntry],
  {
    cwd: standaloneDir,
    stdio: "inherit",
    env: {
      ...process.env,
      HOSTNAME: "127.0.0.1",
      PORT: String(upstreamPort),
    },
  },
);

let proxyServer;

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    proxyServer?.close();
    child.kill(signal);
  });
}

child.on("exit", (code) => {
  proxyServer?.close();
  process.exit(code ?? 0);
});

await waitForPort(upstreamPort, child);
await waitForUpstreamReady(upstreamPort, child);

proxyServer = http.createServer((req, res) => {
  const forwardHeaders = { ...req.headers };
  const wantsHtml =
    (req.method === "GET" || req.method === "HEAD") &&
    typeof req.headers.accept === "string" &&
    req.headers.accept.includes("text/html");

  // Prefer uncompressed HTML from loopback `server.js`; compressed responses are still decoded below.
  if (wantsHtml) {
    forwardHeaders["accept-encoding"] = "identity";
  }

  const upstreamReq = http.request(
    {
      hostname: "127.0.0.1",
      port: upstreamPort,
      path: req.url,
      method: req.method,
      headers: forwardHeaders,
    },
    (upstreamRes) => {
      const contentType = String(upstreamRes.headers["content-type"] ?? "");
      const nonce = contentType.includes("text/html") ? extractCspNonce(upstreamRes.headers) : null;

      upstreamRes.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(502);
        }
        if (!res.writableEnded) {
          res.end();
        }
      });

      if (!nonce || req.method === "HEAD") {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
        return;
      }

      const chunks = [];
      upstreamRes.on("data", (chunk) => chunks.push(chunk));
      upstreamRes.on("end", () => {
        if (!upstreamRes.complete) {
          if (!res.headersSent) {
            res.writeHead(502);
          }
          if (!res.writableEnded) {
            res.end();
          }
          return;
        }

        const raw = Buffer.concat(chunks);
        const encoding = upstreamRes.headers["content-encoding"];
        let html = null;

        try {
          html = decodeHtmlBody(raw, encoding);
        } catch {
          html = null;
        }

        if (html === null) {
          res.writeHead(upstreamRes.statusCode ?? 200, upstreamRes.headers);
          res.end(raw);
          return;
        }

        const rewritten = stampHtmlNonces(html, nonce);
        const body = Buffer.from(rewritten, "utf8");
        const headers = { ...upstreamRes.headers };
        delete headers["content-encoding"];
        delete headers["transfer-encoding"];
        headers["content-length"] = String(body.byteLength);
        res.writeHead(upstreamRes.statusCode ?? 200, headers);
        res.end(body);
      });
    },
  );

  upstreamReq.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502);
    }
    if (!res.writableEnded) {
      res.end();
    }
  });

  res.on("close", () => {
    if (!res.writableEnded) {
      upstreamReq.destroy();
    }
  });

  req.pipe(upstreamReq);
});

proxyServer.listen(publicPort, publicHost, () => {
  console.log(`[start-standalone] listening on http://${publicHost}:${publicPort} (upstream :${upstreamPort})`);
});
