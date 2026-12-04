import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminPaymentsPage from "@/app/admin/payments/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { recordRevenueEntry } from "@/src/modules/payments/application/payment-service";
import type { RevenueEntry } from "@/src/modules/payments/domain/payment-types";
import { resetRevenueStoreForTesting } from "@/src/modules/payments/infrastructure/payment-store";
import { PaymentsConsole } from "@/src/modules/payments/ui/payments-console";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/payments",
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

const pendingEntry: RevenueEntry = {
  id: "e-1",
  label: "March subscriptions",
  source: "subscription",
  amount: 5000,
  status: "pending",
  recordedBy: "u-admin",
  recordedAt: "2026-11-29T00:00:00.000Z",
  updatedAt: "2026-11-29T00:00:00.000Z",
};

describe("payments admin page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetRevenueStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hides the console from an anonymous visitor", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 401 })));

    await renderServer(AdminPaymentsPage());

    expect(await screen.findByText(/Session unavailable/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Record entry/i })).toBeNull();
  });

  it("tells a signed-in non-administrator that administrator access is required", async () => {
    await signInAs(["learner"]);

    await renderServer(AdminPaymentsPage());

    expect(await screen.findByRole("heading", { name: "Administrator access required" })).toBeInTheDocument();
    expect(screen.getByText(/Only administrators can manage the revenue ledger/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Record entry/i })).toBeNull();
  });

  it("renders the console for an administrator", async () => {
    await signInAs(["admin"]);

    await renderServer(AdminPaymentsPage());

    expect(await screen.findByText(/record income as it is booked/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Record entry/i })).toBeInTheDocument();
    expect(screen.getByText(/No revenue recorded yet/i)).toBeInTheDocument();
  });

  it("lists a recorded entry with its stream, amount, and status", async () => {
    const adminId = await signInAs(["admin"]);

    await recordRevenueEntry(
      { id: adminId, roles: ["admin"] },
      { label: "March subscriptions", source: "subscription", amount: 5000 },
    );

    await renderServer(AdminPaymentsPage());

    const settleButton = await screen.findByRole("button", { name: "Settle March subscriptions" });
    const row = settleButton.closest("tr");

    expect(row).not.toBeNull();
    expect(row?.textContent).toContain("March subscriptions");
    expect(row?.textContent).toContain("Subscription");
    expect(row?.textContent).toContain("৳5,000");
    expect(row?.textContent).toContain("Pending");
  });

  it("posts a new entry and confirms it was recorded", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<PaymentsConsole entries={[]} />);

    fireEvent.change(screen.getByLabelText(/Entry label/i), { target: { value: "March subscriptions" } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: "5000" } });
    fireEvent.click(screen.getByRole("button", { name: /Record entry/i }));

    expect(await screen.findByText(/Entry recorded as pending/i)).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/payments");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      label: "March subscriptions",
      source: "subscription",
      amount: 5000,
    });
  });

  it("settles an entry through the status endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<PaymentsConsole entries={[pendingEntry]} />);

    fireEvent.click(screen.getByRole("button", { name: "Settle March subscriptions" }));

    expect(await screen.findByText("Settled March subscriptions.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/payments");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ id: "e-1", status: "settled" });
  });

  it("surfaces a server error without losing the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "A label is required." } }), { status: 400 }),
      ),
    );

    render(<PaymentsConsole entries={[]} />);

    fireEvent.click(screen.getByRole("button", { name: /Record entry/i }));

    expect(await screen.findByText("A label is required.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Entry label/i)).toBeInTheDocument();
  });
});
