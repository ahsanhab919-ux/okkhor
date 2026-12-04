import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminVideoPage from "@/app/admin/video/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { createVideoProduction } from "@/src/modules/video/application/video-service";
import type { VideoProduction } from "@/src/modules/video/domain/video-types";
import { resetVideoStoreForTesting } from "@/src/modules/video/infrastructure/video-store";
import { VideoStudioConsole } from "@/src/modules/video/ui/video-studio-console";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/video",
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

const queuedProduction: VideoProduction = {
  id: "p-1",
  title: "Quantum states, explained",
  language: "bn",
  format: "landscape",
  status: "queued",
  createdBy: "u-admin",
  createdAt: "2026-11-29T00:00:00.000Z",
  updatedAt: "2026-11-29T00:00:00.000Z",
};

describe("video admin page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVideoStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hides the console from an anonymous visitor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 401 })));

    await renderServer(AdminVideoPage());

    expect(await screen.findByText(/Session unavailable/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create production/i })).toBeNull();
  });

  it("tells a signed-in non-administrator that administrator access is required", async () => {
    await signInAs(["learner"]);

    await renderServer(AdminVideoPage());

    expect(await screen.findByRole("heading", { name: "Administrator access required" })).toBeInTheDocument();
    expect(screen.getByText(/Only administrators can manage video productions/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create production/i })).toBeNull();
  });

  it("renders the console for an administrator", async () => {
    await signInAs(["admin"]);

    await renderServer(AdminVideoPage());

    expect(await screen.findByText(/Compose a video production and track it/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create production/i })).toBeInTheDocument();
    expect(screen.getByText(/No productions yet/i)).toBeInTheDocument();
  });

  it("lists a created production with its language, format, and status", async () => {
    const adminId = await signInAs(["admin"]);

    await createVideoProduction(
      { id: adminId, roles: ["admin"] },
      { title: "Quantum states, explained", language: "bn", format: "landscape" },
    );

    await renderServer(AdminVideoPage());

    const advanceButton = await screen.findByRole("button", { name: "Start production Quantum states, explained" });
    const row = advanceButton.closest("tr");

    expect(row).not.toBeNull();
    expect(row?.textContent).toContain("Quantum states, explained");
    expect(row?.textContent).toContain("Bangla");
    expect(row?.textContent).toContain("Landscape");
    expect(row?.textContent).toContain("Queued");
  });

  it("posts a composed production and confirms it was created", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoStudioConsole productions={[]} />);

    fireEvent.change(screen.getByLabelText(/Episode title/i), { target: { value: "Quantum states, explained" } });
    fireEvent.click(screen.getByRole("button", { name: /Create production/i }));

    expect(await screen.findByText("Production created and queued.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/video");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      title: "Quantum states, explained",
      language: "bn",
      format: "landscape",
    });
  });

  it("advances a production through the status endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoStudioConsole productions={[queuedProduction]} />);

    fireEvent.click(screen.getByRole("button", { name: "Start production Quantum states, explained" }));

    expect(await screen.findByText("Started production on Quantum states, explained.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/video");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ id: "p-1", status: "in_production" });
  });

  it("surfaces a server error without losing the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "A title is required." } }), { status: 400 }),
      ),
    );

    render(<VideoStudioConsole productions={[]} />);

    fireEvent.click(screen.getByRole("button", { name: /Create production/i }));

    expect(await screen.findByText("A title is required.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Episode title/i)).toBeInTheDocument();
  });
});
