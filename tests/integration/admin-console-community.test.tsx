import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleCommunityPage from "@/app/(staff)/admin-console/community/page";
import AdminConsoleCommunityReportsPage from "@/app/(staff)/admin-console/community/reports/page";
import AdminConsoleCommunityThreadPage from "@/app/(staff)/admin-console/community/[id]/page";
import {
  getMemoryCommunityRepository,
  resetCommunityStoreForTesting,
} from "@/src/modules/community/infrastructure/community-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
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
  usePathname: () => "/admin-console/community",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

async function signInAsAdmin(): Promise<void> {
  const grant = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  // Reading the queue / a thread is `community-manager`; triaging the report queue is `moderation`
  // (Task 15, spec §6.1). Grants must exist before the session is re-minted to carry the scopes.
  const repository = getStaffScopeRepository();
  await repository.grantScope({
    userId: grant.user.id,
    scope: "community-manager",
    grantedBy: grant.user.id,
  });
  await repository.grantScope({ userId: grant.user.id, scope: "moderation", grantedBy: grant.user.id });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  cookieState.accessToken = refreshed.tokens.accessToken;
}

async function seedThread(
  id: string,
  title = "Indus Valley thread",
  moderationState: "visible" | "hidden" = "visible",
  locked = false,
) {
  await getMemoryCommunityRepository().createThread({
    id,
    authorId: "u-author",
    title,
    body: "A discussion about the Lothal excavation record.",
    category: "History of Science",
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
    moderationState,
    locked,
  });
}

async function seedReply(id: string, threadId: string, moderationState: "visible" | "hidden") {
  await getMemoryCommunityRepository().createReply({
    id,
    threadId,
    authorId: "u-author",
    body: "Hidden reply body",
    createdAt: "2026-03-02T00:00:00.000Z",
    moderationState,
  });
}

async function seedReport(id: string, targetId: string) {
  await getMemoryCommunityRepository().createReport({
    id,
    reporterId: "u-reporter",
    targetType: "thread",
    targetId,
    reason: "spam",
    status: "open",
    createdAt: "2026-03-03T00:00:00.000Z",
  });
}

describe("admin console community moderation", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    cookieState.accessToken = undefined;
  });

  it("renders the moderation queue with console links and state pills", async () => {
    await signInAsAdmin();
    await seedThread("t1", "Visible thread");
    await seedThread("t2", "Hidden thread", "hidden", true);

    await renderServer(AdminConsoleCommunityPage());

    expect(await screen.findByRole("link", { name: "Visible thread" })).toHaveAttribute(
      "href",
      "/admin-console/community/t1",
    );
    expect(screen.getByRole("link", { name: "Hidden thread" })).toHaveAttribute(
      "href",
      "/admin-console/community/t2",
    );
    expect(screen.getByText("Hidden")).toBeInTheDocument();
    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reports" })).toHaveAttribute(
      "href",
      "/admin-console/community/reports",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("section")?.className,
    ).toContain("border-b");
  });

  it("renders the report queue with the content, triage and inline moderation controls", async () => {
    await signInAsAdmin();
    await seedThread("t1", "Indus Valley thread");
    await seedReport("rep-1", "t1");

    await renderServer(AdminConsoleCommunityReportsPage());

    expect(await screen.findByRole("link", { name: "Indus Valley thread" })).toHaveAttribute(
      "href",
      "/admin-console/community/t1",
    );
    expect(screen.getByText("Spam")).toBeInTheDocument();
    expect(screen.getByText(/Reported by u-reporter/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lock" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("section")?.className,
    ).toContain("border-b");
  });

  it("renders a hidden reply with its moderation controls on the thread detail", async () => {
    await signInAsAdmin();
    await seedThread("t1", "Indus Valley thread");
    await seedReply("r1", "t1", "hidden");

    await renderServer(AdminConsoleCommunityThreadPage({ params: Promise.resolve({ id: "t1" }) }));

    expect(await screen.findByRole("heading", { name: "Indus Valley thread" })).toBeInTheDocument();
    expect(screen.getByText("Hidden reply body")).toBeInTheDocument();
    // The thread can still be hidden or locked; the hidden reply can be restored.
    expect(screen.getByRole("button", { name: "Hide" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lock" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("section")?.className,
    ).toContain("border-b");
  });

  it("returns not-found for an unknown thread", async () => {
    await signInAsAdmin();

    await expect(
      renderServer(AdminConsoleCommunityThreadPage({ params: Promise.resolve({ id: "missing" }) })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
