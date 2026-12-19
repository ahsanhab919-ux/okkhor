import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  OwnerStaffScreen,
  type OwnerStaffScreenLabels,
} from "@/src/modules/experience/ui/owner/owner-staff-screen";
import { SessionClientError } from "@/src/modules/identity/client/session-client";
import type { StaffDirectoryEntry } from "@/src/modules/identity/domain/auth-types";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

const ownerInviteStaff = vi.fn();
const ownerReplaceScopes = vi.fn();
const ownerDeactivateStaff = vi.fn();

vi.mock("@/src/modules/identity/client/session-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/src/modules/identity/client/session-client")>();
  return {
    ...actual,
    ownerInviteStaff: (...args: unknown[]) => ownerInviteStaff(...args),
    ownerReplaceScopes: (...args: unknown[]) => ownerReplaceScopes(...args),
    ownerDeactivateStaff: (...args: unknown[]) => ownerDeactivateStaff(...args),
  };
});

const SCOPES = ["content-review", "moderation", "finance", "audit-viewer"];

const labels: OwnerStaffScreenLabels = {
  eyebrow: "Owner Console",
  heading: "Staff directory",
  lead: "Manage staff access",
  freshTotp: "Authenticator code",
  freshTotpHint: "Enter a fresh 6-digit code",
  inviteTitle: "Invite admin",
  fieldEmail: "Email",
  fieldDisplayName: "Display name",
  fieldTemporaryPassword: "Temporary password",
  invite: "Invite admin",
  inviting: "Inviting…",
  invited: "Admin invited.",
  directoryTitle: "Staff accounts",
  columnAccount: "Account",
  columnScopes: "Scopes",
  columnActions: "Actions",
  noStaff: "No staff accounts.",
  scopeGranted: "Scopes updated.",
  scopeRevoked: "Scope revoked.",
  deactivate: "Deactivate",
  deactivating: "Deactivating…",
  deactivated: "Account deactivated.",
  waitForFreshCode: "Enter a 6-digit code to enable actions.",
  ownerBadge: "Owner",
  adminBadge: "Admin",
  pendingPassword: "Password change pending",
  requestFailed: "Request failed.",
};

const baseStaff: StaffDirectoryEntry[] = [
  {
    id: "u-owner",
    email: "owner@okkhor.io",
    displayName: "Primary Owner",
    staffTier: "owner",
    scopes: [],
    active: true,
    mustChangePassword: false,
  },
  {
    id: "u-admin-1",
    email: "amina@okkhor.io",
    displayName: "Amina Rahman",
    staffTier: "admin",
    scopes: ["content-review"],
    active: true,
    mustChangePassword: false,
  },
];

function getRowByName(name: string): HTMLElement {
  const row = screen.getByText(name).closest("li");
  if (!row) throw new Error(`Row not found for ${name}`);
  return row;
}

