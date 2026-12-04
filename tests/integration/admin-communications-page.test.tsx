import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminCommunicationsPage from "@/app/admin/communications/page";
import { createAnnouncement } from "@/src/modules/communications/application/announcement-service";
import type { Announcement } from "@/src/modules/communications/domain/announcement-types";
import { resetAnnouncementStoreForTesting } from "@/src/modules/communications/infrastructure/announcement-store";
import { BroadcastCenterConsole } from "@/src/modules/communications/ui/broadcast-center-console";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/communications",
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

/** The `dd` that answers the `dt` with this label inside a config panel. */
function configValue(panel: HTMLElement, label: string): string | undefined {
  const term = Array.from(panel.querySelectorAll("dt")).find((element) => element.textContent === label);

  return term?.parentElement?.querySelector("dd")?.textContent ?? undefined;
}

/** The live count shown against a reach label in the page hero. */
function reachCount(label: string): string | undefined {
  const labelElement = Array.from(document.querySelectorAll(".page-hero__count span")).find(
    (element) => element.textContent === label,
  );

  return labelElement?.parentElement?.querySelector("strong")?.textContent ?? undefined;
}

async function renderCommunications() {
  return renderServer(AdminCommunicationsPage());
}

const draftAnnouncement: Announcement = {
  id: "a-1",
  title: "December schedule",
  body: "Journal club moves to Thursday.",
  segment: "all",
  channel: "in_app",
  status: "draft",
  createdBy: "u-admin",
  createdAt: "2026-11-29T00:00:00.000Z",
  updatedAt: "2026-11-29T00:00:00.000Z",
};

describe("admin communications page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetAnnouncementStoreForTesting();
    resetNotificationStoreForTesting();
    cookieState.accessToken = undefined;

    // A deterministic baseline: an unset driver resolves to `auto`, and no gateway is configured.
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "");
    vi.stubEnv("NOTIFICATION_EMAIL_WEBHOOK_URL", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("renders the restricted screen for a non-administrator", async () => {
    await signInAs(["learner"]);

    await renderCommunications();

    expect(await screen.findByText(/Administrator access required/i)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Communication history" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Save draft/i })).toBeNull();
  });

  it("renders the Broadcast Center composer, live reach, and empty history for an administrator", async () => {
    await signInAs(["admin"]);

    await renderCommunications();

    expect(await screen.findByRole("button", { name: /Save draft/i })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Communication history" })).toBeInTheDocument();
    expect(screen.getByText(/No announcements yet/i)).toBeInTheDocument();

    // The reach figures are the live recipient counts — one member (the admin), no scholars.
    expect(reachCount("All members")).toBe("1");
    expect(reachCount("Scholars")).toBe("0");
  });

  it("lists a created announcement with its audience, channel, status, and reach", async () => {
    const adminId = await signInAs(["admin"]);

    await createAnnouncement(
      { id: adminId, roles: ["admin"] },
      { title: "December schedule", body: "Journal club moves to Thursday.", segment: "all", channel: "in_app" },
    );

    await renderCommunications();

    const publishButton = await screen.findByRole("button", { name: "Publish December schedule" });
    const row = publishButton.closest("tr");

    expect(row).not.toBeNull();
    expect(row?.textContent).toContain("December schedule");
    expect(row?.textContent).toContain("All members");
    expect(row?.textContent).toContain("In-app");
    expect(row?.textContent).toContain("Draft");
  });

  it("reports the resolved delivery channels", async () => {
    await signInAs(["admin"]);

    await renderCommunications();

    const delivery = await screen.findByRole("region", { name: "Delivery channels" });

    expect(configValue(delivery, "Driver")).toBe("Auto");
    // Under test, `auto` resolves to the deterministic log channel.
    expect(configValue(delivery, "Resolved channels")).toBe("Log");
    expect(configValue(delivery, "Channel count")).toBe("1");
    expect(configValue(delivery, "SMS gateway")).toBe("Not set");
    expect(configValue(delivery, "Email gateway")).toBe("Not set");
  });

  it("describes every outcome the platform sends members, including announcements", async () => {
    await signInAs(["admin"]);

    await renderCommunications();

    const outcomes = await screen.findByRole("region", { name: "Member outcomes" });

    for (const label of [
      "Content hidden",
      "Report resolved",
      "Report dismissed",
      "New reply",
      "Verification approved",
      "Verification rejected",
      "Announcement",
    ]) {
      expect(outcomes).toHaveTextContent(label);
    }
  });

  it("posts a composed announcement and confirms it was saved as a draft", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<BroadcastCenterConsole announcements={[]} reach={{ all: 3, scholars: 1 }} />);

    fireEvent.change(screen.getByLabelText(/Announcement title/i), { target: { value: "December schedule" } });
    fireEvent.change(screen.getByLabelText(/Message/i), { target: { value: "Journal club moves to Thursday." } });
    fireEvent.click(screen.getByRole("button", { name: /Save draft/i }));

    expect(await screen.findByText("Announcement saved as a draft.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/communications");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      title: "December schedule",
      body: "Journal club moves to Thursday.",
      segment: "all",
      channel: "in_app",
    });
  });

  it("publishes a draft through the status endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<BroadcastCenterConsole announcements={[draftAnnouncement]} reach={{ all: 3, scholars: 1 }} />);

    fireEvent.click(screen.getByRole("button", { name: "Publish December schedule" }));

    expect(await screen.findByText("Published December schedule to all members.")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/communications");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ id: "a-1", status: "published" });
  });

  it("surfaces a server error without losing the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "A title is required." } }), { status: 400 }),
      ),
    );

    render(<BroadcastCenterConsole announcements={[]} reach={{ all: 0, scholars: 0 }} />);

    fireEvent.click(screen.getByRole("button", { name: /Save draft/i }));

    expect(await screen.findByText("A title is required.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Announcement title/i)).toBeInTheDocument();
  });
});
