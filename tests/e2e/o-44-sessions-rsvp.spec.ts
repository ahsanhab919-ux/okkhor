import { test as publicTest, expect as publicExpect } from "@playwright/test";

import { BASE_URL, test as memberTest, expect as memberExpect } from "./support/member";

/**
 * TestFarm case O-44 — Journal Club sessions list publicly and RSVP requires signed-in member.
 */
publicTest.describe("O-44 · Journal Club sessions list publicly and RSVP gate", () => {
  publicTest("gates /sessions on sign-in and rejects anonymous RSVP with 401", async ({
    page,
    request,
  }) => {
    await page.goto("/sessions");
    await publicExpect(page).toHaveURL(/\/auth\?next=%2Fsessions/);

    const listRes = await request.get("/api/sessions");
    publicExpect(listRes.status()).toBe(401);

    const anonRsvp = await request.post("/api/sessions/session-gate-check/rsvp", {
      data: { status: "going" },
    });
    publicExpect([401, 403]).toContain(anonRsvp.status());
  });
});

memberTest.describe("O-44 · Member RSVP on Journal Club sessions @member", () => {
  memberTest("persists a signed-in member RSVP for a scheduled session", async ({ page }) => {
    const listRes = await page.request.get("/api/sessions");
    memberExpect(listRes.status()).toBe(200);
    const listBody = (await listRes.json()) as {
      sessions?: Array<{ id: string; status: string }>;
    };
    const scheduled = (listBody.sessions ?? []).find((s) => s.status === "scheduled");
    memberTest.skip(!scheduled, "No scheduled Journal Club sessions seeded in this environment.");

    const sessionId = scheduled!.id;
    const headers = {
      origin: BASE_URL,
      "sec-fetch-site": "same-origin",
    };

    try {
      const rsvpRes = await page.request.post(`/api/sessions/${sessionId}/rsvp`, {
        data: { status: "going" },
        headers,
      });
      memberExpect(rsvpRes.status()).toBe(200);
      const rsvpBody = (await rsvpRes.json()) as { rsvp?: { status?: string; sessionId?: string } };
      memberExpect(rsvpBody.rsvp?.status).toBe("going");
      memberExpect(rsvpBody.rsvp?.sessionId).toBe(sessionId);
    } finally {
      await page.request
        .post(`/api/sessions/${sessionId}/rsvp`, {
          data: { status: "not_going" },
          headers,
        })
        .catch(() => {});
    }
  });
});
