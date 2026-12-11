import { buildContentSecurityPolicy, contentSecurityPolicyHeaderName } from "@platform/content-security-policy";

import { responseWithHeader } from "./fail-open";

interface NonceEnv {
  CSP_MODE: "off" | "report-only" | "enforce";
  CSP_ORIGINS: string;
}

function freshNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Injects a per-request nonce into the cached artifact (`cacheable-public-surface.md` §7.3, §13).
 * The artifact is shared, so the nonce cannot be baked in at render time; the edge adds it in flight
 * and names it in the CSP, which is the only way a statically-rendered page can carry a
 * `'strict-dynamic'` nonce policy.
 */
export async function injectNonce(response: Response, _request: Request, env: NonceEnv): Promise<Response> {
  if (env.CSP_MODE === "off" || !response.headers.get("Content-Type")?.includes("text/html")) return response;

  const nonce = freshNonce();
  const origins = env.CSP_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
  const withPolicy = responseWithHeader(
    response,
    contentSecurityPolicyHeaderName(env.CSP_MODE),
    buildContentSecurityPolicy(nonce, origins),
  );

  if (!withPolicy.body) return withPolicy;

  return new HTMLRewriter()
    .on("script", { element: (script) => { script.setAttribute("nonce", nonce); } })
    // Resource hints (`<link rel="preload">`) and any other nonce carrier are baked into the artifact
    // at build time. Rewriting only `<script>` left that build-time nonce in the body, so it matched
    // neither the CSP header nor the next request (§7): the resource is blocked under `enforce`, and
    // the shell is not byte-stable.
    .on("[nonce]", { element: (element) => { element.setAttribute("nonce", nonce); } })
    .transform(withPolicy);
}
