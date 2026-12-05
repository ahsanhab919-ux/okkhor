import { screen } from "@testing-library/react";
import React from "react";
import { vi } from "vitest";

import AdminConsoleEpisodesPage from "@/app/(okhor)/admin-console/episodes/page";
import AdminConsoleLayout from "@/app/(okhor)/admin-console/layout";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { createEpisode } from "@/src/modules/episodes/application/episode-service";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin-console/episodes",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

/** Seeds a published source paper and an editable episode draft, mirroring the editorial workflow. */
async function seedDraftEpisode(): Promise<void> {
  const admin = await provisionUser({
    email: "member-01718880010@example.com",
    phoneNumber: "01718880010",
    displayName: "Chief Governance Admin",
    password: "Password1",
    locale: "bn-BD",
    roles: ["admin"],
  });
  state.accessToken = admin.tokens.accessToken;

  const paper = await createContentItem(
    { id: admin.user.id, roles: admin.user.roles },
    {
      title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
      abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      tags: ["oceanography"],
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
      status: "submitted",
    },
  );
  await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, paper.id, {
    status: "published",
    updatedAt: paper.updatedAt,
  });

  await createEpisode(
    { id: admin.user.id, roles: admin.user.roles, canPublish: true },
    {
      researchItemId: paper.id,
      title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
      narrationLanguage: "en",
      status: "draft",
    },
  );
}

async function signInAsLearner(): Promise<void> {
  const learner = await provisionUser({
    email: "member-01718880011@example.com",
    phoneNumber: "01718880011",
    displayName: "Curious Learner",
    password: "Password1",
    locale: "bn-BD",
    roles: ["learner"],
  });
  state.accessToken = learner.tokens.accessToken;
}

describe("admin episode studio page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetSettingsStoreForTesting();
    state.accessToken = undefined;
  });

  it("renders nothing for a non-administrator", async () => {
    await signInAsLearner();

    const view = await renderServer(AdminConsoleEpisodesPage());

    expect(view.container).toBeEmptyDOMElement();
  });

  it("lists the editorial workspace and offers the paper for a new draft", async () => {
    await seedDraftEpisode();

    await renderServer(AdminConsoleLayout({ children: <AdminConsoleEpisodesPage /> }));

    expect(await screen.findByText(/Paper-backed episodes/i)).toBeInTheDocument();
    expect(
      screen.getByText("Why did the deep Atlantic circulation weaken 115,000 years ago?"),
    ).toBeInTheDocument();
    expect(screen.getByText("draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New episode draft/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Abrupt weakening of deep Atlantic circulation at the last glacial inception/i),
    ).toBeInTheDocument();
  });

  it("offers an administrator the publishing-permissions control", async () => {
    await seedDraftEpisode();

    await renderServer(AdminConsoleLayout({ children: <AdminConsoleEpisodesPage /> }));

    expect(await screen.findByText("Publishing permissions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grant publishing/i })).toBeInTheDocument();
  });
});
