"use client";

import { useEffect, useState } from "react";

function detectApplePlatform(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent || "";
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

export function KeyboardShortcutsOverlay({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [isApple, setIsApple] = useState(false);

  useEffect(() => {
    setIsApple(detectApplePlatform());
  }, []);

  if (!open) {
    return null;
  }

  const shortcuts = [
    { keys: [isApple ? "⌘" : "Ctrl", "K"], description: "Open global archive search" },
    { keys: ["?"], description: "Toggle keyboard shortcuts reference" },
    { keys: ["G", "A"], description: "Jump to Master Archive" },
    { keys: ["G", "H"], description: "Jump to Learner Home" },
    { keys: ["G", "S"], description: "Jump to Scholars Directory" },
    { keys: ["G", "C"], description: "Jump to Community Hub" },
    { keys: ["Esc"], description: "Close open modal or drawer" },
  ] as const;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/30 shadow-2xl p-6 animate-okkhor-fade-in"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary">keyboard</span>
            <h2 className="font-headline font-extrabold text-base text-on-surface">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        <div className="divide-y divide-outline-variant/15">
          {shortcuts.map((shortcut) => (
            <div key={shortcut.description} className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-xs text-on-surface-variant">{shortcut.description}</span>
              <div className="flex items-center gap-1 shrink-0">
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    className="px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-variant/30 text-[11px] font-bold text-on-surface"
                  >
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
