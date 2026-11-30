import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/locale-actions", () => ({
  setLocaleAction: vi.fn().mockResolvedValue(undefined),
}));

import {
  getAdminShellLabels,
  getConsumerShellLabels,
  getGuestHeroLabels,
} from "@/app/(okhor)/okhor-copy";
import { AdminConsoleShell } from "@/src/modules/experience/ui/admin-console/admin-console-shell";
import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer/consumer-shell";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import { GuestLandingHero } from "@/src/modules/experience/ui/consumer/guest-landing-hero";

describe("Wave 4 — Bangla i18n & WebP image optimization", () => {
  it("resolves all cover-art paths to compressed .webp assets", () => {
    expect(resolveResearchCover({ id: "1", title: "Quantum", tags: [] })).toMatch(/\.webp$/);
    expect(resolveResearchCover({ id: "2", title: "Neural AI", tags: [] })).toMatch(/\.webp$/);
    expect(resolveResearchCover({ id: "3", title: "Climate Ocean", tags: [] })).toMatch(/\.webp$/);
    expect(resolveResearchCover({ id: "4", title: "Bangla Vellum", tags: [] })).toMatch(/\.webp$/);
    expect(resolveResearchCover({ id: "5", title: "General", tags: [] })).toMatch(/\.webp$/);
  });

  it("renders Consumer Archive shell & Guest Hero in Bangla with LocaleSwitch", () => {
    render(
      <OkkhorConsumerShell labels={getConsumerShellLabels("bn")} locale="bn" theme="dark" unreadCount={0}>
        <GuestLandingHero labels={getGuestHeroLabels("bn")} publishedCount={12} />
      </OkkhorConsumerShell>,
    );

    expect(screen.getByText("অক্ষর")).toBeInTheDocument();
    expect(screen.getByText("মাস্টার আর্কাইভ")).toBeInTheDocument();
    expect(screen.getByText("সাইন ইন")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/গভীর গবেষণার সাথে/);
    expect(screen.getByTestId("locale-option-bn")).toHaveAttribute("aria-checked", "true");
  });

  it("renders Admin Console shell in Bangla with LocaleSwitch", () => {
    render(
      <AdminConsoleShell
        labels={getAdminShellLabels("bn")}
        locale="bn"
        theme="dark"
        viewerInitials="OA"
        viewerName="Okkhor Admin"
      >
        <div>Body</div>
      </AdminConsoleShell>,
    );

    expect(screen.getByText("অক্ষর অ্যাডমিন")).toBeInTheDocument();
    expect(screen.getByText("গভর্নেন্স কনসোল")).toBeInTheDocument();
    expect(screen.getByText("কনটেন্ট পর্যালোচনা")).toBeInTheDocument();
    expect(screen.getByTestId("locale-option-bn")).toHaveAttribute("aria-checked", "true");
  });
});
