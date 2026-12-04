import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";

import AdminContentReviewDetailPage from "@/app/admin/content/review/[id]/page";
import AdminContentReviewPage from "@/app/admin/content/review/page";
import type { ResearchItem, ResearchItemStatus } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/content/review",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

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

async function signInAs(roles: UserRole[]): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: sessionUser(roles, result.user.id), sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

type SeedOptions = {
  title: string;
  status: ResearchItemStatus;
  summaryBn?: string;
  sourceLanguage?: string;
  tags?: string[];
  updatedAt?: string;
};

async function seedItem(id: string, options: SeedOptions) {
  const updatedAt = options.updatedAt ?? "2026-02-10T00:00:00.000Z";

  await getMemoryContentRepository().createItem({
    id,
    title: options.title,
    abstract: "Abstract body",
    summaryBn: options.summaryBn ?? "বাংলা সারসংক্ষেপ",
    sourceLanguage: options.sourceLanguage ?? "en",
    tags: options.tags ?? [],
    status: options.status,
    publishedAt: options.status === "published" ? updatedAt : undefined,
    submittedAt: options.status === "draft" ? undefined : updatedAt,
    createdAt: updatedAt,
    updatedAt,
  } satisfies ResearchItem);
}

async function renderQueue() {
  return renderServer(AdminContentReviewPage());
}

async function renderDetail(id: string) {
  return renderServer(AdminContentReviewDetailPage({ params: Promise.resolve({ id }) }));
}

describe("admin content review pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists only submitted items in the review queue", async () => {
    await signInAs(["admin"]);

    await seedItem("c1", { title: "Delta salinity submission", status: "submitted" });
    await seedItem("c2", { title: "Already published", status: "published" });
    await seedItem("c3", { title: "Still a draft", status: "draft" });

    await renderQueue();

    expect(await screen.findByText("Submission Queue")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Delta salinity submission" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review submission" })).toHaveAttribute(
      "href",
      "/admin/content/review/c1",
    );
    expect(screen.queryByRole("heading", { name: "Already published" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Still a draft" })).toBeNull();
  });

  it("renders the submission detail with the decision form and archival status", async () => {
    await signInAs(["admin"]);

    await seedItem("c1", {
      title: "Delta salinity submission",
      status: "under_review",
      sourceLanguage: "en",
      tags: ["climate", "hydrology"],
    });

    await renderDetail("c1");

    expect(await screen.findByText("Delta salinity submission")).toBeInTheDocument();
    expect(screen.getByText("Abstract body")).toBeInTheDocument();
    expect(screen.getByText("climate")).toBeInTheDocument();

    // The "Archival Status" timeline reflects the real lifecycle stage.
    const timeline = screen.getByRole("heading", { name: "Archival Status" }).closest("aside") as HTMLElement;
    expect(within(timeline).getByText("Under Review")).toBeInTheDocument();
    expect(within(timeline).getByText("Published")).toBeInTheDocument();

    // An under-review item can be published or sent back, but not claimed again.
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request changes" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start review" })).toBeNull();
  });

  it("offers to claim a freshly submitted item", async () => {
    await signInAs(["admin"]);

    await seedItem("c1", { title: "Awaiting claim", status: "submitted" });

    await renderDetail("c1");

    expect(await screen.findByText("Awaiting claim")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start review" })).toBeInTheDocument();
  });

  it("returns not-found for an unknown item", async () => {
    await signInAs(["admin"]);

    await expect(renderDetail("missing")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
