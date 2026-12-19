"use client";

import React, { useEffect, useRef } from "react";

const BOX_CLASSES =
  "h-12 w-full rounded-xl bg-surface-container-low border border-outline-variant/35 text-center text-lg text-on-surface focus:outline-none focus:border-primary disabled:opacity-50";

/**
 * The single segmented one-time-code input (`2b`/`2d` reset, verify-email, step-up). It replaces the
 * three hand-rolled single-input implementations with one paste-aware, keyboard-navigable control.
 *
 * Contract:
 * - Digits only; typing a digit advances focus, Backspace retreats (clearing the previous box when the
 *   current one is empty), and pasting distributes the digits from the focused box.
 * - It **never auto-submits** on the final digit — the caller keeps its explicit-submit behaviour.
 * - `autoComplete="one-time-code"` is set on the first box only.
 * - Every box is addressable: box 0 keeps the caller's bare `id` (each caller pairs the control with
 *   a `<label htmlFor={id}>`), and the remaining boxes are suffixed, so no box is left anonymous.
 */
export function CodeInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  autoFocus = false,
  ariaLabel,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabel: string;
  id?: string;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, index) => value[index] ?? "");

  useEffect(() => {
    if (autoFocus) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus]);

  function commit(next: string) {
    onChange(next.replace(/\D/g, "").slice(0, length));
  }

  function focusBox(index: number) {
    inputRefs.current[index]?.focus();
    inputRefs.current[index]?.select();
  }

  function handleChange(index: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);

    if (!digit) {
      return;
    }

    const chars = digits.slice();
    chars[index] = digit;
    commit(chars.join(""));

    if (index < length - 1) {
      focusBox(index + 1);
    }
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const chars = digits.slice();

      if (chars[index]) {
        chars[index] = "";
      } else if (index > 0) {
        chars[index - 1] = "";
        focusBox(index - 1);
      }

      commit(chars.join(""));
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      focusBox(index - 1);
      return;
    }

    if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      focusBox(index + 1);
    }
  }

  function handlePaste(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);

    if (!pasted) {
      return;
    }

    event.preventDefault();
    const chars = digits.slice();

    for (let offset = 0; offset < pasted.length && index + offset < length; offset += 1) {
      chars[index + offset] = pasted[offset];
    }

    commit(chars.join(""));
    focusBox(Math.min(index + pasted.length, length - 1));
  }

  // Box 0 keeps the caller's bare `id` so its `<label htmlFor>` keeps working; the rest are suffixed
  // so all six boxes expose an id/name instead of only the first.
  const boxId = (index: number) => (id ? (index === 0 ? id : `${id}-${index}`) : undefined);

  return (
    <div className="grid grid-cols-6 gap-2 w-full" role="group" aria-label={ariaLabel}>
      {digits.map((digit, index) => (
        <input
          key={index}
          aria-label={`${ariaLabel} ${index + 1}`}
          autoComplete={index === 0 ? "one-time-code" : "off"}
          className={BOX_CLASSES}
          disabled={disabled}
          id={boxId(index)}
          name={boxId(index)}
          inputMode="numeric"
          maxLength={1}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          ref={(element) => {
            inputRefs.current[index] = element;
          }}
          value={digit}
        />
      ))}
    </div>
  );
}
