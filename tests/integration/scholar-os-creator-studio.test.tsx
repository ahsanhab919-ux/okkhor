import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import CreatorStudioScreenPage from "@/app/(staff)/scholar-os/creator-studio/page";
import ScholarOsLayout from "@/app/(staff)/scholar-os/layout";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/scholar-os/creator-studio",
  push: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

/** Renders the Creator Studio page inside the real shell, the way the route group composes it. */
async function renderCreatorStudio() {
  await signInAs();

  return renderServer(ScholarOsLayout({ children: <CreatorStudioScreenPage /> }));
}

describe("Scholar OS Creator Studio screen", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    resetNotificationStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/scholar-os/creator-studio";
    state.push.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders a clean publish form with Open Access badge and viewer name", async () => {
    await renderCreatorStudio();

    expect(screen.getByText("Publish New Research")).toBeInTheDocument();
    expect(screen.getByText("Core Media Asset")).toBeInTheDocument();
    expect(screen.getAllByText("Open Access").length).toBeGreaterThanOrEqual(1);
    // The name renders once in the shell chrome and again in the preview card footer.
    expect(screen.getAllByText("Ahsan Habib").length).toBeGreaterThanOrEqual(2);
  });

  it("toggles between the YouTube stream URL and the native upload zone", async () => {
    await renderCreatorStudio();

    expect(screen.getByText("Unlisted YouTube or Institutional Stream URL")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Native Upload" }));

    expect(screen.getByText("Upload a source file")).toBeInTheDocument();
    expect(screen.getByText("Choose file")).toBeInTheDocument();
  });

  it("discards the draft and routes back to the repository", async () => {
    await renderCreatorStudio();

    fireEvent.click(screen.getByRole("button", { name: "Discard Draft" }));

    expect(screen.getByText("Draft discarded.")).toBeInTheDocument();
    expect(state.push).toHaveBeenCalledWith("/scholar-os/repository");
  });

  it("warns instead of publishing when the title is empty", async () => {
    await renderCreatorStudio();

    fireEvent.click(screen.getByRole("button", { name: /Review & Finalize/ }));

    expect(
      screen.getByText("Please enter a research title before publishing."),
    ).toBeInTheDocument();
    expect(state.push).not.toHaveBeenCalled();
  });

  it("persists a new research item via POST /api/content/items and omits summaryBn when blank", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ item: { id: "new-item-1" } }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await renderCreatorStudio();

    fireEvent.change(screen.getByPlaceholderText("Enter research paper or lecture title..."), {
      target: { value: "Padma River Delta Sediment Study" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Summarize core findings, citations, and dataset methodology..."),
      {
        target: { value: "Hydrological analysis of seasonal silt deposits." },
      },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Review & Finalize/ }));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/content/items",
        expect.objectContaining({
          method: "POST",
          credentials: "include",
          body: JSON.stringify({
            title: "Padma River Delta Sediment Study",
            abstract: "Hydrological analysis of seasonal silt deposits.",
            tags: [],
            status: "submitted",
          }),
        }),
      );
      expect(state.push).toHaveBeenCalledWith("/scholar-os/repository");
    });
  });
});
