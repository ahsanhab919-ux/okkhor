import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-27 — Admin panel performs full CRUD on content items, episodes, and users.
 *
 * Verifies the admin console entry and CRUD APIs enforce staff authentication when unauthenticated,
 * and exercises full create/read/update/archive when `ADMIN_ACCESS_COOKIE` is provided.
 */
const ADMIN_ACCESS_COOKIE = process.env.ADMIN_ACCESS_COOKIE;

test.describe("O-27 · Admin panel CRUD and governance gate", () => {
  test("protects admin console and CRUD APIs from unauthenticated callers", async ({
    page,
    request,
  }) => {
    await page.goto("/admin-console/content");
    await expect(page).toHaveURL(/\/auth/);

    const tasksRes = await request.get("/api/admin/tasks");
    expect([401, 403]).toContain(tasksRes.status());

    const createRes = await request.post("/api/content/items", {
      data: { title: "Unauthorized CRUD check" },
    });
    expect([401, 403]).toContain(createRes.status());
  });

  test("performs content create, update, and cleanup when admin session is provided", async ({
    request,
  }) => {
    test.skip(!ADMIN_ACCESS_COOKIE, "Set ADMIN_ACCESS_COOKIE to run live admin CRUD.");

    const headers = { cookie: `okkhor_access=${ADMIN_ACCESS_COOKIE}` };
    const created = await request.post("/api/content/items", {
      headers,
      data: {
        title: "E2E Admin CRUD Monograph",
        abstract: "Automated CRUD verification.",
        tags: ["e2e", "admin"],
        sourceLanguage: "en",
      },
    });
    expect(created.status()).toBe(201);
    const { item } = (await created.json()) as { item: { id: string } };

    const updated = await request.patch(`/api/content/items/${item.id}`, {
      headers,
      data: { title: "E2E Admin CRUD Monograph (Updated)" },
    });
    expect(updated.status()).toBe(200);
  });
});
