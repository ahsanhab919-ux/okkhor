import { lookup } from "node:dns/promises";
import { connect } from "node:net";

import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * TEMPORARY dependency-egress diagnostic (`GET /api/health/egress`).
 *
 * Why it exists: on QA, `POST /api/payments/checkout` answers with **Cloudflare's own 502 page** —
 * no `via: 1.1 Caddy`, no CSP, no `x-request-id` — only when the handler actually calls the bKash
 * sandbox. The same credentials and payload succeed from a developer machine, general egress from
 * the container works (the R2 `head` in `/api/health/ready` reports `delivery: ok`), and the
 * process does not crash. That leaves the container's *outbound path to bKash* as the suspect, and
 * no interactive shell exists on QA to inspect it. This route moves that probe **inside the
 * container** so the real failure surfaces as JSON instead of a proxy error page.
 *
 * It is **read-only and secret-free**: it reports credential *presence* as booleans, never values,
 * and the `grant` step only mints a token (it creates no payment). It is deliberately public, like
 * its `/api/health` and `/api/health/ready` siblings, and must be **deleted once the QA defect is
 * fixed** — it is not part of the product's contract surface.
 *
 * `?step=` narrows the probe so a failure can be localized to a layer:
 *   - `echo`  — returns immediately (proves the route itself serves);
 *   - `dns`   — resolves the gateway host (surfaces ENOTFOUND and an IPv6-only answer);
 *   - `tcp`   — opens a raw TCP connection to host:443 (isolates connect/refused/timeout from TLS);
 *   - `grant` — POSTs `/tokenized/checkout/token/grant` (isolates TLS/HTTP from the socket);
 *   - omitted — runs `dns`, `tcp` and `grant` in order.
 */
const PROBE_TIMEOUT_MS = 10_000;

type Step = "echo" | "dns" | "tcp" | "grant";

const ALL_STEPS: Step[] = ["dns", "tcp", "grant"];

function resolveTarget(): { base: string; host: string; port: number } | null {
  const base = process.env.BKASH_BASE_URL?.trim();

  if (!base) {
    return null;
  }

  try {
    const url = new URL(base);

    return { base, host: url.hostname, port: url.port ? Number(url.port) : 443 };
  } catch {
    return null;
  }
}

function describeError(error: unknown): string {
  const err = error as NodeJS.ErrnoException;

  return `${err?.code ?? err?.name ?? "Error"}: ${err?.message ?? String(error)}`;
}

async function probeDns(host: string) {
  const startedAt = Date.now();

  try {
    const records = await lookup(host, { all: true });

    return { ok: true, ms: Date.now() - startedAt, records };
  } catch (error) {
    return { ok: false, ms: Date.now() - startedAt, error: describeError(error) };
  }
}

function probeTcp(host: string, port: number) {
  const startedAt = Date.now();

  return new Promise<{ ok: boolean; ms: number; error?: string }>((resolve) => {
    const socket = connect({ host, port });
    const finish = (result: { ok: boolean; ms: number; error?: string }) => {
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(PROBE_TIMEOUT_MS);
    socket.once("connect", () => finish({ ok: true, ms: Date.now() - startedAt }));
    socket.once("timeout", () =>
      finish({ ok: false, ms: Date.now() - startedAt, error: "ETIMEDOUT: no TCP connect within the probe window" }),
    );
    socket.once("error", (error) => finish({ ok: false, ms: Date.now() - startedAt, error: describeError(error) }));
  });
}

async function probeGrant(base: string) {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(`${base.replace(/\/+$/, "")}/tokenized/checkout/token/grant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        username: process.env.BKASH_USERNAME ?? "",
        password: process.env.BKASH_PASSWORD ?? "",
      },
      body: JSON.stringify({
        app_key: process.env.BKASH_APP_KEY ?? "",
        app_secret: process.env.BKASH_APP_SECRET ?? "",
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as { statusCode?: string } | null;

    return {
      ok: true,
      status: response.status,
      statusCode: payload?.statusCode ?? null,
      ms: Date.now() - startedAt,
    };
  } catch (error) {
    const cause = (error as { cause?: unknown }).cause;

    return {
      ok: false,
      ms: Date.now() - startedAt,
      error: describeError(error),
      cause: cause ? String(cause) : null,
    };
  } finally {
    clearTimeout(timer);
  }
}

function selectSteps(requested: string | null): Step[] {
  if (requested === "echo" || ALL_STEPS.includes(requested as Step)) {
    return [requested as Step];
  }

  return ALL_STEPS;
}

export async function GET(request: NextRequest) {
  const steps = selectSteps(request.nextUrl.searchParams.get("step"));
  const target = resolveTarget();
  const credentials = {
    username: Boolean(process.env.BKASH_USERNAME),
    password: Boolean(process.env.BKASH_PASSWORD),
    appKey: Boolean(process.env.BKASH_APP_KEY),
    appSecret: Boolean(process.env.BKASH_APP_SECRET),
  };

  const body: Record<string, unknown> = {
    target: target ? `${target.host}:${target.port}` : null,
    baseConfigured: Boolean(process.env.BKASH_BASE_URL),
    credentials,
    steps,
    checkedAt: new Date().toISOString(),
  };

  if (!target) {
    return NextResponse.json({ ...body, error: "BKASH_BASE_URL is missing or not a valid URL." }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }

  if (steps.includes("dns")) {
    body.dns = await probeDns(target.host);
  }

  if (steps.includes("tcp")) {
    body.tcp = await probeTcp(target.host, target.port);
  }

  if (steps.includes("grant")) {
    body.grant = await probeGrant(target.base);
  }

  return NextResponse.json(body, { status: 200, headers: { "Cache-Control": "no-store" } });
}
