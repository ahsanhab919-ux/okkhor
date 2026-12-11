import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

import LibraryPage from "@/app/(site)/[locale]/library/page";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { saveItem } from "@/src/modules/library/application/library-service";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { SaveItemButton } from "@/src/modules/library/ui/save-item-button";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/library",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function publishedItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Sediment cores reveal rapid shifts",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    sourceLanguage: "en",
    tags: ["climate"],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

function sessionUser(roles: UserRole[], id: string) {
  return {
    id,
    phoneNumber: "+8801712345678",
    displayName: "Ahsan Habib",
    locale: "bn-BD",
    roles,
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: sessionUser(["learner"], result.user.id), sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

describe("library pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists saved items with a link to the item", async () => {
    const userId = await signInAs();

    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));
    await saveItem({ id: userId, roles: ["learner"] }, { itemId: "a" });

    await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("heading", { name: /My Library/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Read the summary/i })).toHaveAttribute("href", "/content/a");
  });

  it("shows an empty state when nothing is saved", async () => {
    await signInAs();

    await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByText(/Nothing saved yet/i)).toBeInTheDocument();
  });

  it("offers sign-in to an anonymous reader", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    render(<SaveItemButton itemId="a" />);

    expect(await screen.findByRole("link", { name: /Sign in to save/i })).toHaveAttribute(
      "href",
      `/auth?next=${encodeURIComponent("/content/a")}`,
    );
  });

  it("shows the saved state for an item the member already saved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ saved: true }), { status: 200 })),
    );

    render(<SaveItemButton itemId="a" />);

    expect(await screen.findByRole("button", { name: /^Saved$/i })).toBeInTheDocument();
  });

  it("saves an item and reflects the new state", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ item: { itemId: "a", savedAt: "2026-02-10T00:00:00.000Z" } }), {
            status: 201,
          }),
        ),
    );

    render(<SaveItemButton itemId="a" />);

    fireEvent.click(await screen.findByRole("button", { name: /^Save$/i }));

    expect(await screen.findByRole("button", { name: /^Saved$/i })).toBeInTheDocument();
  });

  it("surfaces a server error when the save fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { code: "LIBRARY_ITEM_NOT_FOUND", message: "The research item was not found." } }),
            { status: 404 },
          ),
        ),
    );

    render(<SaveItemButton itemId="a" />);

    fireEvent.click(await screen.findByRole("button", { name: /^Save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The research item was not found.");
  });
});
