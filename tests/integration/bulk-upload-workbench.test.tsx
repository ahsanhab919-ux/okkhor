import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BulkUploadWorkbench } from "@/src/modules/media/ui/bulk-upload-workbench";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("BulkUploadWorkbench presigned PUT headers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the signed Content-Type header on presigned PUT when file.type is empty", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === "/api/media/batches") {
        return new Response(
          JSON.stringify({
            batch: {
              id: "b1",
              ownerId: "u1",
              label: "Ingestion · 1 files",
              status: "draft",
              createdAt: "2026-12-02T00:00:00.000Z",
              updatedAt: "2026-12-02T00:00:00.000Z",
            },
            assets: [
              {
                id: "a1",
                batchId: "b1",
                filename: "subtitles.vtt",
                contentType: "application/octet-stream",
                sizeBytes: 12,
                objectKey: "media/b1/a1/subtitles.vtt",
                kind: "document",
                tags: [],
                status: "pending",
                createdAt: "2026-12-02T00:00:00.000Z",
              },
            ],
            uploads: [
              {
                assetId: "a1",
                objectKey: "media/b1/a1/subtitles.vtt",
                uploadUrl: "https://acct.r2.cloudflarestorage.com/okkhor-media/media/b1/a1/subtitles.vtt?X-Amz-SignedHeaders=content-type%3Bhost",
                expiresIn: 900,
              },
            ],
          }),
          { status: 201 },
        );
      }

      if (url.startsWith("https://acct.r2.cloudflarestorage.com/")) {
        expect(init?.method).toBe("PUT");
        return new Response(null, { status: 200 });
      }

      if (url === "/api/media/assets/a1/complete") {
        return new Response(
          JSON.stringify({
            asset: {
              id: "a1",
              batchId: "b1",
              filename: "subtitles.vtt",
              contentType: "application/octet-stream",
              sizeBytes: 12,
              objectKey: "media/b1/a1/subtitles.vtt",
              kind: "document",
              tags: [],
              status: "uploaded",
              createdAt: "2026-12-02T00:00:00.000Z",
              uploadedAt: "2026-12-02T00:00:01.000Z",
            },
          }),
          { status: 200 },
        );
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<BulkUploadWorkbench />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["WEBVTT\n\n"], "subtitles.vtt", { type: "" });

    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: /Create batch/i }));

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([url]) =>
        String(url).startsWith("https://acct.r2.cloudflarestorage.com/"),
      );
      expect(putCall).toBeDefined();
      expect(putCall?.[1]?.headers).toEqual({ "Content-Type": "application/octet-stream" });
    });
  });

  it("sends the signed Content-Type header when retrying a failed upload", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);

      if (url === "/api/media/assets/a1/upload-url") {
        return new Response(
          JSON.stringify({
            upload: {
              assetId: "a1",
              objectKey: "media/b1/a1/subtitles.vtt",
              uploadUrl: "https://acct.r2.cloudflarestorage.com/okkhor-media/media/b1/a1/subtitles.vtt?retry=1",
              expiresIn: 900,
            },
          }),
          { status: 200 },
        );
      }

      if (url.startsWith("https://acct.r2.cloudflarestorage.com/")) {
        return new Response(null, { status: 200 });
      }

      if (url === "/api/media/assets/a1/complete") {
        return new Response(
          JSON.stringify({
            asset: {
              id: "a1",
              batchId: "b1",
              filename: "subtitles.vtt",
              contentType: "application/octet-stream",
              sizeBytes: 12,
              objectKey: "media/b1/a1/subtitles.vtt",
              kind: "document",
              tags: [],
              status: "uploaded",
              createdAt: "2026-12-02T00:00:00.000Z",
              uploadedAt: "2026-12-02T00:00:01.000Z",
            },
          }),
          { status: 200 },
        );
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <BulkUploadWorkbench
        batch={{
          id: "b1",
          ownerId: "u1",
          label: "Batch 1",
          status: "draft",
          createdAt: "2026-12-02T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:00.000Z",
        }}
        assets={[
          {
            id: "a1",
            batchId: "b1",
            filename: "subtitles.vtt",
            contentType: "application/octet-stream",
            sizeBytes: 12,
            objectKey: "media/b1/a1/subtitles.vtt",
            kind: "document",
            tags: [],
            status: "failed",
            createdAt: "2026-12-02T00:00:00.000Z",
          },
        ]}
      />,
    );

    const retryInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["WEBVTT\n\n"], "subtitles.vtt", { type: "" });
    fireEvent.change(retryInput, { target: { files: [file] } });

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([url]) =>
        String(url).startsWith("https://acct.r2.cloudflarestorage.com/"),
      );
      expect(putCall).toBeDefined();
      expect(putCall?.[1]?.headers).toEqual({ "Content-Type": "application/octet-stream" });
    });
  });
});
