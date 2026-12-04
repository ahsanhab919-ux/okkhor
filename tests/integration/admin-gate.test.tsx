import React from "react";
import { vi } from "vitest";

import AdminGateLayout from "@/app/admin/layout";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function tokenFor(roles: UserRole[]): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Gate Tester",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return result.tokens.accessToken;
}

describe("root admin gate", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("admits an administrator", async () => {
    cookieState.accessToken = await tokenFor(["learner", "admin"]);

    await expect(AdminGateLayout({ children: <p>admin body</p> })).resolves.toBeTruthy();
  });

  it("redirects a signed-in non-admin", async () => {
    cookieState.accessToken = await tokenFor(["learner"]);

    await expect(AdminGateLayout({ children: <p>admin body</p> })).rejects.toThrow("NEXT_REDIRECT:/auth");
  });

  it("redirects an unauthenticated visitor to the sign-in page", async () => {
    await expect(AdminGateLayout({ children: <p>admin body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=/admin",
    );
  });
});
