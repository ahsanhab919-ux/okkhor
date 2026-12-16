import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "@/src/modules/experience/ui/consumer/primitives/confirm-dialog";

const BASE = {
  title: "Cancel membership?",
  body: "Your access ends on 2026-06-02.",
  confirmLabel: "Cancel membership",
  cancelLabel: "Keep my plan",
  onConfirm: () => {},
  onCancel: () => {},
};

describe("ConfirmDialog", () => {
  it("renders nothing while closed", () => {
    render(<ConfirmDialog {...BASE} open={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the confirm and cancel actions and reports the choice", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog {...BASE} open onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel membership" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Keep my plan" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape and paints the confirm danger", () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog {...BASE} open tone="danger" onCancel={onCancel} />);

    expect(screen.getByRole("button", { name: "Cancel membership" }).className).toContain("bg-error");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("traps Tab inside the dialog, wrapping from the last control back to the first", () => {
    render(<ConfirmDialog {...BASE} open />);

    const confirm = screen.getByRole("button", { name: "Cancel membership" });
    const cancel = screen.getByRole("button", { name: "Keep my plan" });

    expect(document.activeElement).toBe(confirm);

    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("restores focus to the element that opened it, on close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);

      return (
        <>
          <button data-testid="outside" type="button">
            Outside
          </button>
          <button onClick={() => setOpen(true)} type="button">
            Open the dialog
          </button>
          <ConfirmDialog {...BASE} open={open} onCancel={() => setOpen(false)} />
        </>
      );
    }

    render(<Harness />);

    const outside = screen.getByTestId("outside");
    outside.focus();

    fireEvent.click(screen.getByRole("button", { name: "Open the dialog" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel membership" }));

    fireEvent.click(screen.getByRole("button", { name: "Keep my plan" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(outside);
  });
});
