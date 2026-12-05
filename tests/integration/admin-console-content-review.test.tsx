import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleContentDetailPage from "@/app/(okhor)/admin-console/content/[id]/page";
import type { ResearchItem, ResearchItemStatus } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin-console/content",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

async function signInAsAdmin(): Promise<void> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["admin"],
  });

  cookieState.accessToken = result.tokens.accessToken;
}

async function seedItem(id: string, status: ResearchItemStatus, summaryBn = "বাংলা সারসংক্ষেপ") {
  const updatedAt = "2026-02-10T00:00:00.000Z";

  await getMemoryContentRepository().createItem({
    id,
    title: "Delta salinity submission",
    abstract: "Abstract body",
    summaryBn,
    sourceLanguage: "en",
    tags: ["climate", "hydrology"],
    status,
    publishedAt: status === "published" ? updatedAt : undefined,
    submittedAt: status === "draft" ? undefined : updatedAt,
    createdAt: updatedAt,
    updatedAt,
  } satisfies ResearchItem);
}

async function renderDetail(id: string) {
  return renderServer(AdminConsoleContentDetailPage({ params: Promise.resolve({ id }) }));
}

describe("admin console content review detail", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("renders the submission with the decision form inside the console shell", async () => {
    await signInAsAdmin();
    await seedItem("c1", "under_review");

    await renderDetail("c1");

    expect(await screen.findByRole("heading", { name: "Delta salinity submission" })).toBeInTheDocument();
    expect(screen.getByText("Abstract body")).toBeInTheDocument();
    expect(screen.getByText("climate")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the queue" })).toHaveAttribute(
      "href",
      "/admin-console/content",
    );

    // An under-review item can be published or sent back, but not claimed again.
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request changes" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start review" })).toBeNull();
  });

  it("offers to claim a freshly submitted item", async () => {
    await signInAsAdmin();
    await seedItem("c1", "submitted");

    await renderDetail("c1");

    expect(await screen.findByRole("button", { name: "Start review" })).toBeInTheDocument();
  });

  it("returns not-found for an unknown item", async () => {
    await signInAsAdmin();

    await expect(renderDetail("missing")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
