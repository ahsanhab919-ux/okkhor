"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";

/**
 * One row in a `PlayerMenu`. `value` is the datum handed back to `onSelect`, `label` is what the
 * row shows, and `selected` drives both the checked state and where roving focus starts.
 */
export type PlayerMenuOption = {
  value: string;
  label: string;
  selected: boolean;
};

export type PlayerMenuProps = {
  /** Stable id base; the popup gets `{id}-menu` so the trigger can point `aria-controls` at it. */
  id: string;
  /** The trigger's accessible name (e.g. "Playback speed"). */
  triggerLabel: string;
  /** What the trigger shows (e.g. "1.5×" or a subtitles icon). */
  triggerContent: ReactNode;
  options: PlayerMenuOption[];
  onSelect: (value: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  align?: "left" | "right";
  /** When true the trigger is inert and the popup can never open (e.g. no caption tracks). */
  disabled?: boolean;
  /** Classes for the trigger button; the popup anchors to the trigger's wrapper. */
  triggerClassName?: string;
};

/**
 * The player's small ARIA menu, shared by the speed and caption controls. The trigger owns the
 * `aria-haspopup`/`aria-expanded`/`aria-controls` contract; the popup is a `role="menu"` of
 * `role="menuitemradio"` options with roving focus, Escape-to-close (returning focus to the
 * trigger), and click-outside-to-close.
 */
export function PlayerMenu({
  id,
  triggerLabel,
  triggerContent,
  options,
  onSelect,
  open,
  onOpenChange,
  align = "right",
  disabled = false,
  triggerClassName,
}: PlayerMenuProps) {
  const menuId = `${id}-menu`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  // `options` is a fresh array every render, so the open-time focus effect reads it through a ref
  // and keys only on `open`; otherwise it would re-focus on every parent render.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const close = useCallback(
    (restoreFocus: boolean) => {
      onOpenChange(false);

      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [onOpenChange],
  );

  // Move focus onto the checked option (or the first) the moment the popup opens.
  useEffect(() => {
    if (!open) {
      return;
    }

    const list = optionsRef.current;
    const selectedIndex = list.findIndex((option) => option.selected);
    itemRefs.current[selectedIndex === -1 ? 0 : selectedIndex]?.focus();
  }, [open]);

  // A pointer press anywhere outside the trigger + popup dismisses the menu.
  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);

    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open, onOpenChange]);

  const moveFocus = useCallback((delta: number) => {
    const count = optionsRef.current.length;
    if (count === 0) {
      return;
    }

    const current = itemRefs.current.findIndex((node) => node === document.activeElement);
    const next = ((current === -1 ? 0 : current) + delta + count) % count;
    itemRefs.current[next]?.focus();
  }, []);

  const handleMenuKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);

        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveFocus(1);

        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveFocus(-1);

        return;
      }

      if (event.key === "Tab") {
        // Let the browser move focus; just tear the popup down so no hidden rows stay reachable.
        onOpenChange(false);
      }
    },
    [close, moveFocus, onOpenChange],
  );

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        disabled={disabled}
        onClick={() => onOpenChange(!open)}
        className={triggerClassName}
      >
        {triggerContent}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={triggerLabel}
          onKeyDown={handleMenuKeyDown}
          className={`absolute bottom-14 z-30 min-w-36 rounded-2xl border border-white/20 bg-black/90 p-1 ${
            align === "left" ? "left-0" : "right-0"
          }`}
        >
          {options.map((option, index) => (
            <button
              key={option.value}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={option.selected}
              tabIndex={-1}
              onClick={() => {
                onSelect(option.value);
                close(true);
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-bold ${
                option.selected ? "text-primary" : "text-white/85 hover:bg-white/10"
              }`}
            >
              <span>{option.label}</span>
              {option.selected && (
                <span aria-hidden="true" className="material-symbols-outlined text-base">
                  check
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
