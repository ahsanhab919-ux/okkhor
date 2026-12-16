import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { VerificationForm } from "@/src/modules/verification/ui/verification-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("scholar-verify band", () => {
  it("demotes the form title so the page owns the only headline", () => {
    render(<VerificationForm application={null} defaultDisplayName="Dr. Nadia Islam" />);

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Credentials" })).toBeInTheDocument();
  });
});