describe("OwnerStaffScreen (Findings #3 UI & #6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Finding #3 — Invite with initial scopes & directory display match", () => {
    it("submits selected initial scopes in ownerInviteStaff and renders the invited admin with exact active scopes", async () => {
      ownerInviteStaff.mockResolvedValue({
        id: "u-admin-new",
        email: "tariq@okkhor.io",
        displayName: "Tariq Hasan",
        staffTier: "admin",
        mustChangePassword: true,
        scopes: ["moderation", "finance"],
      });

      const { container } = render(
        <OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />,
      );

      fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "123456" } });
      fireEvent.change(screen.getByLabelText("Email"), { target: { value: "tariq@okkhor.io" } });
      fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Tariq Hasan" } });
      fireEvent.change(screen.getByLabelText("Temporary password"), {
        target: { value: "TempPass!2026" },
      });

      const inviteForm = container.querySelector("form")!;
      const modPill = within(inviteForm).getByRole("button", { name: "moderation" });
      const finPill = within(inviteForm).getByRole("button", { name: "finance" });
      expect(modPill).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(modPill);
      fireEvent.click(finPill);
      expect(modPill).toHaveAttribute("aria-pressed", "true");
      expect(finPill).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(within(inviteForm).getByRole("button", { name: "Invite admin" }));

      await waitFor(() => {
        expect(ownerInviteStaff).toHaveBeenCalledTimes(1);
      });
      expect(ownerInviteStaff).toHaveBeenCalledWith({
        email: "tariq@okkhor.io",
        displayName: "Tariq Hasan",
        temporaryPassword: "TempPass!2026",
        freshTotp: "123456",
        scopes: ["moderation", "finance"],
      });

      const newRow = await waitFor(() => getRowByName("Tariq Hasan"));
      expect(within(newRow).getByRole("button", { name: "moderation" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(newRow).getByRole("button", { name: "finance" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(newRow).getByRole("button", { name: "content-review" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(within(newRow).getByRole("button", { name: "audit-viewer" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );

      expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe("Finding #3 — Batch scope staging, Reset, and single ownerReplaceScopes under 1 TOTP", () => {
    it("stages multiple scope toggles locally, discards on Reset, and saves in a single ownerReplaceScopes call", async () => {
      ownerReplaceScopes.mockResolvedValue(["moderation", "finance"]);

      render(<OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />);

      const row = getRowByName("Amina Rahman");
      const contentPill = within(row).getByRole("button", { name: "content-review" });
      const modPill = within(row).getByRole("button", { name: "moderation" });
      const finPill = within(row).getByRole("button", { name: "finance" });

      expect(contentPill).toHaveAttribute("aria-pressed", "true");
      expect(modPill).toHaveAttribute("aria-pressed", "false");
      expect(finPill).toHaveAttribute("aria-pressed", "false");

      // Toggle multiple pills without triggering any API calls
      fireEvent.click(contentPill);
      fireEvent.click(modPill);
      fireEvent.click(finPill);

      expect(ownerReplaceScopes).not.toHaveBeenCalled();
      expect(within(row).getByRole("button", { name: "Save scopes" })).toBeInTheDocument();
      expect(within(row).getByRole("button", { name: "Reset" })).toBeInTheDocument();

      // Reset discards staged edits without calling API
      fireEvent.click(within(row).getByRole("button", { name: "Reset" }));
      expect(ownerReplaceScopes).not.toHaveBeenCalled();
      expect(within(row).queryByRole("button", { name: "Save scopes" })).not.toBeInTheDocument();
      expect(contentPill).toHaveAttribute("aria-pressed", "true");
      expect(modPill).toHaveAttribute("aria-pressed", "false");
      expect(finPill).toHaveAttribute("aria-pressed", "false");

      // Stage again and save under a single fresh TOTP
      fireEvent.click(contentPill);
      fireEvent.click(modPill);
      fireEvent.click(finPill);

      // Save scopes is disabled until a 6-digit TOTP is entered
      expect(within(row).getByRole("button", { name: "Save scopes" })).toBeDisabled();

      fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "654321" } });
      const saveButton = within(row).getByRole("button", { name: "Save scopes" });
      expect(saveButton).toBeEnabled();

      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(ownerReplaceScopes).toHaveBeenCalledTimes(1);
      });
      expect(ownerReplaceScopes).toHaveBeenCalledWith({
        userId: "u-admin-1",
        scopes: ["moderation", "finance"],
        freshTotp: "654321",
      });

      await waitFor(() => {
        expect(within(row).queryByRole("button", { name: "Save scopes" })).not.toBeInTheDocument();
      });

      expect(within(row).getByRole("button", { name: "content-review" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(within(row).getByRole("button", { name: "moderation" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(row).getByRole("button", { name: "finance" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe("Finding #6 — Deactivate inline confirmation guard & Temp password Show/Hide + Generate", () => {
    it("requires inline confirmation, renders Deactivating… while in flight, and supports Cancel", async () => {
      let resolveDeactivate!: () => void;
      ownerDeactivateStaff.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveDeactivate = resolve;
          }),
      );

      render(<OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />);

      fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "246810" } });

      const ownerRow = getRowByName("Primary Owner");
      expect(within(ownerRow).getByRole("button", { name: "Deactivate" })).toBeDisabled();

      const adminRow = getRowByName("Amina Rahman");
      fireEvent.click(within(adminRow).getByRole("button", { name: "Deactivate" }));

      expect(ownerDeactivateStaff).not.toHaveBeenCalled();
      expect(within(adminRow).getByRole("button", { name: "Confirm deactivate" })).toBeInTheDocument();
      expect(within(adminRow).getByRole("button", { name: "Cancel" })).toBeInTheDocument();

      // Cancel closes guard without calling API
      fireEvent.click(within(adminRow).getByRole("button", { name: "Cancel" }));
      expect(ownerDeactivateStaff).not.toHaveBeenCalled();
      expect(
        within(adminRow).queryByRole("button", { name: "Confirm deactivate" }),
      ).not.toBeInTheDocument();

      // Re-open and confirm
      fireEvent.click(within(adminRow).getByRole("button", { name: "Deactivate" }));
      fireEvent.click(within(adminRow).getByRole("button", { name: "Confirm deactivate" }));

      expect(within(adminRow).getByRole("button", { name: "Deactivating…" })).toBeDisabled();
      resolveDeactivate();

      await waitFor(() => {
        expect(ownerDeactivateStaff).toHaveBeenCalledTimes(1);
      });
      expect(ownerDeactivateStaff).toHaveBeenCalledWith({
        userId: "u-admin-1",
        freshTotp: "246810",
      });
      expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("toggles temporary password visibility with aria-label and always generates policy-compliant 16-char passwords", () => {
      const { container } = render(
        <OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />,
      );

      const passwordInput = container.querySelector("#owner-invite-password") as HTMLInputElement;
      expect(passwordInput).toBeInTheDocument();
      expect(passwordInput.type).toBe("password");

      const showButton = screen.getByRole("button", { name: "Show password" });
      expect(showButton).toHaveTextContent("Show");
      fireEvent.click(showButton);
      expect(passwordInput.type).toBe("text");
      expect(screen.getByRole("button", { name: "Hide password" })).toHaveTextContent("Hide");

      fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
      expect(passwordInput.type).toBe("password");

      const generateBtn = screen.getByRole("button", { name: "Generate" });
      for (let i = 0; i < 20; i += 1) {
        fireEvent.click(generateBtn);
        expect(passwordInput.value).toHaveLength(16);
        expect(passwordInput.value).toMatch(/[A-Z]/);
        expect(passwordInput.value).toMatch(/[a-z]/);
        expect(passwordInput.value).toMatch(/[0-9]/);
        expect(passwordInput.value).toMatch(/[!@#$%&*]/);
      }
      expect(passwordInput.type).toBe("text");
      expect(screen.getByRole("button", { name: "Hide password" })).toBeInTheDocument();
    });
  });

  describe("Error handling & 401 session expiry redirect (P1 #6 & Peer Review)", () => {
    it("preserves directory and staged edits and shows alert when ownerReplaceScopes fails", async () => {
      ownerReplaceScopes.mockRejectedValue(new SessionClientError("Code expired.", 400));

      render(<OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />);

      const row = getRowByName("Amina Rahman");
      fireEvent.click(within(row).getByRole("button", { name: "moderation" }));
      fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "111222" } });
      fireEvent.click(within(row).getByRole("button", { name: "Save scopes" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Code expired.");
      expect(within(row).getByRole("button", { name: "Save scopes" })).toBeInTheDocument();
      expect(within(row).getByRole("button", { name: "Reset" })).toBeInTheDocument();
      expect(replace).not.toHaveBeenCalled();
    });

    it("redirects to /auth/owner?next=%2Fowner on unrecoverable 401 SessionClientError", async () => {
      ownerReplaceScopes.mockRejectedValue(new SessionClientError("Owner access token is required.", 401));

      render(<OwnerStaffScreen labels={labels} scopes={SCOPES} staff={baseStaff} />);

      const row = getRowByName("Amina Rahman");
      fireEvent.click(within(row).getByRole("button", { name: "moderation" }));
      fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "111222" } });
      fireEvent.click(within(row).getByRole("button", { name: "Save scopes" }));

      await waitFor(() => {
        expect(replace).toHaveBeenCalledWith("/auth/owner?next=%2Fowner");
      });
    });
  });
});
