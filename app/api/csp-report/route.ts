import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The largest report body that is ever parsed; anything longer is truncated before `JSON.parse`. */
const MAX_REPORT_BYTES = 16 * 1024;

type NormalizedViolation = {
  documentUri?: string;
  directive?: string;
  blockedUri?: string;
};

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];

  return typeof value === "string" ? value : undefined;
}

/**
 * Accepts either CSP report shape (SP4 §6.9): the legacy `report-uri` object `{ "csp-report": { … } }`
 * and the Reporting API array `[ { type: "csp-violation", body: { … } } ]`.
 */
function normalizeViolation(payload: unknown): NormalizedViolation | undefined {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const legacy = (payload as Record<string, unknown>)["csp-report"];

    if (legacy && typeof legacy === "object") {
      const record = legacy as Record<string, unknown>;

      return {
        documentUri: readString(record, "document-uri"),
        directive: readString(record, "violated-directive") ?? readString(record, "effective-directive"),
        blockedUri: readString(record, "blocked-uri"),
      };
    }
  }

  if (Array.isArray(payload)) {
    const first = payload.find(
      (entry) => entry && typeof entry === "object" && "body" in (entry as Record<string, unknown>),
    );

    if (first) {
      const record = (first as { body?: unknown }).body;

      if (record && typeof record === "object") {
        const body = record as Record<string, unknown>;

        return {
          documentUri: readString(body, "documentURL"),
          directive: readString(body, "effectiveDirective"),
          blockedUri: readString(body, "blockedURL"),
        };
      }
    }
  }

  return undefined;
}

/**
 * The CSP violation collector (SP4 §6.9): reads a bounded body, writes one structured log line, and
 * always answers `204`. It never throws — a broken report must not page anyone, and a reporting
 * endpoint must never feed back into an error the browser would report again.
 */
export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    const bounded = raw.length > MAX_REPORT_BYTES ? raw.slice(0, MAX_REPORT_BYTES) : raw;

    let parsed: unknown;
    try {
      parsed = JSON.parse(bounded);
    } catch {
      parsed = undefined;
    }

    const violation = normalizeViolation(parsed);
    if (violation) {
      console.warn("[security] csp_violation", JSON.stringify(violation));
    }
  } catch {
    // Intentionally swallowed: the collector is log-only and must always answer 204.
  }

  return new NextResponse(null, { status: 204 });
}
