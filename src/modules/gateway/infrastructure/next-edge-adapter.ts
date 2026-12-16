// src/modules/gateway/infrastructure/next-edge-adapter.ts
import { NextRequest, NextResponse } from "next/server";

import { REQUEST_ID_HEADER } from "@/src/shared/http/request-id";
import { resolveTrustedClientIp } from "../domain/client-ip";
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";

/**
 * The client IP the edge binds abuse controls to; empty when nothing resolvable (SP4 §6.4). The
 * trust decision lives in `domain/client-ip.ts`: the connection peer — `request.ip` when the
 * platform exposes it, otherwise the Caddy-overwritten `X-Real-IP` — is the default, and the
 * edge-injected `CF-Connecting-IP` wins only when that peer is a verified Cloudflare range, so a
 * forged `CF-Connecting-IP` from a direct-to-origin request is ignored. `X-Forwarded-For` is never
 * read.
 */
export function edgeClientIp(request: NextRequest): string {
  const socketIp = (request as unknown as { ip?: string }).ip;
  const peerIp = socketIp || request.headers.get("x-real-ip") || undefined;

  return resolveTrustedClientIp({
    peerIp,
    cfConnectingIp: request.headers.get("cf-connecting-ip") ?? undefined,
  });
}

/** Maps a NextRequest into the framework-free EdgeContext. Mints the correlation id here. */
export function toEdgeContext(request: NextRequest): EdgeContext {
  const { pathname, search, host, origin } = request.nextUrl;
  const headers = new Map<string, string>();
  request.headers.forEach((value, key) => headers.set(key.toLowerCase(), value));

  return {
    method: request.method,
    pathname,
    search,
    host,
    origin,
    headers,
    clientIp: edgeClientIp(request),
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: { originalPathname: pathname },
    requestId: crypto.randomUUID(),
  };
}

/** Projects an EdgeOutcome back onto a NextResponse, always echoing x-request-id + ctx.responseHeaders. */
export function toNextResponse(ctx: EdgeContext, outcome: EdgeOutcome): NextResponse {
  let response: NextResponse;

  if (outcome.kind === "respond") {
    const { status, body, redirectTo, headers } = outcome.response;

    if (redirectTo) {
      response = NextResponse.redirect(redirectTo, status);
    } else if (body !== undefined) {
      response = NextResponse.json(body, { status });
    } else {
      response = new NextResponse(null, { status });
    }

    Object.assign(ctx.responseHeaders, headers ?? {});
  } else {
    const requestHeaders = new Headers();
    for (const [key, value] of ctx.headers) requestHeaders.set(key, value);
    for (const [key, value] of Object.entries(ctx.forwardedRequestHeaders)) {
      requestHeaders.set(key, value);
    }
    response =
      ctx.pathname === ctx.meta.originalPathname
        ? NextResponse.next({ request: { headers: requestHeaders } })
        : NextResponse.rewrite(new URL(`${ctx.pathname}${ctx.search}`, ctx.origin), {
            request: { headers: requestHeaders },
          });
  }

  for (const [key, value] of Object.entries(ctx.responseHeaders)) response.headers.set(key, value);
  response.headers.set(REQUEST_ID_HEADER, ctx.requestId);

  return response;
}
