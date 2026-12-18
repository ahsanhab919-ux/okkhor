import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-41 — Production readiness probe, security headers, and CSP report endpoint.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-41 · Readiness probe and CSP reporting", () => {
  test("returns ready database status and accepts CSP violation reports", async ({ request }) => {
    const readyRes = await request.get("/api/health/ready");
    expect(readyRes.status()).toBe(200);
    const body = (await readyRes.json()) as { status?: string; database?: string };
    expect(body.status).toBe("ready");
    expect(body.database).toBe("connected");

    const cspRes = await request.post("/api/csp-report", {
      headers: { "content-type": "application/csp-report" },
      data: {
        "csp-report": {
          "document-uri": "https://qa.okkhor.io/",
          "violated-directive": "script-src",
          "blocked-uri": "https://example.com/blocked.js",
        },
      },
    });
    expect(cspRes.status()).toBeLessThan(400);
  });
});
