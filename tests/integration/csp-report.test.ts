import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/csp-report/route";

function reportRequest(body: string, contentType: string) {
  return new NextRequest("http://localhost/api/csp-report", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

describe("CSP report collector", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs a legacy report-uri payload and answers 204", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(
      reportRequest(
        JSON.stringify({
          "csp-report": {
            "document-uri": "https://okkhor.io/",
            "violated-directive": "script-src",
            "blocked-uri": "https://evil.example/x.js",
          },
        }),
        "application/csp-report",
      ),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("[security] csp_violation", expect.stringContaining("evil.example"));
  });

  it("tolerates the Reporting API array form", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(
      reportRequest(
        JSON.stringify([
          {
            type: "csp-violation",
            body: {
              documentURL: "https://okkhor.io/",
              effectiveDirective: "img-src",
              blockedURL: "https://cdn.example/a.png",
            },
          },
        ]),
        "application/reports+json",
      ),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("[security] csp_violation", expect.stringContaining("cdn.example"));
  });

  it("answers 204 for a malformed body without throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(reportRequest("not-json", "application/csp-report"));

    expect(response.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });
});
