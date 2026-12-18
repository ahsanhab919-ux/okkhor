// Local production start for an `output: "standalone"` build. `next start` refuses to run against
// a standalone build, so mirror what the Docker runner does: co-locate `public/` and `.next/static/`
// next to the emitted `server.js`, then run it.
//
// In production, Cloudflare `workers/page-edge/src/nonce.ts` stamps the per-request CSP nonce onto
// `<script>` tags in statically-prerendered Lane A/B HTML (`/` and `/scholars`) via `HTMLRewriter`.
// When running standalone locally without `page-edge` in front, this wrapper mirrors that behavior
// on `text/html` responses so static SSG pages carry the exact nonce emitted by `middleware.ts`
// without weakening `script-src` or making Lane A/B routes dynamic.
import { spawn } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

const CSP_NONCE_RE = /'nonce-([A-Za-z0-9+/_-]+={0,2})'/;

/** Extracts the CSP nonce from a response's CSP or CSP-Report-Only header, if present. */
function extractCspNonce(headers) {
  const csp = headers["content-security-policy"] ?? headers["content-security-policy-report-only"];
  if (typeof csp !== "string") return null;
  const match = csp.match(CSP_NONCE_RE);
  return match ? match[1] : null;
}

/** Stamps `nonce` onto every `<script>` tag that does not already carry one (mirrors page-edge). */
function stampHtmlScriptNonces(html, nonce) {
  return html.replace(/<script\b(?![^>]*\bnonce=)([^>]*)>/gi, `<script nonce="${nonce}"$1>`);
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

function waitForPort(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.end();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          reject(new Error(`Timed out waiting for standalone server on 127.0.0.1:${port}`));
          return;
        }
        setTimeout(attempt, 100);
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

await waitForPort(upstreamPort);

proxyServer = http.createServer((req, res) => {
  const forwardHeaders = { ...req.headers };
  const wantsHtml =
    (req.method === "GET" || req.method === "HEAD") &&
    typeof req.headers.accept === "string" &&
    req.headers.accept.includes("text/html");

  // Request uncompressed HTML from loopback `server.js` so we can stamp nonces without decoding.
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
      const isCompressed = Boolean(upstreamRes.headers["content-encoding"]);

      if (!nonce || isCompressed || req.method === "HEAD") {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
        return;
      }

      const chunks = [];
      upstreamRes.on("data", (chunk) => chunks.push(chunk));
      upstreamRes.on("end", () => {
        const html = Buffer.concat(chunks).toString("utf8");
        const rewritten = stampHtmlScriptNonces(html, nonce);
        const body = Buffer.from(rewritten, "utf8");
        const headers = { ...upstreamRes.headers };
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
    res.end();
  });

  req.pipe(upstreamReq);
});

proxyServer.listen(publicPort, publicHost, () => {
  console.log(`[start-standalone] listening on http://${publicHost}:${publicPort} (upstream :${upstreamPort})`);
});
