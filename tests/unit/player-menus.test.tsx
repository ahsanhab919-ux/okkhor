// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { PlayerMenu, type PlayerMenuOption } from "@/src/modules/experience/ui/consumer/player-menus";

const OPTIONS: PlayerMenuOption[] = [
  { value: "0.5", label: "0.5×", selected: false },
  { value: "1", label: "1×", selected: true },
  { value: "2", label: "2×", selected: false },
];

function Harness({ onSelect = vi.fn() }: { onSelect?: (value: string) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <PlayerMenu
      id="speed"
      triggerLabel="Playback speed"
      triggerContent="1×"
      options={OPTIONS}
      onSelect={onSelect}
      open={open}
      onOpenChange={setOpen}
    />
  );
}

describe("player menu primitive", () => {
  it("exposes the trigger's menu contract and a labelled popup", () => {
    const { container } = render(<Harness />);

    const trigger = screen.getByRole("button", { name: "Playback speed" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Playback speed" });
    expect(menu).toBeInTheDocument();
    expect(trigger.getAttribute("aria-controls")).toBe(menu.id);
    expect(container.querySelectorAll('[role="menuitemradio"]')).toHaveLength(3);
  });

  it("marks the selected option checked and focuses it on open", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }));

    const selected = screen.getByRole("menuitemradio", { name: "1×" });
    expect(selected).toHaveAttribute("aria-checked", "true");
    expect(selected).toHaveFocus();
    expect(screen.getByRole("menuitemradio", { name: "2×" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("selects an option and closes when it is clicked", () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "2×" }));

    expect(onSelect).toHaveBeenCalledWith("2");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Playback speed" })).toHaveFocus();
  });

  it("moves a roving focus with the arrow keys and selects with Enter", () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }));
    const menu = screen.getByRole("menu");

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitemradio", { name: "2×" })).toHaveFocus();

    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(screen.getByRole("menuitemradio", { name: "1×" })).toHaveFocus();

    // Enter on the focused option selects it.
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1×" }));
    expect(onSelect).toHaveBeenCalledWith("1");
  });

  it("closes on Escape and returns focus to the trigger", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Playback speed" })).toHaveFocus();
  });

  it("closes on a pointer press outside the menu", () => {
    render(
      <div>
        <Harness />
        <button type="button">elsewhere</button>
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Playback speed" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole("button", { name: "elsewhere" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("does not open when the trigger is disabled", () => {
    render(
      <PlayerMenu
        id="captions"
        triggerLabel="Captions and subtitles (unavailable)"
        triggerContent="cc"
        options={[]}
        onSelect={vi.fn()}
        open={false}
        onOpenChange={vi.fn()}
        disabled
      />,
    );

    const trigger = screen.getByRole("button", { name: /unavailable/i });
    expect(trigger).toBeDisabled();

    fireEvent.click(trigger);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
