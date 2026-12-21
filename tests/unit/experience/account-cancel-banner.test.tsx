import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountCancelBannerLabels } from "@/src/modules/experience/localize";
import { AccountCancelBanner } from "@/src/modules/experience/ui/consumer/account/account-cancel-banner";

const refresh = vi.fn();
let pathname = "/en/account/devices";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

describe("hub-wide cancellation banner", () => {
  it("names the end date and offers Resume off the Membership tab", async () => {
    pathname = "/en/account/devices";

    render(
      <AccountCancelBanner
        locale="en"
        expiresOn="2026-06-02"
        labels={buildAccountCancelBannerLabels("en")}
      />,
    );

    expect(screen.getByText("Your membership ends on 2026-06-02.")).toBeTruthy();

    const resume = screen.getByRole("button", { name: "Resume membership" });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    fireEvent.click(resume);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/membership/cancel", {
        method: "DELETE",
        credentials: "include",
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("stays out of the way on the Membership tab, where the inline control lives", () => {
    pathname = "/en/account/membership";

    const { container } = render(
      <AccountCancelBanner
        locale="en"
        expiresOn="2026-06-02"
        labels={buildAccountCancelBannerLabels("en")}
      />,
    );

    expect(container.firstElementChild).toBeNull();
  });
});
