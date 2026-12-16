import React from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BrandSignInSting } from "@/src/modules/experience/ui/consumer/brand-sign-in-sting";
import {
  markSignInSting,
  SIGNIN_STING_EVENT,
  SIGNIN_STING_FLAG,
} from "@/src/modules/identity/ui/signin-sting";

function stubMatchMedia(reduced: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
}

function renderSting() {
  return render(<BrandSignInSting skipLabel="Skip" tagline="Research, in motion." />);
}

describe("markSignInSting", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("dispatches the sting event and sets the session flag", () => {
    const listener = vi.fn();
    window.addEventListener(SIGNIN_STING_EVENT, listener);

    markSignInSting();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(SIGNIN_STING_FLAG)).toBe("1");

    window.removeEventListener(SIGNIN_STING_EVENT, listener);
  });
});

describe("BrandSignInSting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    // Pretend the session has already opened once, so these cases exercise the sign-in path alone.
    window.sessionStorage.setItem("okkhor_app_open_sting", "1");
    window.localStorage.clear();
    stubMatchMedia(false);
    // jsdom does not implement HTMLMediaElement.play; default it to a resolved no-op so only
    // the audio-playing tests below opt into exercising it.
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders nothing until an authentication completes", () => {
    renderSting();
    expect(screen.queryByText("Research, in motion.")).not.toBeInTheDocument();
  });

  it("appears when the sting event fires, with a real Skip control", () => {
    renderSting();

    act(() => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
  });

  it("appears on mount for a hard navigation, then consumes the flag", () => {
    window.sessionStorage.setItem(SIGNIN_STING_FLAG, "1");

    renderSting();

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(SIGNIN_STING_FLAG)).toBeNull();
  });

  it("plays the sonic logo when motion is allowed and sound is on", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    act(() => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(play).toHaveBeenCalledTimes(1);
  });

  it("stays visual-only under reduced motion", () => {
    stubMatchMedia(true);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    act(() => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });

  it("stays silent when brandSound is off", () => {
    window.localStorage.setItem("okkhor_brand_sound", "0");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    act(() => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(play).not.toHaveBeenCalled();
  });

  it("swallows a rejected play() and keeps the visuals", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("autoplay blocked"));

    renderSting();

    await act(async () => {
      window.dispatchEvent(new CustomEvent(SIGNIN_STING_EVENT));
    });

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
  });
});

describe("BrandSignInSting app-open moment", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.sessionStorage.clear();
    window.localStorage.clear();
    stubMatchMedia(false);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("appears on the first mount of a session and claims the app-open flag", () => {
    renderSting();

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(window.sessionStorage.getItem("okkhor_app_open_sting")).toBe("1");
  });

  it("does not appear again once the app-open flag is set", () => {
    window.sessionStorage.setItem("okkhor_app_open_sting", "1");

    renderSting();

    expect(screen.queryByText("Research, in motion.")).not.toBeInTheDocument();
  });

  it("plays the sonic logo on app open when motion is allowed and sound is on", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(play).toHaveBeenCalledTimes(1);
  });

  it("stays visual-only under reduced motion on app open", () => {
    stubMatchMedia(true);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(screen.getByText("Research, in motion.")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });

  it("plays exactly one sting when the session's first load is also a post-sign-in landing", () => {
    window.sessionStorage.setItem(SIGNIN_STING_FLAG, "1");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);

    renderSting();

    expect(screen.getAllByText("Research, in motion.")).toHaveLength(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem("okkhor_app_open_sting")).toBe("1");
  });
});
