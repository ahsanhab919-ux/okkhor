import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { CodeInput } from "@/src/modules/identity/ui/code-input";

function Harness({
  length = 6,
  onSubmit = vi.fn(),
}: {
  length?: number;
  onSubmit?: () => void;
}) {
  const [value, setValue] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <CodeInput ariaLabel="Code" length={length} onChange={setValue} value={value} />
      <button type="submit">Submit</button>
    </form>
  );
}

function box(index: number) {
  return screen.getByLabelText(`Code ${index}`);
}

describe("CodeInput", () => {
  it("renders one numeric box per digit and advances focus as digits are typed", () => {
    render(<Harness />);

    expect(screen.getByRole("group", { name: "Code" })).toBeInTheDocument();

    fireEvent.change(box(1), { target: { value: "1" } });

    expect(box(1)).toHaveValue("1");
    expect(document.activeElement).toBe(box(2));

    fireEvent.change(box(2), { target: { value: "2" } });

    expect(box(2)).toHaveValue("2");
    expect(document.activeElement).toBe(box(3));
  });

  it("rejects non-digit characters", () => {
    render(<Harness />);

    fireEvent.change(box(1), { target: { value: "a" } });

    expect(box(1)).toHaveValue("");
  });

  it("distributes a pasted code across the boxes", () => {
    render(<Harness />);

    fireEvent.paste(box(1), {
      clipboardData: { getData: () => "123456" },
    });

    for (let index = 1; index <= 6; index += 1) {
      expect(box(index)).toHaveValue(String(index));
    }
  });

  it("clears the current digit on Backspace, then retreats when the box is empty", () => {
    render(<Harness />);

    fireEvent.change(box(1), { target: { value: "1" } });
    fireEvent.change(box(2), { target: { value: "2" } });

    // Current box (2) holds a digit: Backspace clears it and stays put.
    fireEvent.keyDown(box(2), { key: "Backspace" });
    expect(box(2)).toHaveValue("");

    // Box 2 is now empty: Backspace retreats and clears box 1.
    fireEvent.keyDown(box(2), { key: "Backspace" });
    expect(box(1)).toHaveValue("");
    expect(document.activeElement).toBe(box(1));
  });

  it("moves focus with the arrow keys", () => {
    render(<Harness />);

    box(1).focus();
    fireEvent.keyDown(box(1), { key: "ArrowRight" });
    expect(document.activeElement).toBe(box(2));

    fireEvent.keyDown(box(2), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(box(1));
  });

  it("never auto-submits when the final digit is entered", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    for (let index = 1; index <= 6; index += 1) {
      fireEvent.change(box(index), { target: { value: String(index) } });
    }

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("honours the length prop", () => {
    render(<Harness length={4} />);

    expect(screen.getAllByLabelText(/^Code \d$/)).toHaveLength(4);
    expect(screen.queryByLabelText("Code 5")).not.toBeInTheDocument();
  });
});
