import React from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SiteLayout from "@/app/(site)/[locale]/layout";
import OkhorError from "@/app/(site)/[locale]/error";
import OkhorNotFound from "@/app/(site)/[locale]/not-found";
import StaffNotFound from "@/app/(staff)/not-found";
import {
  FailureCopyProvider,
  useFailureCopy,
  type FailureCopy,
} from "@/src/modules/experience/ui/consumer/failure-copy";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { SIGNIN_STING_EVENT } from "@/src/modules/identity/ui/signin-sting";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ locale: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "okkhor_locale" && cookieState.locale ? { name, value: cookieState.locale } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

// The shell layout pulls the Stitch typefaces through the Next font loader, which only exists under
// the Next compiler; stub it so the layout can be rendered in jsdom.
vi.mock("next/font/google", () => ({
  Manrope: () => ({ variable: "--font-manrope" }),
  Inter: () => ({ variable: "--font-inter" }),
  Hind_Siliguri: () => ({ variable: "--font-bangla-family" }),
}));

/** The same copy the shell layout resolves server-side — enough to drive the client boundary. */
function copyFor(locale: Locale): FailureCopy {
  return {
    notFoundEyebrow: t(locale, "failure.notFound.eyebrow"),
    notFoundTitle: t(locale, "failure.notFound.title"),
    notFoundLead: t(locale, "failure.notFound.lead"),
    notFoundWatch: t(locale, "failure.notFound.watch"),
    notFoundHome: t(locale, "failure.notFound.home"),
    errorEyebrow: t(locale, "failure.error.eyebrow"),
    errorTitle: t(locale, "failure.error.title"),
    errorLead: t(locale, "failure.error.lead"),
    errorRetry: t(locale, "failure.error.retry"),
    errorWatch: t(locale, "failure.error.watch"),
  };
}

/** Renders whatever failure copy the provider above exposes, to prove the layout wires it up. */
function FailureCopyProbe() {
  const copy = useFailureCopy();

  return <p>{copy.errorTitle}</p>;
}

describe("failure surfaces", () => {
  beforeEach(() => {
    cookieState.locale = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });

  it("renders the shell not-found in English through the boundary fallback", () => {
    render(<OkhorNotFound />);

    expect(
      screen.getByRole("heading", { name: t("en", "failure.notFound.title") }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t("en", "failure.notFound.watch") })).toHaveAttribute(
      "href",
      "/archive",
    );
  });

  it("renders the shell not-found in Bangla when the layout provides the copy", () => {
    render(
      <FailureCopyProvider copy={copyFor("bn")}>
        <OkhorNotFound />
      </FailureCopyProvider>,
    );

    expect(
      screen.getByRole("heading", { name: t("bn", "failure.notFound.title") }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "failure.notFound.title") })).toBeNull();
  });

  it("renders the shell error in English through the boundary fallback", () => {
    render(<OkhorError error={new Error("boom")} reset={() => {}} />);

    expect(
      screen.getByRole("heading", { name: t("en", "failure.error.title") }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("en", "failure.error.retry") })).toBeInTheDocument();
  });

  it("renders the shell error in Bangla when the layout provides the copy", () => {
    render(
      <FailureCopyProvider copy={copyFor("bn")}>
        <OkhorError error={new Error("boom")} reset={() => {}} />
      </FailureCopyProvider>,
    );

    expect(
      screen.getByRole("heading", { name: t("bn", "failure.error.title") }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "failure.error.title") })).toBeNull();
  });

  it("renders the staff not-found with its fixed English copy", async () => {
    await renderServer(StaffNotFound());

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(
      screen.getByText("That staff page does not exist. Return to the console to continue."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the console" })).toHaveAttribute(
      "href",
      "/admin-console",
    );
  });

  it("provides localized failure copy and hosts the brand sting on every shell destination (J4)", async () => {
    const htmlElement = (await SiteLayout({
      children: <FailureCopyProbe />,
      params: Promise.resolve({ locale: "bn" }),
    })) as React.ReactElement<{ children?: React.ReactElement<{ children?: React.ReactNode }> }>;
    const bodyElement = htmlElement.props.children;

    expect(htmlElement.type).toBe("html");
    expect(bodyElement?.type).toBe("body");

    // Render the <body> contents directly so React Testing Library does not mount <html>/<body>
    // inside its default <div> container (which triggers a React hydration warning in jsdom).
    await renderServer(<>{bodyElement?.props.children}</>);

    // The layout resolves the localized failure copy and hands it to the client boundary.
    expect(screen.getByText(t("bn", "failure.error.title"))).toBeInTheDocument();

    // The sting is mounted in the shell layout, so a migrated post-sign-in destination shows it.
    act(() => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(screen.getByText(t("bn", "brand.tagline"))).toBeInTheDocument();
  });
});
