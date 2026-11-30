import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchPlayer } from "@/src/modules/experience/ui/consumer/watch-player";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const playSpy = vi.fn(async () => {});
const pauseSpy = vi.fn(() => {});

function renderPlayer() {
  return render(
    <WatchPlayer
      id="ep-1"
      title="Why did the deep Atlantic circulation weaken 115,000 years ago?"
      posterSrc="/images/archive-hero.jpg"
      source={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
      captions={[
        { language: "bn", label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
        { language: "en", label: "English", src: "/captions/ep-1.en.vtt" },
      ]}
    />,
  );
}

describe("watch player island", () => {
  beforeEach(() => {
    window.localStorage.clear();
    playSpy.mockClear();
    pauseSpy.mockClear();
    // jsdom does not implement media playback; the island only needs the calls to be observable.
    HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
    HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  });

  it("mounts a video with the resolved source and one track per caption", () => {
    const { container } = renderPlayer();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);
    expect(container.querySelector('track[srcLang="bn"]')).toHaveAttribute("default");
  });

  it("exposes the scrubber as a labelled range input", () => {
    renderPlayer();

    expect(screen.getByRole("slider", { name: /seek/i })).toHaveAttribute("type", "range");
  });

  it("starts playback from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "k" });

    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("toggles mute from the keyboard", () => {
    const { container } = renderPlayer();

    fireEvent.keyDown(container.firstElementChild as Element, { key: "m" });

    expect(container.querySelector("video")).toHaveProperty("muted", true);
  });
});
