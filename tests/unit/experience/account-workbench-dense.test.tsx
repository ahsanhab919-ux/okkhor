import React from "react";
import { cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AccountDevicesPage from "@/app/(site)/[locale]/account/devices/page";
import AccountPreferencesPage from "@/app/(site)/[locale]/account/preferences/page";
import AccountSecurityPage from "@/app/(site)/[locale]/account/security/page";
import { renderServer } from "@/tests/support/render-server";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/account/preferences",
}));

async function signIn() {
  const result = await provisionUser({
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "en",
    roles: ["learner"],
    email: "ahsan.habib@example.com",
  });

  cookieState.accessToken = result.tokens.accessToken;
}

async function assertDenseBand(page: React.ReactNode | Promise<React.ReactNode>, title: string) {
  // `renderServer` renders through `@testing-library/react`, which only auto-cleans between tests;
  // clearing here keeps the document to a single page's tree so the one-headline assertion holds.
  cleanup();
  await renderServer(page);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading).toHaveTextContent(title);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(heading.closest("section")?.className).toContain("border-b");
}

describe("account workbench dense band", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("bands preferences, security and devices with the dense hero", async () => {
    await signIn();

    await assertDenseBand(
      AccountPreferencesPage({ params: Promise.resolve({ locale: "en" }) }),
      "Preferences",
    );
    await assertDenseBand(
      AccountSecurityPage({ params: Promise.resolve({ locale: "en" }) }),
      "Security",
    );
    await assertDenseBand(
      AccountDevicesPage({ params: Promise.resolve({ locale: "en" }) }),
      "Manage access & devices",
    );
  });
});
