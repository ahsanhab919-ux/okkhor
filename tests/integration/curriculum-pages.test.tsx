import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminCurriculumPage from "@/app/admin/curriculum/page";
import { createCurriculumUnit } from "@/src/modules/curriculum/application/curriculum-service";
import type { CurriculumUnit } from "@/src/modules/curriculum/domain/curriculum-types";
import { resetCurriculumStoreForTesting } from "@/src/modules/curriculum/infrastructure/curriculum-store";
import { CurriculumConsole } from "@/src/modules/curriculum/ui/curriculum-console";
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
  usePathname: () => "/admin/curriculum",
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

describe("curriculum admin page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCurriculumStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hides the console from an anonymous visitor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 401 })));

    await renderServer(AdminCurriculumPage());

    expect(await screen.findByText(/Session unavailable/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add unit/i })).toBeNull();
  });

  it("tells a signed-in non-administrator that administrator access is required", async () => {
    await signInAs(["learner"]);

    await renderServer(AdminCurriculumPage());

    expect(await screen.findByRole("heading", { name: "Administrator access required" })).toBeInTheDocument();
    expect(screen.getByText(/Only administrators can curate the curriculum/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add unit/i })).toBeNull();
  });

  it("renders the console for an administrator", async () => {
    await signInAs(["admin"]);

    await renderServer(AdminCurriculumPage());

    expect(
      await screen.findByText(/Curate the class-level syllabus and publish units to the archive/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add unit/i })).toBeInTheDocument();
    expect(screen.getByText(/No units yet/i)).toBeInTheDocument();
  });

  it("lists a curated unit with its level, subject, and status", async () => {
    const adminId = await signInAs(["admin"]);

    await createCurriculumUnit(
      { id: adminId, roles: ["admin"] },
      { title: "Force and Motion", level: "class-9", subject: "Science" },
    );

    await renderServer(AdminCurriculumPage());

    expect(await screen.findByText("Force and Motion")).toBeInTheDocument();
    expect(screen.getByText(/Class 9 · Science/)).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish Force and Motion" })).toBeInTheDocument();
  });

  it("posts a new unit and confirms it was drafted", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<CurriculumConsole units={[]} />);

    fireEvent.change(screen.getByLabelText(/Unit title/i), { target: { value: "Force and Motion" } });
    fireEvent.change(screen.getByLabelText(/Subject/i), { target: { value: "Science" } });
    fireEvent.click(screen.getByRole("button", { name: /Add unit/i }));

    expect(await screen.findByText(/Unit added as a draft/i)).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/curriculum");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      title: "Force and Motion",
      level: "class-9",
      subject: "Science",
      summary: "",
    });
  });

  it("advances a unit to published through the status endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const unit: CurriculumUnit = {
      id: "u-1",
      title: "Force and Motion",
      level: "class-9",
      subject: "Science",
      status: "draft",
      createdBy: "u-admin",
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    render(<CurriculumConsole units={[unit]} />);

    fireEvent.click(screen.getByRole("button", { name: "Publish Force and Motion" }));

    expect(await screen.findByText("Published Force and Motion.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/curriculum");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ id: "u-1", status: "published" });
  });

  it("surfaces a server error without losing the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "A title is required." } }), { status: 400 }),
      ),
    );

    render(<CurriculumConsole units={[]} />);

    fireEvent.click(screen.getByRole("button", { name: /Add unit/i }));

    expect(await screen.findByText("A title is required.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Unit title/i)).toBeInTheDocument();
  });
});
