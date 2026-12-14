import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

import FeedbackLayout from "@/app/(site)/[locale]/feedback/layout";
import FeedbackPage from "@/app/(site)/[locale]/feedback/page";
import { t } from "@/src/modules/experience/i18n";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { FeedbackForm } from "@/src/modules/feedback/ui/feedback-form";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const cookieState = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  locale: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "okkhor_locale") {
        return cookieState.locale ? { name, value: cookieState.locale } : undefined;
      }

      return cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined;
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/feedback",
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

function sessionUser(roles: UserRole[], id: string, email?: string) {
  return {
    id,
    phoneNumber: "+8801712345678",
    displayName: "Ahsan Habib",
    locale: "bn-BD",
    roles,
    email,
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
    email: "scholar@example.ok",
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: sessionUser(["learner"], result.user.id, "scholar@example.ok"),
          sessionId: "sess-12345678",
        }),
        { status: 200 },
      ),
    ),
  );

  return result.user.id;
}

describe("feedback pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
    cookieState.locale = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redirects an anonymous visitor to sign-in", async () => {
    await expect(FeedbackPage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=/feedback",
    );
  });

  it("renders the feedback page inside the okhor consumer shell", async () => {
    await signInAs();

    await renderServer(
      FeedbackLayout({
        children: <p>Feedback body</p>,
        params: Promise.resolve({ locale: "en" }),
      }),
    );

    expect(await screen.findByText("Feedback body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Watch" })).toBeInTheDocument();
  });

  it("renders the share-your-thoughts form with the member's email prefilled", async () => {
    await signInAs();

    await renderServer(FeedbackPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("heading", { name: "Share Your Thoughts" })).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
    expect(screen.getByLabelText(/Feedback category/i)).toHaveValue("general");
    expect(screen.getByLabelText(/Email address \(optional\)/i)).toHaveValue("scholar@example.ok");
    expect(screen.getByRole("button", { name: /Send feedback/i })).toBeInTheDocument();
  });

  it("renders the feedback page in Bangla for the bn locale", async () => {
    await signInAs();

    cookieState.locale = "bn";

    await renderServer(FeedbackPage({ params: Promise.resolve({ locale: "bn" }) }));

    expect(
      screen.getByRole("heading", { name: t("bn", "settings.feedback.title") }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "settings.feedback.title") })).toBeNull();
  });

  it("points the help cards at real routes", async () => {
    await signInAs();

    await renderServer(FeedbackPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("link", { name: /Visit the community/i })).toHaveAttribute("href", "/community");
    expect(screen.getByRole("link", { name: /Browse the archive/i })).toHaveAttribute("href", "/archive");
  });

  it("posts the form to the feedback endpoint and confirms delivery", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<FeedbackForm initialEmail="scholar@example.ok" />);

    fireEvent.change(screen.getByLabelText(/Tell us what/i), { target: { value: "The archive is great." } });
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/i }));

    expect(await screen.findByText(/your feedback is on its way/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/feedback",
      expect.objectContaining({ method: "POST", body: expect.stringContaining("The archive is great.") }),
    );
  });

  it("surfaces a server error without losing the message", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "A message is required." } }), { status: 400 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<FeedbackForm />);

    fireEvent.change(screen.getByLabelText(/Tell us what/i), { target: { value: "Draft note" } });
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/i }));

    expect(await screen.findByText("A message is required.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Tell us what/i)).toHaveValue("Draft note");
  });
});
