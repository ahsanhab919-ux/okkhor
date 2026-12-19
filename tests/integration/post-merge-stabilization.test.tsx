import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { vi } from "vitest";

import { GET as publicArchiveSearchRoute } from "@/app/api/archive/search/route";
import { DELETE as revokeRoleRoute, POST as grantRoleRoute } from "@/app/api/admin/users/[id]/roles/route";
import { GET as healthReadyRoute } from "@/app/api/health/ready/route";
import { middleware } from "@/middleware";
import { getMemoryCommunityRepository, resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { getMemoryContentRepository, resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { AdminCommunicationsConsoleScreen } from "@/src/modules/experience/ui/admin-console/admin-communications-screen";
import { GlobalSearchOverlay } from "@/src/modules/experience/ui/consumer/global-search-overlay";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";
import { listVerifiedScholars, provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const navState = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navState.push }),
  usePathname: () => "/archive",
}));

describe("post-merge stabilization (Wave A + Wave B)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetCommunityStoreForTesting();
    navState.push.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("serves public published-only hits on GET /api/archive/search without auth", async () => {
    const author = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Dr. Archive Author",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });

    await getMemoryContentRepository().createItem({
      id: "pub-1",
      title: "Bengal Monsoon Modeling",
      abstract: "Regional rainfall dynamics.",
      summaryBn: "মৌসুমি বৃষ্টির মডেল।",
      sourceLanguage: "en",
      tags: ["climate"],
      status: "published",
      authorId: author.user.id,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await getMemoryContentRepository().createItem({
      id: "draft-1",
      title: "Private Monsoon Draft",
      abstract: "Internal unpublished notes.",
      summaryBn: "",
      sourceLanguage: "en",
      tags: ["climate"],
      status: "draft",
      authorId: author.user.id,
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });

    await getMemoryCommunityRepository().createThread({
      id: "thread-1",
      authorId: author.user.id,
      title: "Monsoon thread discussion",
      body: "Member-only community debate on monsoon.",
      category: "Policy",
      createdAt: "2026-01-03T00:00:00.000Z",
      updatedAt: "2026-01-03T00:00:00.000Z",
      moderationState: "visible",
      locked: false,
    });

    const response = await publicArchiveSearchRoute(
      new NextRequest("http://localhost/api/archive/search?q=Monsoon"),
    );
    const payload = (await response.json()) as { hits: { id: string; kind: string }[] };

    expect(response.status).toBe(200);
    expect(payload.hits.map((h) => h.id)).toEqual(["pub-1"]);
    expect(payload.hits.every((h) => h.kind === "research")).toBe(true);
  });

  it("GlobalSearchOverlay reads payload.hits and queries /api/archive/search for guests", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          hits: [
            {
              id: "pub-1",
              kind: "research",
              title: "Bengal Monsoon Modeling",
              excerpt: "Regional rainfall dynamics.",
            },
          ],
          total: 1,
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<GlobalSearchOverlay isAuthenticated={false} open onClose={vi.fn()} />);

    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "Monsoon" } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/archive/search?q=Monsoon&limit=8",
        expect.objectContaining({ credentials: "include" }),
      );
      expect(screen.getByText("Bengal Monsoon Modeling")).toBeInTheDocument();
    });

    fireEvent.keyDown(input, { key: "Enter" });
    expect(navState.push).toHaveBeenCalledWith("/archive?q=Monsoon");
  });

  it("AdminCommunicationsConsoleScreen submits backend-valid segment=all and channel=in_app by default", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          announcement: {
            id: "ann-1",
            title: "Ramadan Reading Schedule",
            body: "Updated seminar hours for March.",
            segment: "all",
            channel: "in_app",
            status: "draft",
            createdAt: "2026-11-30T00:00:00.000Z",
          },
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <AdminCommunicationsConsoleScreen initialAnnouncements={[]} />
      </ScholarOsChromeProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText("Announcement subject…"), {
      target: { value: "Ramadan Reading Schedule" },
    });
    fireEvent.change(screen.getByPlaceholderText("Write broadcast body…"), {
      target: { value: "Updated seminar hours for March." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Broadcast Draft" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/communications",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            title: "Ramadan Reading Schedule",
            body: "Updated seminar hours for March.",
            segment: "all",
            channel: "in_app",
          }),
        }),
      );
      expect(screen.getByText("Ramadan Reading Schedule")).toBeInTheDocument();
    });
  });

  it("listVerifiedScholars excludes pure admin accounts and never exposes admin role badges", async () => {
    await provisionUser({
      email: "member-01711111111@example.com",
      phoneNumber: "01711111111",
      displayName: "Platform Admin",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    const scholar = await provisionUser({
      email: "member-01722222222@example.com",
      phoneNumber: "01722222222",
      displayName: "Dr. Verified Scholar",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });

    const directory = await listVerifiedScholars();
    expect(directory).toHaveLength(1);
    expect(directory[0]?.id).toBe(scholar.user.id);
    expect(directory[0]?.roles).toEqual(["scholar"]);
  });

  it("middleware blocks cross-site mutating API calls with 403 CSRF_FORBIDDEN", async () => {
    const crossOrigin = new NextRequest("https://okkhor.io/api/admin/tasks", {
      method: "POST",
      headers: {
        host: "okkhor.io",
        origin: "https://evil.example",
      },
    });
    const crossOriginRes = await middleware(crossOrigin);
    expect(crossOriginRes.status).toBe(403);
    expect(((await crossOriginRes.json()) as { error: { code: string } }).error.code).toBe(
      "CSRF_FORBIDDEN",
    );

    const crossSiteFetch = new NextRequest("https://okkhor.io/api/admin/tasks", {
      method: "DELETE",
      headers: {
        host: "okkhor.io",
        "sec-fetch-site": "cross-site",
      },
    });
    const crossSiteRes = await middleware(crossSiteFetch);
    expect(crossSiteRes.status).toBe(403);

    const sameOrigin = new NextRequest("https://okkhor.io/api/admin/tasks", {
      method: "POST",
      headers: {
        host: "okkhor.io",
        origin: "https://okkhor.io",
        "sec-fetch-site": "same-origin",
      },
    });
    const sameOriginRes = await middleware(sameOrigin);
    expect(sameOriginRes.status).toBe(200);
  });

  it("admin roles route projects without PII, returns 404 on unknown target, and refuses the retired admin value", async () => {
    const admin = await provisionUser({
      email: "member-01733333333@example.com",
      phoneNumber: "01733333333",
      displayName: "Root Admin",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "owner",
    });
    const member = await provisionUser({
      phoneNumber: "01744444444",
      displayName: "Member One",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "private@example.com",
    });

    const grantReq = new NextRequest(`http://localhost/api/admin/users/${member.user.id}/roles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "scholar" }),
    });
    grantReq.cookies.set(ACCESS_TOKEN_COOKIE, admin.tokens.accessToken);
    const grantRes = await grantRoleRoute(grantReq, {
      params: Promise.resolve({ id: member.user.id }),
    });
    const granted = (await grantRes.json()) as { user: Record<string, unknown> };
    expect(grantRes.status).toBe(200);
    expect(granted.user.roles).toContain("scholar");
    expect(granted.user.phoneNumber).toBeUndefined();
    expect(granted.user.email).toBeUndefined();

    const missingReq = new NextRequest("http://localhost/api/admin/users/does-not-exist/roles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "scholar" }),
    });
    missingReq.cookies.set(ACCESS_TOKEN_COOKIE, admin.tokens.accessToken);
    const missingRes = await grantRoleRoute(missingReq, {
      params: Promise.resolve({ id: "does-not-exist" }),
    });
    expect(missingRes.status).toBe(404);

    // The retired `admin`/`super_admin` member-role values are refused at the request boundary
    // (spec §3.6). A staff principal's authority is its granted scopes, not a member role, so there
    // is no administrator role left to self-revoke — the old lockout guard left with the value.
    const selfRevokeReq = new NextRequest(`http://localhost/api/admin/users/${admin.user.id}/roles`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    });
    selfRevokeReq.cookies.set(ACCESS_TOKEN_COOKIE, admin.tokens.accessToken);
    const selfRevokeRes = await revokeRoleRoute(selfRevokeReq, {
      params: Promise.resolve({ id: admin.user.id }),
    });
    expect(selfRevokeRes.status).toBe(400);

    const revokeMemberReq = new NextRequest(
      `http://localhost/api/admin/users/${member.user.id}/roles?role=scholar`,
      { method: "DELETE" },
    );
    revokeMemberReq.cookies.set(ACCESS_TOKEN_COOKIE, admin.tokens.accessToken);
    const revokeMemberRes = await revokeRoleRoute(revokeMemberReq, {
      params: Promise.resolve({ id: member.user.id }),
    });
    const revoked = (await revokeMemberRes.json()) as { user: { roles: string[] } };
    expect(revokeMemberRes.status).toBe(200);
    expect(revoked.user.roles).not.toContain("scholar");
  });

  it("GET /api/health/ready reports ready in non-production memory mode and 503 in prod without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const devRes = await healthReadyRoute();
    expect(devRes.status).toBe(200);

    vi.stubEnv("NODE_ENV", "production");
    const prodRes = await healthReadyRoute();
    expect(prodRes.status).toBe(503);
  });
});
