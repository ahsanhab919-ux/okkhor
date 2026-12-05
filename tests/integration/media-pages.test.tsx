import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";

import AdminUploadLayout from "@/app/admin/upload/layout";
import AdminUploadPage from "@/app/admin/upload/page";
import AdminUploadDetailPage from "@/app/admin/upload/[id]/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import type { MediaAsset, MediaAssetKind, MediaBatch, MediaBatchStatus } from "@/src/modules/media/domain/media-types";
import { getMemoryMediaRepository, resetMediaStoreForTesting } from "@/src/modules/media/infrastructure/media-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/upload",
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

type SeedAsset = {
  filename: string;
  contentType: string;
  sizeBytes: number;
  kind: MediaAssetKind;
  status: MediaAsset["status"];
  tags?: string[];
};

async function seedBatch(id: string, label: string, status: MediaBatchStatus, assets: SeedAsset[]) {
  const createdAt = "2026-11-20T00:00:00.000Z";

  await getMemoryMediaRepository().createBatch(
    {
      id,
      ownerId: "user-admin",
      label,
      status,
      createdAt,
      updatedAt: createdAt,
      publishedAt: status === "published" ? createdAt : undefined,
    } satisfies MediaBatch,
    assets.map(
      (asset, index) =>
        ({
          id: `${id}-a${index}`,
          batchId: id,
          filename: asset.filename,
          contentType: asset.contentType,
          sizeBytes: asset.sizeBytes,
          objectKey: `media/${id}/a${index}/${asset.filename}`,
          kind: asset.kind,
          tags: asset.tags ?? [],
          status: asset.status,
          createdAt,
          uploadedAt: asset.status === "uploaded" ? createdAt : undefined,
        }) satisfies MediaAsset,
    ),
  );
}

function figureValue(label: string): string | undefined {
  const card = Array.from(document.querySelectorAll(".stat-card")).find(
    (element) => element.querySelector("span")?.textContent === label,
  );

  return card?.querySelector("strong")?.textContent ?? undefined;
}

function batchRow(label: string): HTMLElement {
  const row = Array.from(document.querySelectorAll(".roster-table tbody tr")).find(
    (element) => element.querySelector("td")?.textContent?.trim() === label,
  );

  if (!row) {
    throw new Error(`No register row for ${label}`);
  }

  return row as HTMLElement;
}

async function renderList() {
  return renderServer(AdminUploadPage());
}

async function renderDetail(id: string) {
  return renderServer(AdminUploadDetailPage({ params: Promise.resolve({ id }) }));
}

function renderGate() {
  return renderServer(AdminUploadLayout({ children: <div>Ingestion body</div> }));
}

describe("admin upload pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMediaStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gates the layout behind the administrator capability", async () => {
    await signInAs(["learner"]);

    const gate = await renderGate();

    expect(gate.queryByText("Ingestion body")).toBeNull();
    expect(await screen.findByText(/Administrator access required/i)).toBeInTheDocument();
    expect(screen.getByText("Only administrators can ingest media.")).toBeInTheDocument();
  });

  it("lists batches with their counts on the register", async () => {
    await signInAs(["admin"]);

    await seedBatch("b1", "Field footage", "draft", [
      { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 2048, kind: "video", status: "uploaded" },
      { filename: "scan.png", contentType: "image/png", sizeBytes: 512, kind: "image", status: "pending" },
    ]);
    await seedBatch("b2", "Published dossier", "published", [
      { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 4096, kind: "document", status: "uploaded" },
    ]);

    await renderList();

    expect(await screen.findByRole("heading", { name: /Bulk Upload/i })).toBeInTheDocument();

    const draftRow = batchRow("Field footage");
    expect(within(draftRow).getByRole("link", { name: "Field footage" })).toHaveAttribute(
      "href",
      "/admin/upload/b1",
    );
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(draftRow).getByText("1/2")).toBeInTheDocument();

    const publishedRow = batchRow("Published dossier");
    expect(within(publishedRow).getByText("Published")).toBeInTheDocument();
    expect(within(publishedRow).getByText("1/1")).toBeInTheDocument();

    expect(figureValue("Batches")).toBe("2");
    expect(figureValue("Draft")).toBe("1");
    expect(figureValue("Published")).toBe("1");
    expect(figureValue("Files")).toBe("3");
    expect(figureValue("Verified")).toBe("2");

    // With no batch in hand the workbench offers the file-select step.
    expect(screen.getByRole("heading", { name: "Select files" })).toBeInTheDocument();
  });

  it("explains an empty register", async () => {
    await signInAs(["admin"]);

    await renderList();

    expect(await screen.findByText("No ingestion batches have been created yet.")).toBeInTheDocument();
  });

  it("resumes the workbench for an existing batch", async () => {
    await signInAs(["admin"]);

    await seedBatch("b1", "Field footage", "draft", [
      { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 2048, kind: "video", status: "uploaded" },
      { filename: "scan.png", contentType: "image/png", sizeBytes: 512, kind: "image", status: "failed", tags: ["map"] },
    ]);

    await renderDetail("b1");

    expect(await screen.findByRole("heading", { name: "Field footage" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Metadata Mapping" })).toBeInTheDocument();
    expect(screen.getByText("clip.mp4")).toBeInTheDocument();

    // The verified asset reads "Ready"; the failed one can be retried.
    const verifiedRow = screen.getByText("clip.mp4").closest("tr") as HTMLElement;
    expect(within(verifiedRow).getByText("Ready")).toBeInTheDocument();

    const failedRow = screen.getByText("scan.png").closest("tr") as HTMLElement;
    expect(within(failedRow).getByText("Failed")).toBeInTheDocument();
    expect(within(failedRow).getByText("Upload file")).toBeInTheDocument();

    // The decision panel reports the upload is incomplete.
    expect(screen.getByRole("button", { name: "Discard batch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review and Publish" })).toBeDisabled();
  });

  it("returns not-found for an unknown batch", async () => {
    await signInAs(["admin"]);

    await expect(renderDetail("missing")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
