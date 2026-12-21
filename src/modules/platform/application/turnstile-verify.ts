import { NextResponse, type NextRequest } from "next/server";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;

export type TurnstileAction = "signup" | "login" | "scholar_verify" | "community_post";

export type TurnstileVerificationResult =
  | { ok: true; skipped?: boolean }
  | { ok: false; reason: string };

type SiteverifyApiResponse = {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

function readExpectedHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean),
  );
}

function readClientIp(request: NextRequest): string | undefined {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || undefined;
}

/**
 * Extracts the Turnstile token from a parsed JSON request body.
 * Accepts either `turnstileToken` or Cloudflare's canonical `cf-turnstile-response` field.
 */
export function extractTurnstileToken(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const raw = record.turnstileToken ?? record["cf-turnstile-response"];
  return typeof raw === "string" ? raw : undefined;
}

/**
 * Canonical server-side Cloudflare Turnstile Siteverify check.
 *
 * - When `TURNSTILE_SECRET` is unset (local dev without secrets / unit tests), verification is
 *   skipped so existing automated suites keep running cleanly.
 * - When `TURNSTILE_SECRET` is configured (QA `stg` / Production `prd`), verification **fails
 *   closed**: requires `success === true`, `action === expectedAction`, and an approved hostname
 *   from `TURNSTILE_HOSTNAMES`.
 */
export async function verifyTurnstileToken(input: {
  token: string | undefined;
  expectedAction: TurnstileAction;
  remoteIp?: string;
}): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret || process.env.TURNSTILE_ENFORCE === "0") {
    return { ok: true, skipped: true };
  }

  const expectedHostnames = readExpectedHostnames();
  if (
    typeof input.token !== "string" ||
    input.token.length === 0 ||
    input.token.length > MAX_TOKEN_LENGTH ||
    expectedHostnames.size === 0
  ) {
    return { ok: false, reason: "missing_or_invalid_token" };
  }

  let result: SiteverifyApiResponse;
  try {
    const params = new URLSearchParams({
      secret,
      response: input.token,
    });
    if (input.remoteIp) {
      params.set("remoteip", input.remoteIp);
    }

    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: params,
    });
    if (!response.ok) {
      return { ok: false, reason: `siteverify_http_${response.status}` };
    }
    result = (await response.json()) as SiteverifyApiResponse;
  } catch {
    return { ok: false, reason: "siteverify_unreachable" };
  }

  const hostname = typeof result.hostname === "string" ? result.hostname.toLowerCase() : "";
  if (!result.success || result.action !== input.expectedAction || !expectedHostnames.has(hostname)) {
    return { ok: false, reason: "verification_failed" };
  }

  return { ok: true };
}

/**
 * Convenience guard for Next.js Route Handlers: returns `null` when allowed, or a 403 JSON
 * `Response` when Turnstile verification fails.
 */
export async function enforceTurnstile(
  request: NextRequest,
  body: unknown,
  expectedAction: TurnstileAction,
): Promise<NextResponse | null> {
  const check = await verifyTurnstileToken({
    token: extractTurnstileToken(body),
    expectedAction,
    remoteIp: readClientIp(request),
  });

  if (check.ok) {
    return null;
  }

  return NextResponse.json(
    {
      error: {
        code: "TURNSTILE_VERIFICATION_FAILED",
        message: "Bot verification failed. Please complete the security check and try again.",
      },
    },
    { status: 403, headers: { "cache-control": "no-store" } },
  );
}
