import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import StudioLayout from "@/app/(staff)/studio/layout";
import StudioPage from "@/app/(staff)/studio/page";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";
import { t } from "@/src/modules/experience/i18n";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const editorLabels: ItemEditorFormLabels = {
  error: t("en", "content.editor.error"),
  lockedTitle: t("en", "content.editor.lockedTitle"),
  lockedLead: t("en", "content.editor.lockedLead"),
  reviewNote: t("en", "content.editor.reviewNote"),
  backToStudio: t("en", "content.editor.backToStudio"),
  headingEdit: t("en", "content.editor.headingEdit"),
  headingNew: t("en", "content.editor.headingNew"),
  lead: t("en", "content.editor.lead"),
  fieldTitle: t("en", "content.editor.title"),
  sourceLanguage: t("en", "content.editor.sourceLanguage"),
  status: t("en", "content.editor.status"),
  optionDraft: t("en", "content.editor.optionDraft"),
  optionSubmitted: t("en", "content.editor.optionSubmitted"),
  tags: t("en", "content.editor.tags"),
  sourceUrl: t("en", "content.editor.sourceUrl"),
  abstract: t("en", "content.editor.abstract"),
  summaryBn: t("en", "content.editor.summaryBn"),
  saving: t("en", "content.editor.saving"),
  saveChanges: t("en", "content.editor.saveChanges"),
  create: t("en", "content.editor.create"),
  previewTitle: t("en", "content.editor.previewTitle"),
  previewLead: t("en", "content.editor.previewLead"),
  continueToStudio: t("en", "content.editor.continueToStudio"),
};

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
  usePathname: () => "/studio",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function studioItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Seeded draft title",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    sourceLanguage: "en",
    tags: ["climate"],
    status: "draft",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

function sessionUser(roles: UserRole[]) {
  return {
    id: "u-studio",
    phoneNumber: "+8801712345678",
    displayName: "Dr. Studio Author",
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
    displayName: "Dr. Studio Author",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: { ...sessionUser(roles), id: result.user.id }, sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

describe("studio pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
    cookieState.locale = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists every item status for the author with a link to create a new one", async () => {
    const authorId = await signInAs(["scholar"]);
    await getMemoryContentRepository().createItem(studioItem({ id: "a", authorId }));

    await renderServer(StudioPage());

    expect(screen.getByRole("heading", { name: /Research Studio/i })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText("Seeded draft title")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New item/i })).toHaveAttribute("href", "/studio/new");
    expect(screen.getByRole("link", { name: /Open item/i })).toHaveAttribute("href", "/studio/a");
  });

  it("renders the studio list in Bangla for the bn locale", async () => {
    const authorId = await signInAs(["scholar"]);
    await getMemoryContentRepository().createItem(studioItem({ id: "a", authorId }));

    cookieState.locale = "bn";

    await renderServer(StudioPage());

    expect(screen.getByRole("heading", { name: t("bn", "studio.index.title") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "studio.index.title") })).toBeNull();
  });

  it("hides another author's draft from the studio list", async () => {
    await signInAs(["scholar"]);
    await getMemoryContentRepository().createItem(studioItem({ id: "b", authorId: "someone-else" }));

    await renderServer(StudioPage());

    expect(screen.queryByText("Seeded draft title")).toBeNull();
  });

  it("renders authoring content for a scholar inside the okhor consumer shell", async () => {
    await signInAs(["scholar"]);

    await renderServer(StudioLayout({ children: <p>Authoring body</p> }));

    expect(await screen.findByText("Authoring body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Watch" })).toBeInTheDocument();
    expect(screen.queryByText(/Authoring access required/i)).toBeNull();
  });

  it("hides authoring content from a non-author", async () => {
    await signInAs(["learner"]);

    await renderServer(StudioLayout({ children: <p>Authoring body</p> }));

    expect(await screen.findByText(/Authoring access required/i)).toBeInTheDocument();
    expect(screen.queryByText("Authoring body")).toBeNull();
  });

  it("surfaces a server validation error when the editor save fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { code: "CONTENT_VALIDATION_FAILED", message: "Title is required." } }),
          { status: 400 },
        ),
      ),
    );

    render(<ItemEditorForm labels={editorLabels} />);

    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: "New title" } });
    fireEvent.change(screen.getByLabelText(/^Abstract$/i), { target: { value: "Abstract body" } });
    fireEvent.change(screen.getByLabelText(/Bangla summary/i), { target: { value: "সারসংক্ষেপ" } });
    fireEvent.click(screen.getByRole("button", { name: /Create item/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Title is required.");
  });

  it("no longer requires a Bangla summary in the editor", () => {
    render(<ItemEditorForm labels={editorLabels} />);

    expect(screen.getByLabelText(/Bangla summary/i)).not.toBeRequired();
  });

  it("submits without a Bangla summary and shows the transient English preview", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            item: { id: "a", status: "submitted", summaryBn: "এআই সারসংক্ষেপ" },
            summary: { summaryEn: "AI English preview text", summaryBn: "এআই সারসংক্ষেপ" },
          }),
          { status: 201 },
        ),
      ),
    );

    render(<ItemEditorForm labels={editorLabels} />);

    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: "New title" } });
    fireEvent.change(screen.getByLabelText(/^Abstract$/i), { target: { value: "Abstract body" } });
    fireEvent.change(screen.getByLabelText(/^Status$/i), { target: { value: "submitted" } });
    fireEvent.click(screen.getByRole("button", { name: /Create item/i }));

    expect(await screen.findByText(/AI English summary \(preview, not saved\)/i)).toBeInTheDocument();
    expect(screen.getByText("AI English preview text")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue to studio/i })).toBeInTheDocument();
  });
});
